import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../../lib/uid.fixture.js";

const contexto = vi.hoisted(() => ({ tx: undefined as unknown }));
vi.mock("../../../db.js", () => ({ prisma: { $transaction: (executar: (tx: unknown) => Promise<unknown>) => executar(contexto.tx) } }));
vi.mock("../transacao.js", () => ({ transacaoPecuaria: (executar: (tx: unknown) => Promise<unknown>) => executar(contexto.tx) }));
vi.mock("../reproducao/operacoes.js", () => ({ operacaoIdempotenteTx: (_tx: unknown, _input: unknown, _autor: unknown, _operacao: unknown, executar: () => Promise<unknown>) => executar() }));
vi.mock("../rebanho/regras.js", async original => ({ ...await original<typeof import("../rebanho/regras.js")>(), auditar: vi.fn(), travarAnimais: vi.fn() }));
vi.mock("../../financeiro/regras.js", async original => ({ ...await original<typeof import("../../financeiro/regras.js")>(), exigirPeriodoAberto: vi.fn() }));
import { componentesDaFonte, consolidarCustos } from "./custos.calc.js";
import { carregarFontesCustoTx, classificarCusto, consultarCustosTx, vincularPreparo } from "./custos.js";
import { consultaCustosSchema } from "./custos.schemas.js";

const D = (valor: string) => new Prisma.Decimal(valor);
const ids = { animal: uid(1), tentativa: uid(2), preparo: uid(3), protocolo: uid(4), movimento: uid(5), servico: uid(6), compartilhado: uid(7), vinculo: uid(8) };
const classificacao = () => ({ id: uid(9), versao: 1, finalidade: "REPRODUCAO", materialNaoAplicavel: false, servicoNaoAplicavel: true,
  coberturaServico: "PROCEDIMENTO", valorMaterialDocumentado: null as Prisma.Decimal | null, documentoMaterial: null as unknown });
function criarTx() {
  const tentativas = [{ id: ids.tentativa, animalId: ids.animal, propriedadeId: 1, data: new Date("2026-01-10"), tipo: "IA", ciclo: 1, ordem: 1,
    status: "VALIDO", consumoMantido: false, origemMaterial: "ESTOQUE", movimentoEstoqueId: ids.movimento, operacaoServicoId: ids.servico,
    valorProdutoAtribuido: D("50.00"), valorServicoAtribuido: D("20.00"), classificacaoCusto: null,
    tarefa: { execucaoId: ids.protocolo }, vinculosProtocolo: [] }];
  const aplicacoes = [{ id: ids.preparo, animalId: ids.animal, propriedadeId: 1, data: new Date("2026-01-05"), nomeProdutoAplicado: "Preparatório",
    status: "VALIDO", consumoMantido: false, origemInsumo: "ESTOQUE", movimentoEstoqueId: uid(10), operacaoServicoId: null,
    valorProdutoAtribuido: D("30.00") as Prisma.Decimal | null, valorServicoAtribuido: null,
    classificacaoCusto: classificacao(), tarefa: { execucaoId: ids.protocolo } as { execucaoId: string } | null, vinculosProtocolo: [] }];
  const vinculos = [{ id: ids.vinculo, tentativaId: ids.tentativa, aplicacaoId: ids.preparo, exameId: null, participacaoId: null,
    modo: "INTEGRAL", valorMaterial: null as Prisma.Decimal | null, valorServico: null as Prisma.Decimal | null, encerradoEm: null }];
  type Condicao = { id?: { in?: string[] }; OR?: Array<{ tarefa?: { execucaoId: { in: string[] } } }>; AND?: Condicao[] };
  const selecionar = <T extends { id: string; tarefa: { execucaoId: string } | null }>(fontes: T[], query: { where?: Condicao }) => {
    const grupo = [query.where, ...query.where?.AND ?? []].flatMap(c => c?.OR ?? []).find(c => c.tarefa)?.tarefa?.execucaoId.in;
    return fontes.filter(f => (!query.where?.id?.in || query.where.id.in.includes(f.id)) && (!grupo || f.tarefa && grupo.includes(f.tarefa.execucaoId)));
  };
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(0),
    animal: { findFirst: vi.fn().mockResolvedValue({ id: ids.animal }) },
    tentativaReprodutiva: { findFirst: vi.fn().mockResolvedValue({ id: ids.tentativa }), findMany: vi.fn().mockImplementation(async q => selecionar(tentativas,q)) },
    aplicacaoProduto: { findMany: vi.fn().mockImplementation(async q => selecionar(aplicacoes,q)) },
    manejoAnimal: {findMany:vi.fn().mockResolvedValue([])},
    exameAnimal: { findMany: vi.fn().mockResolvedValue([]) },
    participacaoProtocolo: { findFirst: vi.fn().mockResolvedValue({ id: ids.protocolo }), findMany: vi.fn().mockResolvedValue([]) },
    programacaoProtocolo: { findFirst: vi.fn().mockResolvedValue({ id: uid(11) }) },
    fechamentoConsumo: { findMany: vi.fn().mockResolvedValue([]) },
    destinoInternoLeite: { findMany: vi.fn().mockResolvedValue([]) },
    fornecimentoNutricionalLeite: { findMany: vi.fn().mockResolvedValue([]) },
    fornecimentoColostro: { findMany: vi.fn().mockResolvedValue([]) },
    movimentoEstoque: { findMany: vi.fn().mockResolvedValue([]) },
    vinculoPreparoTentativa: { findMany: vi.fn().mockImplementation(async q => vinculos.filter(v => !q.where?.tentativaId || typeof q.where.tentativaId === "string" ? !q.where?.tentativaId || v.tentativaId === q.where.tentativaId : q.where.tentativaId.in.includes(v.tentativaId))), create: vi.fn(), update: vi.fn() },
    classificacaoCustoPecuaria: { findFirst: vi.fn().mockResolvedValue(aplicacoes[0].classificacaoCusto), create: vi.fn(),
      update: vi.fn().mockImplementation(async ({data: valor}) => ({ id: uid(9), ...valor })) },
  };
  contexto.tx = tx;
  return { tx, tentativas, aplicacoes, vinculos };
}
const banco = (tx: ReturnType<typeof criarTx>["tx"]) => tx as unknown as Prisma.TransactionClient;
const consulta = (filtro: Record<string, unknown>) => consultaCustosSchema.parse(filtro);
beforeEach(() => { vi.clearAllMocks(); });

describe("contraprovas do serviço de custos sem banco", () => {
  it("consulta tentativa, protocolo e animal retorna100 nas três visões sem somar200", async () => {
    const {tx} = criarTx();
    for (const filtro of [{ tentativaId: ids.tentativa }, { participacaoId: ids.protocolo }, { animalId: ids.animal }]) {
      const resultado = await consultarCustosTx(banco(tx),1,consulta(filtro),true);
      expect(resultado).toMatchObject({ totalConhecido: "100.00", cobertura: "COMPLETO" });
    }
  });

  it("preparatório compartilhado ainda sem vínculo fica no protocolo/animal e não é jogado na tentativa", async () => {
    const {tx, aplicacoes} = criarTx();
    aplicacoes.push({ ...aplicacoes[0], id: ids.compartilhado, movimentoEstoqueId: uid(12), nomeProdutoAplicado: "Preparatório ainda não atribuído", valorProdutoAtribuido: D("10.00") });
    expect((await consultarCustosTx(banco(tx),1,consulta({tentativaId:ids.tentativa}),true)).totalConhecido).toBe("100.00");
    const protocolo = await consultarCustosTx(banco(tx),1,consulta({participacaoId:ids.protocolo}),true);
    expect(protocolo.totalConhecido).toBe("110.00");
    expect(protocolo.atribuicoesPreparos.find(p => p.fonteId === ids.compartilhado)).toMatchObject({ aAtribuir: true, vinculos: [] });
  });

  it("preparo avulso30 repartido10/20 mantém cada protocolo com sua parcela e animal com30", async () => {
    const {tx,tentativas,aplicacoes,vinculos} = criarTx();
    tentativas[0].valorProdutoAtribuido = D("0"); tentativas[0].valorServicoAtribuido = D("0");
    tentativas.push({ ...tentativas[0], id:uid(30), movimentoEstoqueId:uid(31), tarefa:{execucaoId:uid(32)} });
    aplicacoes[0].tarefa = null;
    vinculos[0].modo = "PARCELA"; vinculos[0].valorMaterial = D("10.00");
    vinculos.push({ ...vinculos[0], id:uid(33), tentativaId:uid(30), valorMaterial:D("20.00") });
    for (const [filtro,esperado] of [
      [{tentativaId:ids.tentativa},"10.00"], [{tentativaId:uid(30)},"20.00"],
      [{participacaoId:ids.protocolo},"10.00"], [{participacaoId:uid(32)},"20.00"], [{animalId:ids.animal},"30.00"],
    ] as const) {
      expect((await consultarCustosTx(banco(tx),1,consulta(filtro),true)).totalConhecido).toBe(esperado);
    }
  });

  it("recorte pela data do fato e paginação preservam total integral e subtotal conferível", async () => {
    const {tx} = criarTx();
    const resultado = await consultarCustosTx(banco(tx),1,consulta({tentativaId:ids.tentativa,inicio:"2026-01-08",fim:"2026-01-12",limite:1}),true);
    expect(resultado.totalConhecido).toBe("70.00");
    expect(resultado.totalIntegral?.totalConhecido).toBe("100.00");
    expect(resultado.totalComponentes).toBe(2); expect(resultado.componentes).toHaveLength(1);
    expect(resultado.periodo).toMatchObject({ referencia: "DATA_DO_FATO" });
  });

  it("sem verValores oculta composição, documentos com preços e saldos das atribuições", async () => {
    const {tx, aplicacoes} = criarTx();
    aplicacoes[0].classificacaoCusto.documentoMaterial = { referencia: "Preço R$30,00", evidencia: "Comprovante: R$30,00" };
    const resultado = await consultarCustosTx(banco(tx),1,consulta({tentativaId:ids.tentativa}),false);
    expect(resultado).toMatchObject({ situacao: "OCULTO", cobertura: "COMPLETO", totalConhecido: null });
    expect(resultado.componentes.every(c => c.valor === null && c.origemId === null)).toBe(true);
    expect(resultado.fontes.every(f => f.documentoMaterial === null)).toBe(true);
    expect(resultado.atribuicoesPreparos.flatMap(p => p.parcelas).every(p => p.valorOrigem === null && p.valorAtribuido === null && p.restante === null)).toBe(true);
    expect(JSON.stringify(resultado)).not.toContain("30,00");
  });
  it("leitura operacional revela o custo conhecido sem liberar a evidência documental", async () => {
    const {tx, aplicacoes} = criarTx();
    aplicacoes[0].classificacaoCusto.documentoMaterial = { referencia: "Nota privada", evidencia: "Documento financeiro privado" };
    const resultado = await consultarCustosTx(banco(tx),1,consulta({tentativaId:ids.tentativa}),true,false);
    expect(resultado).toMatchObject({ situacao: "COMPLETO", totalConhecido: "100.00" });
    expect(resultado.fontes.every(f => f.documentoMaterial === null)).toBe(true);
    expect(JSON.stringify(resultado)).not.toContain("Documento financeiro privado");
  });
  it("consulta de animal exige passagem pelo sítio, preservando o vínculo histórico", async () => {
    const {tx} = criarTx();
    await consultarCustosTx(banco(tx),1,consulta({animalId:ids.animal}),true,false);
    expect(tx.animal.findFirst).toHaveBeenCalledWith({where:{id:ids.animal,localizacoes:{some:{propriedadeId:1}}},select:{id:true}});
    tx.animal.findFirst.mockResolvedValue(null);
    await expect(consultarCustosTx(banco(tx),2,consulta({animalId:ids.animal}),true,false)).rejects.toMatchObject({code:"NAO_ENCONTRADO"});
  });

  it("classificação simples sem documento produz SQL NULL, sem fabricar JSON null incompatível", async () => {
    const {tx} = criarTx();
    await classificarCusto({ chave:uid(20),propriedadeId:1,tipo:"APLICACAO",fonteId:ids.preparo,versao:1,motivo:"Finalidade conferida no fato",
      finalidade:"REPRODUCAO",materialNaoAplicavel:false,servicoNaoAplicavel:true,coberturaServico:"PROCEDIMENTO",materialDocumentado:null },null);
    expect(tx.classificacaoCustoPecuaria.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({ documentoMaterial:Prisma.DbNull })}));
  });

  it("corrigir valor documental abaixo da parcela já atribuída é recusado antes da gravação", async () => {
    const {tx, aplicacoes, vinculos} = criarTx();
    aplicacoes[0].origemInsumo = "SEM_ORIGEM_JUSTIFICADA"; aplicacoes[0].movimentoEstoqueId = null as unknown as string; aplicacoes[0].valorProdutoAtribuido = null;
    aplicacoes[0].classificacaoCusto.valorMaterialDocumentado = D("30.00");
    vinculos[0].modo = "PARCELA"; vinculos[0].valorMaterial = D("20.00");
    await expect(classificarCusto({ chave:uid(21),propriedadeId:1,tipo:"APLICACAO",fonteId:ids.preparo,versao:1,motivo:"Correção documental conferida",
      finalidade:"REPRODUCAO",materialNaoAplicavel:false,servicoNaoAplicavel:true,coberturaServico:"PROCEDIMENTO",materialDocumentado:{valor:"19.99",referencia:"Documento corrigido",evidencia:"Correção observada no comprovante"} },null))
      .rejects.toMatchObject({code:"CONFLITO"});
    expect(tx.classificacaoCustoPecuaria.update).not.toHaveBeenCalled();
  });

  it("cronologia da tentativa é relida após a trava, evitando vincular preparo posterior ao alvo corrigido", async () => {
    const {tx,tentativas} = criarTx(); let leiturasAlvo = 0;
    tx.tentativaReprodutiva.findMany.mockImplementation(async q => {
      if (q.where?.id?.in?.includes(ids.tentativa)) { leiturasAlvo++; return [{ ...tentativas[0],data:new Date(leiturasAlvo === 1 ? "2026-01-10" : "2026-01-04") }]; }
      return [];
    });
    await expect(vincularPreparo({chave:uid(22),propriedadeId:1,tentativaId:ids.tentativa,tipo:"APLICACAO",fonteId:ids.preparo,modo:"INTEGRAL",valorMaterial:null,valorServico:null,motivo:"Preparo vinculado à tentativa"},null))
      .rejects.toMatchObject({code:"CONFLITO"});
    expect(leiturasAlvo).toBeGreaterThanOrEqual(2);
    expect(tx.vinculoPreparoTentativa.create).not.toHaveBeenCalled();
  });
});

it("filtra preparatórios por data inclusiva e finalidade antes de paginar, conservando fontes de edição", async () => {
  const { tx, vinculos } = criarTx();
  vinculos.length = 0;
  for (const filtro of [{ inicio: "2026-01-06" }, { fim: "2026-01-04" }, { finalidade: "SANIDADE" }, { finalidade: "SEM_CLASSIFICACAO" }]) {
    const r = await consultarCustosTx(banco(tx), 1, consulta({ animalId: ids.animal, ...filtro }), true);
    expect(r.atribuicoesPreparos).toEqual([]);
    expect(r.fontes.some(f => f.id === ids.preparo)).toBe(true);
  }
  const r = await consultarCustosTx(banco(tx), 1, consulta({ animalId: ids.animal, inicio: "2026-01-05", fim: "2026-01-05", finalidade: "REPRODUCAO", limite: 1, pagina: 2 }), true);
  expect(r.atribuicoesPreparos).toEqual([expect.objectContaining({ fonteId: ids.preparo, aAtribuir: true })]);
});
it("o editor da tentativa conserva vínculos fora do recorte para permitir sua correção", async () => {
  const { tx } = criarTx();
  const r = await consultarCustosTx(banco(tx), 1, consulta({ tentativaId: ids.tentativa, inicio: "2026-01-10" }), true);
  expect(r.atribuicoesPreparos[0].vinculos[0].id).toBe(ids.vinculo);
});

it("tentativa e exame externos entram no protocolo uma vez pelo vínculo factual, sem consumir nem duplicar preparo", async () => {
  const { tx, tentativas, vinculos } = criarTx();
  const externa = {
    ...tentativas[0],
    tarefa: null,
    participacoesExplicitas: [{ participacaoId: ids.protocolo }],
  };
  tx.tentativaReprodutiva.findMany.mockResolvedValue([externa]);
  tx.aplicacaoProduto.findMany.mockResolvedValue([]);
  tx.exameAnimal.findMany.mockResolvedValue([
    {
      id: uid(80),
      animalId: ids.animal,
      propriedadeId: 1,
      data: new Date("2026-02-10"),
      status: "VALIDO",
      realizacao: "REALIZADO",
      operacaoServicoId: uid(81),
      valorServicoAtribuido: D("5.00"),
      classificacaoCusto: null,
      tarefa: null,
      vinculosProtocolo: [],
      demandaAcompanhamento: null,
      interpretacao: { TentativaReprodutiva: externa, GestacaoAnimal: null },
    },
  ]);
  vinculos.length = 0;
  const resultado = await consultarCustosTx(
    banco(tx),
    1,
    consulta({ participacaoId: ids.protocolo }),
    true,
  );
  expect(resultado.totalConhecido).toBe("75.00");
  expect(resultado.componentes).toHaveLength(3);
  expect(tx.tentativaReprodutiva.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        propriedadeId: 1,
        AND: expect.arrayContaining([
          expect.objectContaining({
            OR: expect.arrayContaining([
              {
                participacoesExplicitas: {
                  some: {
                    revogadoEm: null,
                    participacaoId: { in: [ids.protocolo] },
                  },
                },
              },
            ]),
          }),
        ]),
      }),
    }),
  );
  expect(tx.$executeRaw).not.toHaveBeenCalled();
});

it("limita a consulta de vínculos da ficha à matriz escolhida no sítio", async () => {
  const { tx } = criarTx();
  await consultarCustosTx(banco(tx), 1, consulta({ animalId: ids.animal }), true);
  expect(tx.vinculoPreparoTentativa.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ encerradoEm: null, tentativa: { propriedadeId: 1, animalId: ids.animal } }),
  }));
});

describe("alimentação na ficha individual", () => {
  const animalId = ids.animal;
  const data = new Date("2026-01-11");
  const destino = {
    id: uid(200), data, quantidadeLitros: D("6"), movimentoId: uid(201), natureza: "LEITE_NAO_COMERCIAL",
    parcelas: [{ animalId, quantidadeLitros: D("2") }, { animalId: uid(202), quantidadeLitros: D("4") }],
  };
  const movimento = (id: string, valor: string | null) => ({
    id, quantidade: D("6"), reversaoDeId: null, entradaProducaoLeite: null,
    alocacoesLeite: [{ id: uid(203), valorTotal: valor == null ? null : D(valor), entrada: { apuracoes: [] } }],
  });

  it("inclui a parcela reapurada sem contaminar tentativa, classificação, serviços ou edição", async () => {
    const { tx } = criarTx();
    tx.destinoInternoLeite.findMany.mockResolvedValue([destino]);
    const baixa = movimento(destino.movimentoId, null);
    tx.movimentoEstoque.findMany.mockResolvedValue([{
      ...baixa, alocacoesLeite: [{
        ...baixa.alocacoesLeite[0], entrada: { apuracoes: [{ apropriacoes: [{ alocacaoId: uid(203), valorTotal: D("10.01") }] }] },
      }],
    }]);
    const r = await consultarCustosTx(banco(tx), 1, consulta({ animalId }), true);
    expect(r).toMatchObject({
      totalConhecido: "103.34", totaisNatureza: { material: "83.34", servico: "20.00" },
      totalComponentes: 5, componentesPendentes: 0, totalIntegral: null, mediaPorTentativa: { mediaConhecida: "100.00" },
    });
    expect(r.componentes.find(c => c.fonteId === destino.id)).toMatchObject({
      tipoFonte: "NUTRICAO", natureza: "MATERIAL", valor: "3.34", origemId: destino.movimentoId,
      finalidade: null, descricao: "Leite não comercial · destino individual · 2,000 L",
    });
    expect(r.procedimentos.itens[0]).toMatchObject({ fonteId: destino.id, servico: { situacao: "NAO_APLICAVEL" } });
    expect(r.fontes.some(f => f.id === destino.id)).toBe(false);
    expect(r.limitacoes.some(l => l.includes("preço de compra"))).toBe(true);
    const oculto = await consultarCustosTx(banco(tx), 1, consulta({ animalId }), false);
    expect(oculto).toMatchObject({ situacao: "OCULTO", totalConhecido: null, totaisNatureza: { material: null, servico: null } });
    expect(oculto.componentes.find(c => c.fonteId === destino.id)).toMatchObject({ valor: null, origemId: null });
    expect(JSON.stringify(oculto)).not.toContain(destino.movimentoId);
    expect(oculto.procedimentos.itens[0]).toMatchObject({ totalConhecido: null, material: { situacao: "OCULTO" } });
  });

  it("mantém cada fornecimento sem apuração pendente, sem mudar o custo conhecido dos outros fatos", async () => {
    const { tx } = criarTx();
    tx.destinoInternoLeite.findMany.mockResolvedValue([
      destino, { ...destino, id: uid(204), natureza: "COLOSTRO", movimentoId: uid(205),
        parcelas: [{ animalId, quantidadeLitros: D("6"), fornecimentoColostroId: uid(206) }] },
    ]);
    tx.movimentoEstoque.findMany.mockResolvedValue([movimento(destino.movimentoId, null)]);
    const r = await consultarCustosTx(banco(tx), 1, consulta({ animalId, limite: 1 }), true);
    expect(r).toMatchObject({ totalConhecido: "100.00", totalComponentes: 6, cobertura: "PARCIAL", componentesPendentes: 2 });
    expect(r.componentes).toHaveLength(1);
    const pendente = await consultarCustosTx(banco(tx), 1, consulta({ animalId, inicio: "2026-01-11", fim: "2026-01-11", finalidade: "SEM_CLASSIFICACAO" }), true);
    expect(pendente).toMatchObject({ totalConhecido: null, totalComponentes: 2, cobertura: "DESCONHECIDO", componentesPendentes: 2 });
    expect(pendente.componentes[1]).toMatchObject({ fonteId: uid(206), estado: "DESCONHECIDO", valor: null });
    const periodo = { gte: data, lte: data };
    expect(tx.destinoInternoLeite.findMany.mock.calls.at(-1)?.[0].where).toMatchObject({
      propriedadeId: 1, status: "CONFIRMADO", data: periodo, natureza: { in: ["LEITE_COMUM", "LEITE_NAO_COMERCIAL", "COLOSTRO"] },
      movimento: { propriedadeId: 1, tipo: "SAIDA", origem: "NUTRICAO", status: "CONFIRMADO", reversaoDeId: null, MovimentoFornecimentoNutricionalLeite: null },
      parcelas: { some: { ativo: true, animalId: { in: [animalId] } } },
    });
    expect(tx.fornecimentoColostro.findMany.mock.calls.at(-1)?.[0].where).toMatchObject({
      propriedadeId: 1, status: "VALIDO", data: periodo, cria: { animalId: { in: [animalId] } }, parcelasDestinoLeite: { none: { ativo: true } },
    });
  });

  it("não consulta a alimentação em preparatórios, tentativas ou finalidades classificadas", async () => {
    const { tx } = criarTx();
    for (const filtro of [{ animalId, finalidade: "SANIDADE" }, { animalId, finalidade: "ROTINA" },
      { animalId, finalidade: "REPRODUCAO" }, { tentativaId: ids.tentativa }, { participacaoId: ids.protocolo }]) {
      await consultarCustosTx(banco(tx), 1, consulta(filtro), true);
    }
    expect(tx.destinoInternoLeite.findMany).not.toHaveBeenCalled();
    expect(tx.fornecimentoNutricionalLeite.findMany).not.toHaveBeenCalled();
    expect(tx.fornecimentoColostro.findMany).not.toHaveBeenCalled();
  });

  it("usa a parcela real da oferta coletiva, sem reatribuir o fechamento habitual nem a referência comercial", async () => {
    const { tx } = criarTx();
    const oferta = {
      id: uid(210), data, quantidadeLitros: D("12"), referencias: [{ valorTotal: D("500") }],
      movimentos: [{ movimentoId: uid(211), quantidadeLitros: D("6") }, { movimentoId: uid(212), quantidadeLitros: D("6") }],
      parcelas: [{ animalId, quantidadeLitros: D("3") }, { animalId: uid(213), quantidadeLitros: D("9") }],
    };
    tx.fornecimentoNutricionalLeite.findMany.mockResolvedValue([oferta]);
    tx.movimentoEstoque.findMany.mockResolvedValue([movimento(uid(211), "8"), movimento(uid(212), "16")]);
    const filtro = consulta({ animalId, inicio: "2026-01-11" });
    const r = await consultarCustosTx(banco(tx), 1, filtro, true);
    expect(r).toMatchObject({ totalConhecido: "6.00", cobertura: "COMPLETO", totalComponentes: 1 });
    expect(r.componentes[0]).toMatchObject({ descricao: "Leite · oferta do bezerreiro · 3,000 L", origemId: null, valor: "6.00" });
    expect(tx.fornecimentoNutricionalLeite.findMany.mock.calls[0][0].where).toMatchObject({
      propriedadeId: 1, status: "CONFIRMADO", data: { gte: data },
      ItemFechamentoConsumo: { fechamentoId: null, grupoOferta: { oferta: { propriedadeId: 1, status: "CONFIRMADO" } } },
      parcelas: { some: { animalId, quantidadeLitros: { gt: 0 } } },
    });
    expect(tx.movimentoEstoque.findMany).toHaveBeenCalledTimes(1);
    tx.movimentoEstoque.findMany.mockResolvedValue([movimento(uid(211), "8"), movimento(uid(212), null)]);
    expect(await consultarCustosTx(banco(tx), 1, filtro, true)).toMatchObject({ totalConhecido: null, componentesPendentes: 1 });
    tx.fornecimentoNutricionalLeite.findMany.mockResolvedValue([{ ...oferta, movimentos: [oferta.movimentos[0]] }]);
    expect(await consultarCustosTx(banco(tx), 1, filtro, true)).toMatchObject({ totalConhecido: null, componentesPendentes: 1 });
  });

  it("distingue parcela de custo zero, volume sem cobertura e colostro sem origem", async () => {
    const { tx } = criarTx();
    tx.destinoInternoLeite.findMany.mockResolvedValue([
      destino, { ...destino, id: uid(214), movimentoId: uid(215), parcelas: [destino.parcelas[0]] },
    ]);
    tx.fornecimentoColostro.findMany.mockResolvedValue([{ id: uid(216), data, cria: { animalId }, quantidadeLitros: null, alocacoesOrigem: [] }]);
    tx.movimentoEstoque.findMany.mockResolvedValue([movimento(destino.movimentoId, "0"), movimento(uid(215), "20")]);
    const r = await consultarCustosTx(banco(tx), 1, consulta({ animalId, inicio: "2026-01-11" }), true);
    expect(r).toMatchObject({ totalConhecido: "0.00", cobertura: "PARCIAL", totalComponentes: 3, componentesPendentes: 2 });
    expect(r.componentes.map(c => c.valor)).toEqual(["0.00", null, null]);
    expect(r.componentes[2]).toMatchObject({ descricao: "Fornecimento de colostro", estadoFato: "VALIDO" });
  });
});

it("colostro de duas origens preserva a parte comprovada e conta uma pendência no mesmo fornecimento", async () => {
  const { tx } = criarTx();
  const animalId = ids.animal;
  const data = new Date("2026-01-11");
  const fornecimento = { id: uid(220), cria: { animalId }, data, criadoEm: data, quantidadeLitros: D("2") };
  const alocacoes = [1, 2].map(i => ({ id: uid(220 + i), origemId: uid(230 + i), movimentoId: uid(240 + i),
    quantidadeLitros: D("1"), fornecimentoId: fornecimento.id, fornecimento }));
  tx.fornecimentoColostro.findMany.mockResolvedValue([{ ...fornecimento, alocacoesOrigem: alocacoes }]);
  const alocacoesAtivas = vi.fn(async ({ where }: { where: { origemId?: string } }) =>
    alocacoes.filter(a => !where.origemId || a.origemId === where.origemId));
  Object.assign(tx, {
    alocacaoFornecimentoColostro: { findMany: alocacoesAtivas },
    origemColostro: { findFirst: vi.fn(async () => ({ quantidadeLitros: D("1"), loteColostro: { entrada: { movimentoId: uid(249) } } })) },
    origemPreparoColostro: { findMany: vi.fn().mockResolvedValue([]) },
  });
  tx.movimentoEstoque.findMany.mockResolvedValue([{
    id: uid(241), quantidade: D("1"), reversaoDeId: null, entradaProducaoLeite: null,
    alocacoesLeite: [{ id: uid(250), valorTotal: D("3.70"), entrada: { apuracoes: [] } }],
  }]);
  const r = await consultarCustosTx(banco(tx), 1, consulta({ animalId, inicio: "2026-01-11" }), true);
  expect(alocacoesAtivas.mock.calls[0][0].where).toMatchObject({ fornecimentoId: { in: [fornecimento.id] }, ativo: true });
  expect(r).toMatchObject({ totalConhecido: "3.70", componentesPendentes: 1, totalComponentes: 2, cobertura: "PARCIAL" });
  expect(r.procedimentos).toMatchObject({ total: 1, itens: [{ fonteId: fornecimento.id, totalConhecido: "3.70", cobertura: "PARCIAL" }] });
});

it("agregado omite associações do protocolo sem mudar as fontes monetárias, classificação nem pendências", async () => {
  const { tx, tentativas, aplicacoes } = criarTx();
  const base = { animalId: ids.animal, status: "VALIDO", data: new Date("2026-01-08"),
    operacaoServicoId: ids.servico, valorServicoAtribuido: D("10"), classificacaoCusto: null };
  const entidades = [
    { tabela: tx.tentativaReprodutiva, fato: tentativas[0] },
    { tabela: tx.aplicacaoProduto, fato: aplicacoes[0] },
    { tabela: tx.exameAnimal, fato: { ...base, id: uid(301), tarefa: null, vinculosProtocolo: [], interpretacao: { TentativaReprodutiva: tentativas[0] }, demandaAcompanhamento: null } },
    { tabela: tx.manejoAnimal, fato: { ...base, id: uid(302), tipo: "RETIRADA_DISPOSITIVO", realizacaoMantida: false, valorServicoAtribuido: null,
      tarefa: { execucaoId: ids.protocolo, nomeSnapshot: "Retirada" }, vinculosTarefa: [] } },
    { tabela: tx.participacaoProtocolo, fato: { ...base, id: ids.protocolo, inicio: base.data, canceladaEm: null, protocolo: { nome: "IATF" } } },
  ];
  for (const { tabela, fato } of entidades) {
    tabela.findMany.mockImplementation(async ({ select }) => [Object.fromEntries(Object.entries(fato).filter(([k]) => select[k]))]);
  }
  const filtro = { animalIds: [ids.animal] };
  const completo = await carregarFontesCustoTx(banco(tx), 1, filtro);
  const resumo = await carregarFontesCustoTx(banco(tx), 1, { ...filtro, omitirVinculosProtocolo: true });
  expect(completo.every(f => f.participacaoId === ids.protocolo)).toBe(true);
  expect(resumo.filter(f => f.tipo !== "PARTICIPACAO").every(f => f.participacaoId == null)).toBe(true);
  expect(resumo.find(f => f.tipo === "APLICACAO")?.classificacao?.finalidade).toBe("REPRODUCAO");
  const custos = (fontes: typeof resumo) => consolidarCustos(fontes.flatMap(componentesDaFonte));
  const a = custos(completo), b = custos(resumo);
  expect(a).toMatchObject({ totalConhecido: "120.00", cobertura: "PARCIAL", componentesPendentes: 1 });
  expect(b).toMatchObject({ totalConhecido: a.totalConhecido, cobertura: a.cobertura, componentesPendentes: a.componentesPendentes });
  expect(b.componentes.map(c => [c.chave, c.estado, c.valor])).toEqual(a.componentes.map(c => [c.chave, c.estado, c.valor]));
  for (const { tabela } of entidades) {
    const [detalhe, agregado] = tabela.findMany.mock.calls;
    expect(agregado[0].where).toEqual(detalhe[0].where);
    const relacoes = Object.keys(agregado[0].select).filter(k => typeof agregado[0].select[k] === "object");
    expect(relacoes).toEqual([]);
  }
  const ficha = await carregarFontesCustoTx(banco(tx), 1, { animalId: ids.animal, omitirVinculosProtocolo: true });
  expect(ficha).toEqual(completo);
});

import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const deps = vi.hoisted(() => ({
  confirmarRascunhoOperacao: vi.fn(),
  criarGenitorTx: vi.fn(),
  vincularPropostaTx: vi.fn(),
}));
vi.mock("./caixa.js", () => ({ vincularPropostaTx: deps.vincularPropostaTx }));
vi.mock("../financeiro/operacoes.js", () => ({ confirmarRascunhoOperacao: deps.confirmarRascunhoOperacao }));
vi.mock("../pecuaria/rebanho/genitores.js", () => ({ criarGenitorTx: deps.criarGenitorTx }));

import { conferirReenvioOperacaoTx, hashConfirmacao } from "../financeiro/idempotencia.js";
import { planejarArremate, registrarArremateTx } from "./arremates.js";
import { dividirIgualmente } from "./rateio.calc.js";
import { registrarArremateSchema, type RegistrarArremateInput } from "./schemas.js";

const LEILOEIRA = "00000000-0000-4000-8000-0000000000a1";
const JOAO = "00000000-0000-4000-8000-0000000000b1";
const SERRA = "00000000-0000-4000-8000-0000000000b2";
const CENTRO = "00000000-0000-4000-8000-0000000000c1";

const [nos, joao, serra] = dividirIgualmente(3);
const base = (extra: Partial<RegistrarArremateInput> = {}): RegistrarArremateInput => registrarArremateSchema.parse({
  leilao: { nome: "Leilão Elite Genética Vale do Cedro", data: "2026-11-28", lote: "12", leiloeiraId: LEILOEIRA },
  animal: { destino: "SITIO", dados: { brinco: "VC1287", nome: "Aurora FIV do Cedro", sexo: "F", dataNascimento: "2023-03-14", aptidao: "REPRODUCAO" }, registro: "VCED 1287" },
  lance: { valorParcela: 32000, parcelas: 30, comissaoPct: 5 },
  pagamento: { primeiroVencimento: "2027-01-05", frequencia: "MENSAL", comissaoVencimento: "2026-12-05" },
  cotas: [{ propria: true, percentual: nos }, { parceiroId: JOAO, percentual: joao }, { parceiroId: SERRA, percentual: serra }],
  centroCustoId: CENTRO,
  ...extra,
});
const soma = (v: number[]) => v.reduce((s, x) => s + x, 0);

describe("planejarArremate", () => {
  it("arredonda meio centavo da comissão e mantém o vencimento no último dia de fevereiro", () => {
    const plano = planejarArremate(base({
      cotas: null, lance: { valorParcela: 25, parcelas: 2, comissaoPct: 1.13 },
      pagamento: { primeiroVencimento: "2027-01-31", frequencia: "MENSAL" },
    }));
    expect(plano.comissaoCentavos).toBe(57);
    expect(plano.notaCheiaCentavos).toBe(5057);
    expect(plano.parcelas.at(-1)).toEqual({ centavos: 2500, dataVencimento: "2027-02-28" });
  });

  it("recusa datas inexistentes, frações de centavo e comissão que o cadastro não representa", () => {
    const entrada = base();
    for (const campos of [
      { leilao: { ...entrada.leilao, data: "2026-02-29" } },
      { pagamento: { ...entrada.pagamento, comissaoVencimento: "2027-02-31" } },
      { lance: { ...entrada.lance, valorParcela: 12.015 } },
      { lance: { ...entrada.lance, comissaoPct: 1.123 } },
    ]) expect(registrarArremateSchema.safeParse({ ...entrada, ...campos }).success).toBe(false);
  });

  it("nota de 30 × R$ 32.000 + 5% em 3 sócios: 31 parcelas nossas somando R$ 336.000,00", () => {
    const plano = planejarArremate(base());
    expect(plano.notaCheiaCentavos).toBe(100_800_000);
    expect(plano.parcelas).toHaveLength(31);
    expect(plano.parcelas[0]).toEqual({ centavos: 1_600_000, dataVencimento: "2026-12-05" });
    expect(plano.parcelas[1]).toEqual({ centavos: 1_066_667, dataVencimento: "2027-01-05" });
    expect(plano.parcelas.at(-1)?.dataVencimento).toBe("2029-06-05");
    expect(soma(plano.parcelas.map((p) => p.centavos))).toBe(33_600_000);
    expect(plano.itemAnimalCentavos + plano.itemComissaoCentavos).toBe(33_600_000);
    expect(plano.itemComissaoCentavos).toBe(1_600_000);
    expect(plano.partesPorCota).toEqual([33_600_000, 33_600_000, 33_600_000]);
  });

  it("só nós: a nota inteira é nossa", () => {
    const plano = planejarArremate(base({ cotas: null }));
    expect(soma(plano.parcelas.map((p) => p.centavos))).toBe(100_800_000);
    expect(plano.partesPorCota).toEqual([100_800_000]);
  });

  it("sem comissão: nenhuma parcela de comissão e comissão vencendo na data do leilão por padrão", () => {
    const semComissao = planejarArremate(base({ lance: { valorParcela: 32000, parcelas: 30, comissaoPct: 0 } }));
    expect(semComissao.parcelas).toHaveLength(30);
    expect(semComissao.itemComissaoCentavos).toBe(0);
    const comPadrao = planejarArremate(base({ pagamento: { primeiroVencimento: "2027-01-05", frequencia: "MENSAL" } }));
    expect(comPadrao.parcelas[0].dataVencimento).toBe("2026-11-28");
  });
});

describe("plano de parcelas em grupos (2+2+2+2+2+20)", () => {
  const grupos = [
    { quantidade: 2, vencimento: "2026-11-28" }, { quantidade: 2, vencimento: "2026-12-28" }, { quantidade: 2, vencimento: "2027-01-27" },
    { quantidade: 2, vencimento: "2027-02-26" }, { quantidade: 2, vencimento: "2027-03-28" }, { quantidade: 20, vencimento: "2027-04-28", mensal: true },
  ];

  it("expande os grupos na ordem e mantém o rateio acumulado", () => {
    const plano = planejarArremate(base({ pagamento: { grupos, comissaoVencimento: "2026-11-28", frequencia: "MENSAL" } } as never));
    const datas = plano.parcelas.map((p) => p.dataVencimento);
    expect(datas.slice(0, 4)).toEqual(["2026-11-28", "2026-11-28", "2026-11-28", "2026-12-28"]); // comissão + 2 à vista + 1ª de 30 dias
    expect(datas.at(-1)).toBe("2028-11-28");
    expect(plano.parcelas).toHaveLength(31);
    expect(soma(plano.parcelas.map((p) => p.centavos))).toBe(33_600_000);
  });

  it("recusa grupos que não somam o número de parcelas", () => {
    const r = registrarArremateSchema.safeParse({ ...base(), pagamento: { grupos: grupos.slice(0, 5) } });
    expect(r.error?.issues.map((i) => i.message)).toContain("Os grupos somam 10 parcelas, mas o lance tem 30");
  });

  it("sem grupos, exige a 1ª parcela", () => {
    const r = registrarArremateSchema.safeParse({ ...base(), pagamento: { frequencia: "MENSAL" } });
    expect(r.error?.issues.map((i) => i.message)).toContain("Informe a 1ª parcela ou o plano em grupos");
  });
});

describe("registrarArremateSchema", () => {
  it("recusa percentuais que somam 99,9999%", () => {
    const r = registrarArremateSchema.safeParse({ ...base(), cotas: [{ propria: true, percentual: "33,3333" }, { parceiroId: JOAO, percentual: "33,3333" }, { parceiroId: SERRA, percentual: "33,3333" }] });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("Os percentuais dos sócios precisam somar 100%");
  });

  it("recusa sócio repetido", () => {
    const r = registrarArremateSchema.safeParse({ ...base(), cotas: [{ propria: true, percentual: "50" }, { parceiroId: JOAO, percentual: "25" }, { parceiroId: JOAO, percentual: "25" }] });
    expect(r.error?.issues.map((i) => i.message)).toContain("Sócio repetido no condomínio");
  });

  it("animal que fica fora exige condomínio", () => {
    const r = registrarArremateSchema.safeParse({ ...base(), cotas: null, animal: { destino: "FORA", custodianteId: JOAO, nome: "Aurora", sexo: "F" } });
    expect(r.error?.issues.map((i) => i.message)).toContain("Animal que fica com outra pessoa só entra como condomínio");
  });
});

// ---------- gravação na transação ----------
function txFalso(genitor: { id: string; codigo: string | null } | null = null) {
  const criados: Record<string, unknown[]> = { arremate: [], condominio: [], composicao: [], cotas: [], auditoria: [], itensAtualizados: [] };
  const buscarArremate = vi.fn();
  const tx = {
    parceiro: { findMany: vi.fn(async () => [{ id: JOAO }, { id: SERRA }]) },
    genitorExterno: { findFirst: vi.fn(async () => genitor) },
    arremateLeilao: { findUnique: buscarArremate, create: vi.fn(async (a: { data: unknown }) => { criados.arremate.push(a.data); return { id: "arr-1" }; }) },
    condominioAnimal: { create: vi.fn(async (a: { data: unknown }) => { criados.condominio.push(a.data); return { id: "cond-1" }; }) },
    composicaoCondominio: { create: vi.fn(async (a: { data: unknown }) => { criados.composicao.push(a.data); return { id: "comp-1" }; }) },
    cotaCondominio: { createMany: vi.fn(async (a: { data: unknown[] }) => { criados.cotas.push(...a.data); return { count: a.data.length }; }) },
    itemOperacao: { updateMany: vi.fn(async (a: unknown) => { criados.itensAtualizados.push(a); return { count: 1 }; }) },
    auditoriaPecuaria: { create: vi.fn(async (a: { data: unknown }) => { criados.auditoria.push(a.data); return {}; }) },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, criados, buscarArremate };
}

beforeEach(() => {
  vi.clearAllMocks();
  deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-1", numero: 187, itens: [{ ordem: 1, animalId: "animal-1" }, { ordem: 2, animalId: null }] });
  deps.criarGenitorTx.mockResolvedValue({ id: "gen-1" });
});

describe("registrarArremateTx", () => {
  it.each(["IMS 1010", null])("não vincula por nome se o registro informado diverge do cadastro (%s)", async (codigo) => {
    const { tx } = txFalso({ id: "gen-2", codigo });
    const entrada = base({ animal: { destino: "FORA", custodianteId: JOAO, nome: "Aurora", sexo: "F", registro: "IMS 2290" } });
    await expect(registrarArremateTx(tx, { ...entrada, propriedadeId: 1 }, 7))
      .rejects.toMatchObject({ code: "CONFLITO", campo: "animal.registro" });
    expect(deps.confirmarRascunhoOperacao).not.toHaveBeenCalled();
    expect(deps.criarGenitorTx).not.toHaveBeenCalled();
  });

  it.each(["ims2290", undefined])("reutiliza o genitor sem trocar o código se o registro for equivalente ou omitido (%s)", async (registro) => {
    const { tx, criados } = txFalso({ id: "gen-2", codigo: "IMS 2290" });
    const entrada = base({ animal: { destino: "FORA", custodianteId: JOAO, nome: "Aurora", sexo: "F", registro } });
    await registrarArremateTx(tx, { ...entrada, propriedadeId: 1 }, 7);
    expect(criados.condominio[0]).toMatchObject({ genitorExternoId: "gen-2" });
    expect(deps.criarGenitorTx).not.toHaveBeenCalled();
  });

  it("conserva o registro do animal e a observação da compra na mesma ficha", async () => {
    const { tx } = txFalso();
    const entrada = base();
    if (entrada.animal.destino !== "SITIO") throw new Error("A compra deve incluir o animal.");
    entrada.animal.dados.observacao = "Recebido na sede";
    await registrarArremateTx(tx, { ...entrada, propriedadeId: 1 }, 7);
    const op = deps.confirmarRascunhoOperacao.mock.calls[0][1];
    expect(op.itens[0].animal.observacao).toBe("Registro informado no arremate: VCED 1287\nRecebido na sede");
  });

  it("avisa se registro e observação ultrapassam o limite da ficha, sem truncar o texto", async () => {
    const { tx } = txFalso();
    const entrada = base();
    if (entrada.animal.destino !== "SITIO") throw new Error("A compra deve incluir o animal.");
    entrada.animal.dados.observacao = "X".repeat(500);
    await expect(registrarArremateTx(tx, { ...entrada, propriedadeId: 1 }, 7))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "animal.dados.observacao" });
    expect(deps.confirmarRascunhoOperacao).not.toHaveBeenCalled();
  });

  it("não gera item nem parcela de comissão quando o centavo ficou com o outro sócio", async () => {
    const { tx } = txFalso();
    const entrada = base({
      lance: { valorParcela: 1, parcelas: 1, comissaoPct: 1 },
      cotas: [{ propria: true, percentual: "25" }, { parceiroId: JOAO, percentual: "75" }],
    });
    await registrarArremateTx(tx, { ...entrada, propriedadeId: 1 }, 7);
    const op = deps.confirmarRascunhoOperacao.mock.calls[0][1];
    expect(op.itens).toHaveLength(1);
    expect(op.financeiro.parcelas).toEqual([expect.objectContaining({ valor: 0.25 })]);
  });

  it("recusa vendedor indisponível antes de confirmar a operação", async () => {
    const { tx } = txFalso();
    const entrada = base();
    await expect(registrarArremateTx(tx, { ...entrada, propriedadeId: 1, leilao: { ...entrada.leilao, vendedorId: LEILOEIRA } }, 7))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "leilao.vendedorId" });
    expect(deps.confirmarRascunhoOperacao).not.toHaveBeenCalled();
  });

  it("animal no sítio: compra com o animal, só a nossa parte, e condomínio ligado ao animal criado", async () => {
    const { tx, criados } = txFalso();
    const r = await registrarArremateTx(tx, { ...base(), propriedadeId: 1 }, 7);
    expect(r).toEqual({ arremateId: "arr-1", operacaoId: "op-1", condominioId: "cond-1" });
    const op = deps.confirmarRascunhoOperacao.mock.calls[0][1];
    expect(op).toMatchObject({ tipo: "COMPRA_ANIMAIS", parceiroId: LEILOEIRA, propriedadeId: 1, centroCustoId: CENTRO, financeiro: { condicao: "A_PRAZO" } });
    expect(op.itens[0].animal).toMatchObject({ brinco: "VC1287", papelReprodutivo: "DOADORA" });
    expect(op.itens[0].descricao).toBe("Animal VC1287 (nossa parte de 33,3333%)");
    expect(op.itens[0].animal.observacao).toBe("Registro informado no arremate: VCED 1287");
    expect(op.itens[1].descricao).toBe("Comissão do leiloeiro (5%) (nossa parte de 33,3333%)");
    expect(op.itens[0].valorTotal + op.itens[1].valorTotal).toBe(336000);
    expect(op.financeiro.parcelas).toHaveLength(31);
    expect(criados.condominio[0]).toMatchObject({ animalId: "animal-1", genitorExternoId: null, arremateId: "arr-1" });
    expect(criados.cotas).toHaveLength(3);
    expect(criados.cotas[0]).toMatchObject({ propria: true, parceiroId: null, percentual: "33.3333333334", ordem: 1 });
    expect(criados.arremate[0]).toMatchObject({ notaCheia: "1008000.00", lanceParcela: "32000.00", parcelas: 30 });
    expect(deps.criarGenitorTx).not.toHaveBeenCalled();
  });

  it("animal fora: sem animal no item, genitor externo criado e item apontando o condomínio", async () => {
    const { tx, criados } = txFalso();
    deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-2", numero: 188, itens: [{ ordem: 1, animalId: null }] });
    await registrarArremateTx(tx, { ...base({ animal: { destino: "FORA", custodianteId: JOAO, nome: "Imperatriz TE da Serra", sexo: "F", registro: "IMS 2290" } }), propriedadeId: 1 }, 7);
    const op = deps.confirmarRascunhoOperacao.mock.calls[0][1];
    expect(op.itens.some((i: { animal?: unknown }) => i.animal)).toBe(false);
    expect(deps.criarGenitorTx).toHaveBeenCalledWith(tx, expect.objectContaining({ sexo: "F", nome: "Imperatriz TE da Serra", codigo: "IMS 2290" }), 7);
    expect(criados.condominio[0]).toMatchObject({ animalId: null, genitorExternoId: "gen-1", custodianteId: JOAO });
    expect(criados.itensAtualizados[0]).toMatchObject({ where: { operacaoId: "op-2", ordem: 1 }, data: { condominioId: "cond-1" } });
  });

  it("só nós: nenhum condomínio", async () => {
    const { tx, criados } = txFalso();
    const r = await registrarArremateTx(tx, { ...base({ cotas: null }), propriedadeId: 1 }, 7);
    expect(r.condominioId).toBeNull();
    expect(criados.condominio).toHaveLength(0);
    expect(criados.arremate).toHaveLength(1);
  });

  it("vindo de uma proposta conferida: marca a proposta e anexa os documentos na mesma transação", async () => {
    const { tx } = txFalso();
    const propostaId = "00000000-0000-4000-8000-0000000000d1";
    await registrarArremateTx(tx, { ...base({ cotas: null, propostaId }), propriedadeId: 1 }, 7);
    expect(deps.vincularPropostaTx).toHaveBeenCalledWith(tx, { propostaId, propriedadeId: 1, arremateId: "arr-1", operacaoId: "op-1", usuarioId: 7 });
  });

  it("sem proposta: nada a vincular", async () => {
    const { tx } = txFalso();
    await registrarArremateTx(tx, { ...base(), propriedadeId: 1 }, 7);
    expect(deps.vincularPropostaTx).not.toHaveBeenCalled();
  });

  it("sócio inexistente ou inativo é recusado antes de gravar", async () => {
    const { tx } = txFalso();
    (tx as unknown as { parceiro: { findMany: ReturnType<typeof vi.fn> } }).parceiro.findMany.mockResolvedValue([{ id: JOAO }]);
    await expect(registrarArremateTx(tx, { ...base(), propriedadeId: 1 }, 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "cotas" });
    expect(deps.confirmarRascunhoOperacao).not.toHaveBeenCalled();
  });
});

describe("reenvio de arremate", () => {
  const chave = "00000000-0000-4000-8000-0000000000d1";
  const propostaId = "00000000-0000-4000-8000-0000000000d2";
  const animal = { destino: "FORA", custodianteId: JOAO, nome: "Aurora", sexo: "F", registro: "ims2290" } as const;
  const entrada = base({
    chave, propostaId, animal, leilao: { ...base().leilao, vendedorId: SERRA, numeroNota: "NF-10" },
    cotas: [{ propria: true, percentual: "50,00" }, { parceiroId: JOAO, percentual: "50.0" }],
  });
  function compraAnterior() {
    const contexto = txFalso({ id: "gen-1", codigo: "IMS 2290" });
    contexto.buscarArremate.mockResolvedValue({
      id: "arr-1", leilao: entrada.leilao.nome, lote: "12", vendedorId: SERRA, numeroNota: "NF-10", proposta: { id: propostaId },
      lanceParcela: new Prisma.Decimal("32000"), parcelas: 30, comissaoPct: new Prisma.Decimal("5"),
      condominios: [{ id: "cond-1", genitorExternoId: "gen-1", custodianteId: JOAO, composicoes: [{ cotas: [
        { propria: true, parceiroId: null, percentual: new Prisma.Decimal("50") },
        { propria: false, parceiroId: JOAO, percentual: new Prisma.Decimal("50") },
      ] }] }],
    });
    return contexto;
  }

  it("aceita o recibo financeiro anterior e compara as cotas originais, sem repetir a compra ou os anexos", async () => {
    const { tx, buscarArremate, criados } = compraAnterior();
    const operacaoAnterior = {
      tipo: "COMPRA_ANIMAIS", data: new Date("2026-11-28"), descricao: "Leilão Elite Genética Vale do Cedro · lote 12",
      parceiroId: LEILOEIRA, centroCustoId: CENTRO, propriedadeId: 1, usuarioId: 7, chave,
      itens: [
        { descricao: "Cota de Aurora (nossa parte de 50%)", valorUnitario: 480000, valorTotal: 480000 },
        { descricao: "Comissão do leiloeiro (5%) (nossa parte de 50%)", valorUnitario: 24000, valorTotal: 24000 },
      ].map((item) => ({ ...item, quantidade: 1, unidade: "cab", estocavel: false, categoriaId: null })),
      financeiro: { condicao: "A_PRAZO", parcelas: planejarArremate(entrada).parcelas.map((p) => ({ valor: p.centavos / 100, dataVencimento: new Date(p.dataVencimento) })) },
    };
    Object.assign(tx, {
      $executeRaw: vi.fn(),
      auditoriaFinanceira: { findFirst: vi.fn(async () => ({
        entidadeId: "op-1", usuarioId: 7, estadoPosterior: { chave, propriedadeId: 1, hash: hashConfirmacao(operacaoAnterior) },
      })) },
      operacao: { findUniqueOrThrow: vi.fn(async () => ({ id: "op-1" })) },
    });
    deps.confirmarRascunhoOperacao.mockImplementationOnce(conferirReenvioOperacaoTx);
    const resultado = await registrarArremateTx(tx, { ...entrada, propriedadeId: 1 }, 7);
    expect(resultado).toEqual({ arremateId: "arr-1", operacaoId: "op-1", condominioId: "cond-1" });
    expect(buscarArremate.mock.calls[0][0].select.condominios.select.composicoes.where).toEqual({ origem: "COMPRA_LEILAO", operacaoId: "op-1" });
    expect(Object.values(criados).flat()).toHaveLength(0);
    expect(deps.vincularPropostaTx).not.toHaveBeenCalled();
    expect(deps.criarGenitorTx).not.toHaveBeenCalled();
  });

  it("aceita reenvio sem condomínio e sem nota, mas não deixa anexar uma nova proposta", async () => {
    const { tx, criados, buscarArremate } = txFalso();
    const compra = { ...base({ chave, cotas: null }), propriedadeId: 1 };
    const primeira = await registrarArremateTx(tx, compra, 7);
    buscarArremate.mockResolvedValue({
      id: primeira.arremateId, leilao: compra.leilao.nome, lote: "12", vendedorId: null, numeroNota: null, proposta: null,
      lanceParcela: new Prisma.Decimal("32000"), parcelas: 30, comissaoPct: new Prisma.Decimal("5"), condominios: [],
    });
    const repetido = { ...compra, leilao: { ...compra.leilao, numeroNota: "", vendedorId: null } };
    await expect(registrarArremateTx(tx, repetido, 7)).resolves.toEqual(primeira);
    await expect(registrarArremateTx(tx, { ...repetido, propostaId }, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(criados.arremate).toHaveLength(1);
    expect(criados.condominio).toHaveLength(0);
    expect(deps.vincularPropostaTx).not.toHaveBeenCalled();
  });

  const alteracoes: [string, Partial<RegistrarArremateInput>][] = [
    ["vendedor", { leilao: { ...entrada.leilao, vendedorId: JOAO } }],
    ["nota", { leilao: { ...entrada.leilao, numeroNota: "NF-11" } }],
    ["proposta", { propostaId: chave }],
    ["retirada da proposta", { propostaId: undefined }],
    ["custodiante", { animal: { ...animal, custodianteId: SERRA } }],
    ["sócio com a mesma cota", { cotas: [{ propria: true, percentual: "50" }, { parceiroId: SERRA, percentual: "50" }] }],
    ["fração além das quatro casas exibidas", { cotas: [{ propria: true, percentual: "50,0000000001" }, { parceiroId: JOAO, percentual: "49.9999999999" }] }],
  ];
  it.each(alteracoes)("recusa a troca de %s com a mesma chave antes de gravar qualquer vínculo", async (_, mudanca) => {
    const { tx, criados } = compraAnterior();
    await expect(registrarArremateTx(tx, { ...entrada, ...mudanca, propriedadeId: 1 }, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(Object.values(criados).flat()).toHaveLength(0);
    expect(deps.vincularPropostaTx).not.toHaveBeenCalled();
    expect(deps.criarGenitorTx).not.toHaveBeenCalled();
  });

  it("não cria outro genitor quando o reenvio troca o sexo do animal de fora", async () => {
    const { tx, criados } = compraAnterior();
    vi.mocked(tx.genitorExterno.findFirst).mockResolvedValueOnce(null);
    await expect(registrarArremateTx(tx, { ...entrada, animal: { ...animal, sexo: "M" }, propriedadeId: 1 }, 7))
      .rejects.toMatchObject({ code: "CONFLITO" });
    expect(deps.criarGenitorTx).not.toHaveBeenCalled();
    expect(Object.values(criados).flat()).toHaveLength(0);
  });
});

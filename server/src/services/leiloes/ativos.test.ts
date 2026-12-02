import { beforeEach, describe, expect, it, vi } from "vitest";

type Linha = Record<string, unknown>;
const m = vi.hoisted(() => {
  const estado = { criados: [] as Linha[], ativo: null as Linha | null, condominios: [] as Linha[], composicoes: [] as Linha[], cotas: [] as Linha[], gestacoes: [] as Linha[], ativosAtualizados: [] as Linha[], nomesUsados: [] as string[] };
  let seq = 0;
  const id = (p: string) => `${p}-${++seq}`;
  const tx = {
    ativoGenetico: {
      findFirst: vi.fn(async ({ where }: { where: Linha }) => (estado.ativo && estado.ativo.id === where.id && estado.ativo.propriedadeId === where.propriedadeId ? estado.ativo : null)),
      update: vi.fn(async ({ data }: { data: Linha }) => { estado.ativosAtualizados.push(data); Object.assign(estado.ativo!, data); return estado.ativo; }),
      findMany: vi.fn(async () => (estado.ativo ? [estado.ativo] : [])),
      create: vi.fn(async ({ data }: { data: Linha }) => { const a = { id: id("ativo"), ...data }; estado.criados.push(a); return a; }),
    },
    condominioAnimal: {
      create: vi.fn(async ({ data }: { data: Linha }) => { const c = { id: id("cond"), ...data }; estado.condominios.push(c); return c; }),
      update: vi.fn(async ({ where, data }: { where: Linha; data: Linha }) => ({ ...where, ...data })),
    },
    composicaoCondominio: {
      create: vi.fn(async ({ data }: { data: Linha }) => { const c = { id: id("comp"), ...data }; estado.composicoes.push(c); return c; }),
      update: vi.fn(async ({ where, data }: { where: Linha; data: Linha }) => ({ ...where, ...data })),
    },
    cotaCondominio: { createMany: vi.fn(async ({ data }: { data: Linha[] }) => { estado.cotas.push(...data); return { count: data.length }; }) },
    gestacaoAnimal: { update: vi.fn(async ({ where, data }: { where: Linha; data: Linha }) => { estado.gestacoes.push({ ...where, ...data }); return {}; }) },
    auditoriaPecuaria: { create: vi.fn(async () => ({})) },
    materialGenetico: { create: vi.fn(async ({ data }: { data: Linha }) => ({ id: "mat-1", ...data })) },
    produto: { findUnique: vi.fn(async ({ where }: { where: { nome: string } }) => (estado.nomesUsados?.includes(where.nome) ? { id: "x" } : null)) },
    categoria: { findFirst: vi.fn(async ({ where }: { where: Linha }) => (where.id === "cat-gen" ? { id: "cat-gen", ativo: true } : null)) },
  };
  return { estado, tx, ajuste: vi.fn(async () => ({ id: "mov-1", operacaoId: "op-aj" })), criarProduto: vi.fn(async () => ({ id: "prod-1", nome: "Embrião" })), cadastrarTx: vi.fn(), criarGenitorTx: vi.fn(), reset: () => { estado.ativo = null; estado.condominios = []; estado.composicoes = []; estado.cotas = []; estado.gestacoes = []; estado.ativosAtualizados = []; estado.criados = []; seq = 0; } };
});
vi.mock("../../db.js", () => ({ prisma: m.tx }));
vi.mock("../pecuaria/transacao.js", () => ({ transacaoPecuaria: (fn: (tx: unknown) => unknown) => fn(m.tx) }));
vi.mock("../pecuaria/rebanho/animais.js", () => ({ cadastrarTx: m.cadastrarTx }));
vi.mock("../pecuaria/rebanho/genitores.js", () => ({ criarGenitorTx: m.criarGenitorTx }));
vi.mock("../estoque/estoque.js", () => ({ registrarAjusteEstoqueTx: m.ajuste, listarSaldos: vi.fn(async () => [{ produtoId: "prod-1", saldo: 7 }]) }));
vi.mock("../estoque/produtos.js", () => ({ criarProdutoTx: m.criarProduto }));
vi.mock("./genitor-ref.js", () => ({ resolverGenitorTx: vi.fn(async () => ({ animalId: null, genitorExternoId: "gen-touro-novo", nome: "Landau" })) }));

import { contagemAtivos, listarAtivos, receberLoteNoSitio, registrarNascimentoPrenhez, registrarPerdaAtivo, registrarResultadoAspiracao, transferirEmbrioes } from "./ativos.js";

const JOAO = "00000000-0000-4000-8000-0000000000b1";
const prenhez = (extra: Linha = {}): Linha => ({
  id: "at-1", propriedadeId: 3, tipo: "PRENHEZ", situacao: "PENDENTE", descricao: "Prenhez Imperatriz × Landau",
  doadoraId: null, doadoraExternaId: "gen-mae", touroId: null, touroExternoId: "gen-pai", receptoraId: null, gestacaoId: null,
  custodianteId: JOAO, custodiante: { nome: "João Batista" }, dataPrevista: new Date("2026-11-14T00:00:00Z"), sexoPrevisto: "F",
  doadora: null, doadoraExterna: { nome: "Imperatriz" }, touro: null, touroExterno: { nome: "Landau" }, receptora: null,
  arremate: { leilao: "Três Rios", lote: "31", data: new Date("2026-03-26T00:00:00Z"), operacao: { numero: 132, valorTotal: { toFixed: () => "75600.00" } } },
  materialId: null, material: null,
  origemAtivo: null, criaAnimal: null, criaGenitorExterno: null, encerradoEm: null, motivoEncerramento: null, _count: { gerados: 0 }, quantidade: 1, disponivel: 1, estadoEmbrioes: null, local: null,
  condominios: [{ id: "cond-ativo", encerradoEm: null, composicoes: [{ id: "comp-ativo", vigenteDesde: new Date("2026-03-26T00:00:00Z"), vigenteAte: null, cotas: [
    { propria: true, parceiroId: null, percentual: { toString: () => "50" }, parceiro: null },
    { propria: false, parceiroId: JOAO, percentual: { toString: () => "50" }, parceiro: { nome: "João Batista" } },
  ] }] }],
  ...extra,
});

beforeEach(() => { m.reset(); vi.clearAllMocks(); m.cadastrarTx.mockResolvedValue({ animal: { id: "cria-1", brinco: "BV 0412" }, avisos: [] }); m.criarGenitorTx.mockResolvedValue({ id: "gen-cria" }); });

describe("registrarNascimentoPrenhez", () => {
  it("cria que fica fora herda 50/50: condomínio com origem HERANCA apontando a composição da prenhez", async () => {
    m.estado.ativo = prenhez();
    const r = await registrarNascimentoPrenhez("at-1", { data: "2026-11-28", sexo: "F", nome: "Imperatriz BV", destino: { onde: "FORA", custodianteId: JOAO }, dono: { modo: "HERDAR" } }, 3, 7);
    expect(r).toMatchObject({ criaGenitorExternoId: "gen-cria", condominioId: "cond-1" });
    expect(m.criarGenitorTx).toHaveBeenCalledWith(m.tx, expect.objectContaining({ sexo: "F", nome: "Imperatriz BV" }), 7);
    expect(m.estado.condominios[0]).toMatchObject({ genitorExternoId: "gen-cria", custodianteId: JOAO, animalId: null });
    expect(m.estado.composicoes[0]).toMatchObject({ origem: "HERANCA", herdadaDeId: "comp-ativo" });
    expect(m.estado.cotas.map((c) => [c.propria, c.parceiroId, Number(c.percentual)])).toEqual([[true, null, 50], [false, JOAO, 50]]);
    expect(m.estado.ativo).toMatchObject({ situacao: "CONCLUIDO", criaGenitorExternoId: "gen-cria" });
    expect(m.tx.condominioAnimal.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "cond-ativo" } }));
  });

  it("cria que vem para o sítio, só nossa: entra no rebanho com os pais genéticos e sem condomínio", async () => {
    m.estado.ativo = prenhez();
    const r = await registrarNascimentoPrenhez("at-1", { data: "2026-11-28", sexo: "M", destino: { onde: "SITIO", brinco: "BV 0412" }, dono: { modo: "NOS" } }, 3, 7);
    expect(r).toMatchObject({ criaAnimalId: "cria-1", condominioId: null });
    expect(m.cadastrarTx).toHaveBeenCalledWith(m.tx, expect.objectContaining({ brinco: "BV 0412", sexo: "M", origem: "COMPRADO", dataNascimento: "2026-11-28", maeExternaId: "gen-mae", paiExternoId: "gen-pai", propriedadeId: 3 }), 7);
    expect(m.estado.condominios).toHaveLength(0);
    expect(m.estado.ativo).toMatchObject({ situacao: "CONCLUIDO", criaAnimalId: "cria-1" });
  });

  it("prenhez com receptora conosco: o nascimento é o parto da receptora", async () => {
    m.estado.ativo = prenhez({ receptoraId: "rec-1", receptora: { brinco: "R-204" } });
    await expect(registrarNascimentoPrenhez("at-1", { data: "2026-11-28", sexo: "F", destino: { onde: "SITIO", brinco: "X" }, dono: { modo: "HERDAR" } }, 3, 7))
      .rejects.toMatchObject({ code: "CONFLITO", message: "Registre o parto na receptora R-204, em Pecuária" });
  });

  it("prenhez de outro sítio não é encontrada", async () => {
    m.estado.ativo = prenhez({ propriedadeId: 4 });
    await expect(registrarNascimentoPrenhez("at-1", { data: "2026-11-28", sexo: "F", destino: { onde: "FORA", custodianteId: JOAO }, dono: { modo: "HERDAR" } }, 3, 7))
      .rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
  });

  it("prenhez já concluída não aceita outro nascimento", async () => {
    m.estado.ativo = prenhez({ situacao: "CONCLUIDO" });
    await expect(registrarNascimentoPrenhez("at-1", { data: "2026-11-28", sexo: "F", destino: { onde: "FORA", custodianteId: JOAO }, dono: { modo: "HERDAR" } }, 3, 7))
      .rejects.toMatchObject({ code: "CONFLITO" });
  });
});

describe("registrarPerdaAtivo", () => {
  it("marca a perda, encerra o condomínio e a gestação da receptora", async () => {
    m.estado.ativo = prenhez({ gestacaoId: "gest-1", receptoraId: "rec-1" });
    await registrarPerdaAtivo("at-1", { data: "2026-11-28", motivo: "Aborto", observacao: "Vendedor avisou" }, 3, 7);
    expect(m.estado.ativo).toMatchObject({ situacao: "PERDIDO", motivoEncerramento: "Aborto · Vendedor avisou" });
    expect(m.estado.gestacoes[0]).toMatchObject({ id: "gest-1", tipoEncerramento: "PERDA", motivoEncerramento: "Aborto" });
    expect(m.tx.condominioAnimal.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "cond-ativo" } }));
  });

  it("exige o motivo", async () => {
    m.estado.ativo = prenhez();
    await expect(registrarPerdaAtivo("at-1", { data: "2026-11-28", motivo: " " }, 3, 7)).rejects.toMatchObject({ code: "VALIDACAO" });
  });
});

describe("listarAtivos", () => {
  it("mostra local, previsão com atraso, nossa parte e esconde valores sem verValores", async () => {
    m.estado.ativo = prenhez();
    const [a] = await listarAtivos(3, { tipo: "PRENHEZ", situacao: "pendentes" }, false, "2026-12-01");
    expect(a).toMatchObject({
      id: "at-1", descricao: "Prenhez Imperatriz × Landau", local: { tipo: "FORA", nome: "João Batista" },
      previsao: "2026-11-14", prazo: { atrasada: true, diasAtraso: 17 }, nossaParte: "50", condominioId: "cond-ativo",
      origem: { leilao: "Três Rios", lote: "31", data: "2026-03-26" },
    });
    expect(a.socios).toEqual([{ nome: "Nós", parceiroId: null, percentual: "50", propria: true }, { nome: "João Batista", parceiroId: JOAO, percentual: "50", propria: false }]);
    expect("investido" in a).toBe(false);
    const [comValores] = await listarAtivos(3, { tipo: "PRENHEZ", situacao: "pendentes" }, true, "2026-12-01");
    expect((comValores as { investido?: string }).investido).toBe("75600.00");
  });
});

const aspiracao = (extra: Linha = {}) => prenhez({ tipo: "ASPIRACAO", descricao: "Aspiração Tiffany × livre acasalamento", doadoraExterna: { nome: "Tiffany" }, touroExternoId: null, touroExterno: null, custodianteId: null, dataPrevista: new Date("2026-12-18T00:00:00Z"), local: "In Vitro Brasil", ...extra });

describe("registrarResultadoAspiracao", () => {
  it("frescos viram prenhezes com terceiros e vitrificados viram um lote; tudo herda a composição da aspiração", async () => {
    m.estado.ativo = aspiracao();
    const r = await registrarResultadoAspiracao("at-1", { data: "2026-12-18", touro: { novo: { nome: "Landau" } }, viaveis: 8, frescos: { quantidade: 3, custodianteId: JOAO }, vitrificados: { quantidade: 5, local: "In Vitro Brasil" } }, 3, 7);
    expect(r.prenhezes).toHaveLength(3);
    const prenhezes = m.estado.criados.filter((a) => a.tipo === "PRENHEZ");
    expect(prenhezes[0]).toMatchObject({ origemAtivoId: "at-1", doadoraExternaId: "gen-mae", touroExternoId: "gen-touro-novo", custodianteId: JOAO, dataPrevista: new Date("2027-09-27T00:00:00Z"), descricao: "Prenhez Tiffany × Landau" });
    expect(m.estado.criados.find((a) => a.tipo === "EMBRIOES")).toMatchObject({ quantidade: 5, disponivel: 5, estadoEmbrioes: "VITRIFICADO", local: "In Vitro Brasil", origemAtivoId: "at-1" });
    expect(m.estado.condominios).toHaveLength(4);
    expect(m.estado.condominios.every((c) => c.ativoGeneticoId)).toBe(true);
    expect(m.estado.composicoes.every((c) => c.origem === "HERANCA" && c.herdadaDeId === "comp-ativo")).toBe(true);
    expect(m.estado.ativo).toMatchObject({ situacao: "CONCLUIDO", touroExternoId: "gen-touro-novo", descricao: "Aspiração Tiffany × Landau" });
  });

  it("livre acasalamento exige o touro quando há embriões", async () => {
    m.estado.ativo = aspiracao();
    await expect(registrarResultadoAspiracao("at-1", { data: "2026-12-18", viaveis: 2, vitrificados: { quantidade: 2 } }, 3, 7)).rejects.toMatchObject({ code: "VALIDACAO", message: "Informe o touro usado na aspiração" });
  });

  it("não aceita mais embriões que os viáveis", async () => {
    m.estado.ativo = aspiracao({ touroExternoId: "gen-pai" });
    await expect(registrarResultadoAspiracao("at-1", { data: "2026-12-18", viaveis: 3, frescos: { quantidade: 2, custodianteId: JOAO }, vitrificados: { quantidade: 2 } }, 3, 7))
      .rejects.toMatchObject({ code: "VALIDACAO", message: "Transferidos e vitrificados passam dos 3 viáveis" });
  });

  it("sem embriões viáveis: conclui sem gerar nada", async () => {
    m.estado.ativo = aspiracao();
    await registrarResultadoAspiracao("at-1", { data: "2026-12-18", viaveis: 0 }, 3, 7);
    expect(m.estado.criados).toHaveLength(0);
    expect(m.estado.ativo).toMatchObject({ situacao: "CONCLUIDO", motivoEncerramento: "Sem embriões viáveis" });
  });
});

describe("transferirEmbrioes", () => {
  const lote = (extra: Linha = {}) => prenhez({ tipo: "EMBRIOES", descricao: "Embriões Greta × Landau", quantidade: 20, disponivel: 9, estadoEmbrioes: "VITRIFICADO", custodianteId: null, dataPrevista: null, ...extra });

  it("gera as prenhezes com terceiros e baixa o disponível", async () => {
    m.estado.ativo = lote();
    const r = await transferirEmbrioes("at-1", { data: "2026-12-01", quantidade: 4, custodianteId: JOAO }, 3, 7);
    expect(r.prenhezes).toHaveLength(4);
    expect(m.estado.ativo).toMatchObject({ disponivel: 5, situacao: "PENDENTE" });
    expect(m.estado.criados[0]).toMatchObject({ tipo: "PRENHEZ", origemAtivoId: "at-1", custodianteId: JOAO, dataPrevista: new Date("2027-09-10T00:00:00Z") });
  });

  it("transferir o restante conclui o lote", async () => {
    m.estado.ativo = lote({ disponivel: 2 });
    await transferirEmbrioes("at-1", { data: "2026-12-01", quantidade: 2, custodianteId: JOAO }, 3, 7);
    expect(m.estado.ativo).toMatchObject({ disponivel: 0, situacao: "CONCLUIDO" });
  });

  it("não transfere mais que o disponível", async () => {
    m.estado.ativo = lote({ disponivel: 2 });
    await expect(transferirEmbrioes("at-1", { data: "2026-12-01", quantidade: 3, custodianteId: JOAO }, 3, 7)).rejects.toMatchObject({ code: "VALIDACAO", message: "O lote tem só 2 embriões disponíveis" });
  });
});

describe("receberLoteNoSitio", () => {
  const lote = (extra: Linha = {}) => prenhez({ tipo: "EMBRIOES", descricao: "Embriões Imperatriz × Landau", quantidade: 20, disponivel: 9, estadoEmbrioes: "VITRIFICADO", custodianteId: null, dataPrevista: null, ...extra });

  it("cria o material e o produto e dá entrada do disponível sem valor, apontando a compra", async () => {
    m.estado.ativo = lote();
    await receberLoteNoSitio("at-1", { data: "2026-12-01", categoriaId: "cat-gen" }, 3, 7);
    expect(m.criarProduto).toHaveBeenCalledWith(m.tx, expect.objectContaining({ nome: "Embrião Imperatriz × Landau (Três Rios, lote 31)", unidade: "UN", usoGenetico: true, categoriaId: "cat-gen" }), 7);
    expect(m.tx.materialGenetico.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tipo: "EMBRIAO", doadoraExternaId: "gen-mae", touroExternoId: "gen-pai", produtoId: "prod-1" }) }));
    expect(m.ajuste).toHaveBeenCalledWith(m.tx, expect.objectContaining({
      produtoId: "prod-1", tipo: "AJUSTE", quantidade: 9, custoUnitario: 0, data: "2026-12-01",
      referenciaValor: "Arremate Três Rios · lote 31", evidenciaValor: "Valor da nossa parte já lançado na compra OP-0132; entrada sem valor para não contar o custo duas vezes.",
    }), 3, 7);
    expect(m.estado.ativo).toMatchObject({ materialId: "mat-1", local: "Estoque do sítio" });
  });

  it("segundo lote do mesmo cruzamento e leilão ganha um número no nome do produto", async () => {
    m.estado.ativo = lote();
    m.estado.nomesUsados = ["Embrião Imperatriz × Landau (Três Rios, lote 31)"];
    await receberLoteNoSitio("at-1", { data: "2026-12-01", categoriaId: "cat-gen" }, 3, 7);
    expect(m.criarProduto).toHaveBeenLastCalledWith(m.tx, expect.objectContaining({ nome: "Embrião Imperatriz × Landau (Três Rios, lote 31) 2" }), 7);
    m.estado.nomesUsados = [];
  });

  it("lote já recebido não é recebido de novo nem transferido para terceiros", async () => {
    m.estado.ativo = lote({ materialId: "mat-1" });
    await expect(receberLoteNoSitio("at-1", { data: "2026-12-01", categoriaId: "cat-gen" }, 3, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(transferirEmbrioes("at-1", { data: "2026-12-01", quantidade: 1, custodianteId: JOAO }, 3, 7)).rejects.toMatchObject({ code: "CONFLITO", message: "Este lote está no estoque do sítio: registre a TE em Pecuária" });
  });

  it("a chegada não pode ser antes do arremate", async () => {
    m.estado.ativo = lote();
    await expect(receberLoteNoSitio("at-1", { data: "2026-03-01", categoriaId: "cat-gen" }, 3, 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "data", message: "A chegada não pode ser antes do arremate (26/03/2026)" });
  });

  it("categoria inexistente é recusada", async () => {
    m.estado.ativo = lote();
    await expect(receberLoteNoSitio("at-1", { data: "2026-12-01", categoriaId: "outra" }, 3, 7)).rejects.toMatchObject({ code: "VALIDACAO" });
  });

  it("na contagem da aba, o lote recebido conta pelo saldo do estoque", async () => {
    m.estado.ativo = lote({ materialId: "mat-1", material: { id: "mat-1", produtoId: "prod-1", produto: { nome: "Embrião" } } });
    expect((await contagemAtivos(3, "2026-12-01")).EMBRIOES).toEqual({ total: 7, lotes: 1 });
  });

  it("lote recebido e esgotado não conta como lote na aba", async () => {
    m.estado.ativo = lote({ materialId: "mat-1", material: { id: "mat-1", produtoId: "prod-vazio", produto: { nome: "Embrião" } } });
    expect((await contagemAtivos(3, "2026-12-01")).EMBRIOES).toEqual({ total: 0, lotes: 0 });
  });

  it("na listagem, o disponível do lote recebido é o saldo do estoque", async () => {
    m.estado.ativo = lote({ materialId: "mat-1", material: { id: "mat-1", produtoId: "prod-1", produto: { nome: "Embrião Imperatriz × Landau" } } });
    const [a] = await listarAtivos(3, { tipo: "EMBRIOES", situacao: "pendentes" }, false, "2026-12-01");
    expect(a).toMatchObject({ disponivel: 7, material: { id: "mat-1", nome: "Embrião Imperatriz × Landau" } });
  });
});

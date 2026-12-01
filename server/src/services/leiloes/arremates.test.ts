import { beforeEach, describe, expect, it, vi } from "vitest";

const deps = vi.hoisted(() => ({
  confirmarRascunhoOperacao: vi.fn(),
  criarGenitorTx: vi.fn(),
  vincularPropostaTx: vi.fn(),
}));
vi.mock("./caixa.js", () => ({ vincularPropostaTx: deps.vincularPropostaTx }));
vi.mock("../financeiro/operacoes.js", () => ({ confirmarRascunhoOperacao: deps.confirmarRascunhoOperacao }));
vi.mock("../pecuaria/rebanho/genitores.js", () => ({ criarGenitorTx: deps.criarGenitorTx }));

import { planejarArremate, registrarArremateTx } from "./arremates.js";
import { dividirIgualmente } from "./rateio.calc.js";
import { registrarArremateSchema, type RegistrarArremateInput } from "./schemas.js";

const LEILOEIRA = "00000000-0000-4000-8000-0000000000a1";
const JOAO = "00000000-0000-4000-8000-0000000000b1";
const SERRA = "00000000-0000-4000-8000-0000000000b2";
const CENTRO = "00000000-0000-4000-8000-0000000000c1";
const DOADORA_REBANHO = "00000000-0000-4000-8000-0000000000e1";
const TOURO_EXTERNO = "00000000-0000-4000-8000-0000000000e2";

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
function txFalso() {
  const criados: Record<string, unknown[]> = { arremate: [], condominio: [], composicao: [], cotas: [], auditoria: [], itensAtualizados: [], gestacao: [], ativo: [] };
  const tx = {
    parceiro: { findMany: vi.fn(async () => [{ id: JOAO }, { id: SERRA }]) },
    arremateLeilao: { create: vi.fn(async (a: { data: unknown }) => { criados.arremate.push(a.data); return { id: "arr-1" }; }) },
    condominioAnimal: { create: vi.fn(async (a: { data: unknown }) => { criados.condominio.push(a.data); return { id: "cond-1" }; }) },
    composicaoCondominio: { create: vi.fn(async (a: { data: unknown }) => { criados.composicao.push(a.data); return { id: "comp-1" }; }) },
    cotaCondominio: { createMany: vi.fn(async (a: { data: unknown[] }) => { criados.cotas.push(...a.data); return { count: a.data.length }; }) },
    itemOperacao: { updateMany: vi.fn(async (a: unknown) => { criados.itensAtualizados.push(a); return { count: 1 }; }) },
    auditoriaPecuaria: { create: vi.fn(async (a: { data: unknown }) => { criados.auditoria.push(a.data); return {}; }) },
    animal: { findFirst: vi.fn(async (a: { where: { id: string } }) => (a.where.id === DOADORA_REBANHO ? { id: DOADORA_REBANHO, nome: "Aurora FIV do Cedro", brinco: "BV1", sexo: "F" } : null)) },
    genitorExterno: { findFirst: vi.fn(async (a: { where: { id?: string } }) => (a.where.id === TOURO_EXTERNO ? { id: TOURO_EXTERNO, nome: "Landau da Di Gênio", sexo: "M" } : null)) },
    gestacaoAnimal: { create: vi.fn(async (a: { data: unknown }) => { criados.gestacao.push(a.data); return { id: "gest-1" }; }) },
    localizacaoAnimal: { findFirst: vi.fn(async () => ({ propriedadeId: 1 })) },
    ativoGenetico: { create: vi.fn(async (a: { data: unknown }) => { criados.ativo.push(a.data); return { id: "ativo-1" }; }) },
  };
  return { tx: tx as never, criados };
}

beforeEach(() => {
  vi.clearAllMocks();
  deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-1", numero: 187, itens: [{ ordem: 1, animalId: "animal-1" }, { ordem: 2, animalId: null }] });
  deps.criarGenitorTx.mockResolvedValue({ id: "gen-1" });
});

describe("registrarArremateTx", () => {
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

// ---------- prenhez arrematada ----------
const prenhez = (receptora: unknown, extra: Partial<RegistrarArremateInput> = {}) => registrarArremateSchema.parse({
  leilao: { nome: "Leilão Raízes", data: "2026-10-30", lote: "21", leiloeiraId: LEILOEIRA },
  ativo: { tipo: "PRENHEZ", doadora: { animalId: DOADORA_REBANHO }, touro: { genitorExternoId: TOURO_EXTERNO }, previsaoParto: "2027-08-06", sexoPrevisto: "F", receptora },
  lance: { valorParcela: 10000, parcelas: 30, comissaoPct: 0 },
  pagamento: { primeiroVencimento: "2026-11-30" },
  cotas: [{ propria: true, percentual: "50" }, { parceiroId: JOAO, percentual: "50" }],
  centroCustoId: CENTRO,
  ...extra,
});

describe("arremate de prenhez", () => {
  it("receptora com o vendedor: compra só com a nossa parte, ativo pendente e condomínio do ativo", async () => {
    const { tx, criados } = txFalso();
    deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-9", numero: 9, itens: [{ ordem: 1, animalId: null }] });
    const r = await registrarArremateTx(tx, { ...prenhez({ onde: "FORA", custodianteId: JOAO }), propriedadeId: 1 }, 7);
    expect(r).toMatchObject({ arremateId: "arr-1", ativoId: "ativo-1", condominioId: "cond-1" });
    const op = deps.confirmarRascunhoOperacao.mock.calls[0][1];
    expect(op.itens[0]).toMatchObject({ descricao: "Prenhez Aurora FIV do Cedro × Landau da Di Gênio (nossa parte de 50%)", valorTotal: 150000 });
    expect(op.itens[0].animal).toBeUndefined();
    expect(criados.arremate[0]).toMatchObject({ objeto: "PRENHEZ" });
    expect(criados.ativo[0]).toMatchObject({ tipo: "PRENHEZ", doadoraId: DOADORA_REBANHO, touroExternoId: TOURO_EXTERNO, custodianteId: JOAO, receptoraId: null, gestacaoId: null, arremateId: "arr-1", descricao: "Prenhez Aurora FIV do Cedro × Landau da Di Gênio" });
    expect(criados.condominio[0]).toMatchObject({ ativoGeneticoId: "ativo-1", animalId: null, genitorExternoId: null });
    expect(criados.itensAtualizados).toContainEqual(expect.objectContaining({ data: { ativoGeneticoId: "ativo-1" } }));
    expect(criados.gestacao).toHaveLength(0);
  });

  it("receptora vem para o sítio: entra no rebanho como receptora, prenhe, ligada ao ativo", async () => {
    const { tx, criados } = txFalso();
    deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-9", numero: 9, itens: [{ ordem: 1, animalId: "rec-1" }] });
    await registrarArremateTx(tx, { ...prenhez({ onde: "SITIO", dados: { brinco: "R-231", sexo: "F", dataNascimento: "2021-01-10", aptidao: "REPRODUCAO" } }), propriedadeId: 1 }, 7);
    const op = deps.confirmarRascunhoOperacao.mock.calls[0][1];
    expect(op.itens[0].animal).toMatchObject({ brinco: "R-231", papelReprodutivo: "RECEPTORA" });
    expect(op.itens[0].descricao).toBe("Prenhez Aurora FIV do Cedro × Landau da Di Gênio na receptora R-231 (nossa parte de 50%)");
    expect(criados.gestacao[0]).toMatchObject({ animalId: "rec-1", propriedadeId: 1, previsaoParto: new Date("2027-08-06T00:00:00Z"), sexoFetal: "F", origem: "COMPRA_PRENHEZ" });
    expect(criados.ativo[0]).toMatchObject({ receptoraId: "rec-1", gestacaoId: "gest-1", custodianteId: null });
  });

  it("doadora nova vira genitor de fora", async () => {
    const { tx, criados } = txFalso();
    deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-9", numero: 9, itens: [{ ordem: 1, animalId: null }] });
    deps.criarGenitorTx.mockResolvedValue({ id: "gen-nova", nome: "Piorra FIV Sausalito" });
    const input = prenhez({ onde: "FORA", custodianteId: JOAO }, { cotas: null });
    input.ativo = { ...input.ativo!, doadora: { novo: { nome: "Piorra FIV Sausalito", registro: "SAUS 410" } } };
    await registrarArremateTx(tx, { ...input, propriedadeId: 1 }, 7);
    expect(deps.criarGenitorTx).toHaveBeenCalledWith(tx, expect.objectContaining({ sexo: "F", nome: "Piorra FIV Sausalito", codigo: "SAUS 410" }), 7);
    expect(criados.ativo[0]).toMatchObject({ doadoraExternaId: "gen-nova", doadoraId: null });
    expect(criados.condominio).toHaveLength(0);
  });

  it("doadora do rebanho de outro sítio é recusada, sem revelar que existe", async () => {
    const { tx, criados } = txFalso();
    await expect(registrarArremateTx(tx, { ...prenhez({ onde: "FORA", custodianteId: JOAO }), propriedadeId: 2 }, 7))
      .rejects.toMatchObject({ code: "VALIDACAO", message: "Selecione a doadora no rebanho" });
    expect(deps.confirmarRascunhoOperacao).not.toHaveBeenCalled();
    expect(criados.ativo).toHaveLength(0);
  });

  it("animal e ativo no mesmo arremate é recusado", () => {
    const r = registrarArremateSchema.safeParse({ ...base(), ativo: prenhez({ onde: "FORA", custodianteId: JOAO }).ativo });
    expect(r.error?.issues.map((i) => i.message)).toContain("Informe o animal ou o ativo de genética arrematado, não os dois");
  });
});

describe("arremate de aspiração e embriões", () => {
  const comum = (ativo: unknown) => registrarArremateSchema.parse({
    leilao: { nome: "Pintado Brasil", data: "2026-10-10", lote: "44", leiloeiraId: LEILOEIRA },
    ativo, lance: { valorParcela: 1000, parcelas: 30, comissaoPct: 0 }, pagamento: { primeiroVencimento: "2026-11-10" },
    cotas: [{ propria: true, percentual: "25" }, { parceiroId: JOAO, percentual: "75" }], centroCustoId: CENTRO,
  });

  it("aspiração com livre acasalamento: ativo sem touro, data agendada e laboratório", async () => {
    const { tx, criados } = txFalso();
    deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-a", numero: 1, itens: [{ ordem: 1, animalId: null }] });
    await registrarArremateTx(tx, { ...comum({ tipo: "ASPIRACAO", doadora: { animalId: DOADORA_REBANHO }, touro: null, dataPrevista: "2026-12-18", local: "In Vitro Brasil" }), propriedadeId: 1 }, 7);
    const op = deps.confirmarRascunhoOperacao.mock.calls[0][1];
    expect(op.itens[0].descricao).toBe("Aspiração Aurora FIV do Cedro × livre acasalamento (nossa parte de 25%)");
    expect(criados.arremate[0]).toMatchObject({ objeto: "ASPIRACAO" });
    expect(criados.ativo[0]).toMatchObject({ tipo: "ASPIRACAO", touroId: null, touroExternoId: null, dataPrevista: new Date("2026-12-18T00:00:00Z"), local: "In Vitro Brasil", quantidade: 1, disponivel: 1 });
    expect(criados.condominio[0]).toMatchObject({ ativoGeneticoId: "ativo-1" });
  });

  it("lote de embriões: quantidade, disponível e estado", async () => {
    const { tx, criados } = txFalso();
    deps.confirmarRascunhoOperacao.mockResolvedValue({ id: "op-e", numero: 2, itens: [{ ordem: 1, animalId: null }] });
    await registrarArremateTx(tx, { ...comum({ tipo: "EMBRIOES", doadora: { animalId: DOADORA_REBANHO }, touro: { genitorExternoId: TOURO_EXTERNO }, quantidade: 20, estado: "VITRIFICADO", local: "Canto Porto" }), propriedadeId: 1 }, 7);
    expect(deps.confirmarRascunhoOperacao.mock.calls[0][1].itens[0].descricao).toBe("20 embriões Aurora FIV do Cedro × Landau da Di Gênio (nossa parte de 25%)");
    expect(criados.arremate[0]).toMatchObject({ objeto: "EMBRIOES" });
    expect(criados.ativo[0]).toMatchObject({ tipo: "EMBRIOES", quantidade: 20, disponivel: 20, estadoEmbrioes: "VITRIFICADO", local: "Canto Porto", descricao: "Embriões Aurora FIV do Cedro × Landau da Di Gênio" });
  });
});

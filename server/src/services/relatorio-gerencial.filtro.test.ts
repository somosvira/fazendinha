import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transacoes: vi.fn(), groupBy: vi.fn(), compromissos: vi.fn(), contas: vi.fn(), periodos: vi.fn(), propriedades: vi.fn(), centros: vi.fn(),
}));

vi.mock("../db.js", () => ({ prisma: {
  transacaoFinanceira: { findMany: mocks.transacoes },
  movimentoConta: { groupBy: mocks.groupBy },
  compromissoFinanceiro: { findMany: mocks.compromissos },
  contaFinanceira: { findMany: mocks.contas },
  periodoFinanceiro: { findMany: mocks.periodos },
  propriedade: { findMany: mocks.propriedades },
  centroCusto: { findMany: mocks.centros },
} }));

import { gerarRelatorioGerencial } from "./relatorio-gerencial.js";
import { SEM_VINCULO } from "../lib/ids.js";
import { uid } from "../lib/uid.fixture.js";

const d = (v: string) => new Prisma.Decimal(v);
const PECUARIA = uid(201), AGRONOMIA = uid(202), NUTRICAO = uid(303), BENFEITORIAS = uid(304), CONTA = uid(501);
const semFiltro = { tipos: [], status: [], centroCustoIds: [], categoriaIds: [] };

// Pagamento integral de uma compra mista (ração + mourões) e um pagamento avulso.
const compraMista = {
  id: uid(1), numero: 1, tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", descricao: "Compra mista", valorTotal: d("1300"), centroCustoId: PECUARIA,
  categoriaNome: null, parceiro: null, documentos: [], centroCusto: { nome: "Pecuária" }, compromissos: [],
  itens: [
    { id: uid(21), ordem: 1, valorTotal: d("800"), categoriaId: NUTRICAO, categoriaNome: "Nutrição" },
    { id: uid(22), ordem: 2, valorTotal: d("500"), categoriaId: BENFEITORIAS, categoriaNome: "Benfeitorias" },
  ],
  transacoes: [{ id: uid(10), seq: 10, tipo: "PAGAMENTO", valorTotal: d("1300"), reversaoDeId: null, status: "CONFIRMADA" }],
};
const sitioContas = { id: 7, nome: "Fazenda Rio Novo", modoFinanceiro: "CONTAS" };
const sitioGastos = { id: 8, nome: "Fazenda Cachoeira", modoFinanceiro: "GASTOS" };
const transacao = (seq: number, campos: object, valor: string) => ({
  id: uid(seq), seq, valorTotal: d(valor), status: "CONFIRMADA", tipo: "PAGAMENTO",
  data: new Date("2026-09-05T00:00:00Z"), descricao: null, reversaoDe: null, parceiro: null, documentos: [],
  operacao: null, propriedadeId: sitioContas.id, propriedade: sitioContas, semMovimentoConta: false,
  movimentos: [{ id: uid(seq), seq, contaId: CONTA, direcao: "SAIDA", valor: d(valor), conta: { nome: "Banco", propriedade: sitioContas } }],
  ...campos,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.transacoes.mockResolvedValue([
    transacao(100, { id: uid(10), seq: 10, operacao: compraMista }, "1300"),
    transacao(101, { id: uid(11), seq: 11, descricao: "Frete avulso" }, "200"),
  ]);
  mocks.groupBy.mockImplementation(async ({ where }) => where.transacao.data.lt ? [] : [
    { contaId: CONTA, direcao: "SAIDA", _sum: { valor: d("1500") } },
  ]);
  mocks.compromissos.mockResolvedValue([]);
  mocks.contas.mockResolvedValue([{ id: CONTA, nome: "Banco", instituicao: null, saldoAbertura: d("5000") }]);
  mocks.periodos.mockResolvedValue([]);
  mocks.propriedades.mockResolvedValue([sitioContas]);
  mocks.centros.mockResolvedValue([{ id: PECUARIA, nome: "Pecuária" }, { id: AGRONOMIA, nome: "Agronomia" }]);
});

const query = { inicio: "2026-09-01", fim: "2026-09-30", regime: "realizado" as const };

describe("relatório gerencial com filtro de composição", () => {
  it("sem filtro rateia a compra mista por categoria do item", async () => {
    const dto = await gerarRelatorioGerencial(query, 7, semFiltro);
    expect(dto.categorias?.itens).toEqual([
      { categoria: "Nutrição", total: 800, pct: 53.33 },
      { categoria: "Benfeitorias", total: 500, pct: 33.33 },
      { categoria: "Sem categoria", total: 200, pct: 13.33 },
    ]);
    expect(dto.resultado).toMatchObject({ despesa: 1500 });
  });

  it("filtro de categoria mantém só a fatia pedida, mas não altera o saldo das contas", async () => {
    const completo = await gerarRelatorioGerencial(query, 7);
    const dto = await gerarRelatorioGerencial(query, 7, { ...semFiltro, categoriaIds: [BENFEITORIAS] });
    expect(dto.categorias?.itens).toEqual([{ categoria: "Benfeitorias", total: 500, pct: 100 }]);
    expect(dto.resumo.saidas).toBe(500);
    expect(dto.saldoContas).toEqual(completo.saldoContas);
    expect(dto.rastreabilidade.totalLancamentos).toBe(1);
    expect(completo.rastreabilidade.totalLancamentos).toBe(2);
  });

  it("filtro de tipo exclui lançamento sem operação; 'sem centro' o inclui", async () => {
    const porTipo = await gerarRelatorioGerencial(query, 7, { ...semFiltro, tipos: ["COMPRA_ESTOQUE"] });
    expect(porTipo.categorias?.itens.map((c) => c.categoria)).toEqual(["Nutrição", "Benfeitorias"]);
    const semCentro = await gerarRelatorioGerencial(query, 7, { ...semFiltro, centroCustoIds: [SEM_VINCULO] });
    expect(semCentro.categorias?.itens).toEqual([{ categoria: "Sem categoria", total: 200, pct: 100 }]);
  });

  it("centro do item prevalece sobre o da operação; item sem centro herda o da operação", async () => {
    const mistaPorCentro = {
      ...compraMista,
      itens: [
        { id: uid(21), ordem: 1, valorTotal: d("800"), categoriaId: NUTRICAO, categoriaNome: "Nutrição", centroCustoId: AGRONOMIA, centroCustoNome: "Agronomia" },
        { id: uid(22), ordem: 2, valorTotal: d("500"), categoriaId: BENFEITORIAS, categoriaNome: "Benfeitorias", centroCustoId: null, centroCustoNome: null },
      ],
    };
    mocks.transacoes.mockResolvedValue([transacao(100, { id: uid(10), seq: 10, operacao: mistaPorCentro }, "1300")]);
    const tudo = await gerarRelatorioGerencial(query, 7, semFiltro);
    expect(tudo.categorias?.centros.map((c) => [c.centro, c.total])).toEqual([["Agronomia", 800], ["Pecuária", 500]]);
    const agronomia = await gerarRelatorioGerencial(query, 7, { ...semFiltro, centroCustoIds: [AGRONOMIA] });
    expect(agronomia.categorias?.itens).toEqual([{ categoria: "Nutrição", total: 800, pct: 100 }]);
    const pecuaria = await gerarRelatorioGerencial(query, 7, { ...semFiltro, centroCustoIds: [PECUARIA] });
    expect(pecuaria.categorias?.itens).toEqual([{ categoria: "Benfeitorias", total: 500, pct: 100 }]);
    expect((await gerarRelatorioGerencial(query, 7, { ...semFiltro, centroCustoIds: [SEM_VINCULO] })).categorias?.itens).toEqual([]);
  });

  it("centro renomeado depois do snapshot do item não duplica a linha em 'por centro'", async () => {
    // O item guarda o snapshot antigo "Pecuária" (PECUARIA); o cadastro vivo foi
    // renomeado para "Bovinocultura" — deve agrupar por id, com o nome vivo.
    mocks.centros.mockResolvedValue([{ id: PECUARIA, nome: "Bovinocultura" }, { id: AGRONOMIA, nome: "Agronomia" }]);
    const dto = await gerarRelatorioGerencial(query, 7, semFiltro);
    // Uma única linha para o centro renomeado (não duas: "Pecuária" e
    // "Bovinocultura"), com o nome vivo; o avulso some centro fica à parte.
    expect(dto.categorias?.centros).toEqual([
      { centro: "Bovinocultura", total: 1300, pct: 86.67 },
      { centro: "(Sem centro de custo)", total: 200, pct: 13.33 },
    ]);
  });

  it("situação da operação não recorta o caixa: avulso e pagamento de operação cancelada seguem no realizado", async () => {
    mocks.transacoes.mockResolvedValue([
      transacao(100, { id: uid(10), seq: 10, status: "REVERTIDA", operacao: { ...compraMista, status: "CANCELADA" } }, "1300"),
      transacao(101, { id: uid(11), seq: 11, descricao: "Frete avulso" }, "200"),
    ]);
    const dto = await gerarRelatorioGerencial(query, 7, { ...semFiltro, status: ["CONFIRMADA"] });
    expect(dto.resumo.saidas).toBe(1500);
    expect(dto.resumo.saidas).toBe(dto.saldoContas!.total.saidas);
  });

  it("filtro por grupo recorta as categorias do grupo", async () => {
    const dto = await gerarRelatorioGerencial(query, 7, { ...semFiltro, grupoIds: [uid(401)], categoriasDosGrupos: [BENFEITORIAS] });
    expect(dto.resultado).toMatchObject({ despesa: 500 });
  });
});

describe("relatório gerencial no modo Gastos", () => {
  const lancamentoSemConta = { propriedadeId: sitioGastos.id, propriedade: sitioGastos, semMovimentoConta: true, movimentos: [] };

  it("inclui pagamento sem conta ou banco uma vez, rateado entre os itens da operação", async () => {
    mocks.propriedades.mockResolvedValue([sitioGastos]);
    mocks.transacoes.mockResolvedValue([
      transacao(10, { ...lancamentoSemConta, operacao: compraMista, bancoReferencia: null }, "1300"),
    ]);

    const dto = await gerarRelatorioGerencial(query, sitioGastos.id);
    expect(dto.resumo).toMatchObject({ entradas: 0, saidas: 1300, nLancamentos: 1, saldoContasFinal: null });
    expect(dto.saldoContas).toBeNull();
    expect(dto.categorias?.itens.map(({ categoria, total }) => [categoria, total])).toEqual([
      ["Nutrição", 800], ["Benfeitorias", 500],
    ]);
    expect(dto.rastreabilidade.totalLancamentos).toBe(1);
    expect(mocks.contas).not.toHaveBeenCalled();
    expect(mocks.groupBy).not.toHaveBeenCalled();
  });

  it("abate o estorno de pagamento sem conta na categoria original no mês seguinte", async () => {
    const cancelada = { ...compraMista, status: "CANCELADA", transacoes: [
      { ...compraMista.transacoes[0], status: "REVERTIDA" },
      { id: uid(11), seq: 11, tipo: "REVERSAO", valorTotal: d("1300"), reversaoDeId: uid(10), status: "CONFIRMADA" },
    ] };
    mocks.propriedades.mockResolvedValue([sitioGastos]);
    mocks.transacoes.mockResolvedValue([
      transacao(10, { ...lancamentoSemConta, status: "REVERTIDA", operacao: cancelada }, "1300"),
      transacao(11, { ...lancamentoSemConta, tipo: "REVERSAO", reversaoDe: { tipo: "PAGAMENTO" }, data: new Date("2026-10-01T00:00:00Z"), operacao: cancelada }, "1300"),
    ]);

    const dto = await gerarRelatorioGerencial({ ...query, fim: "2026-10-31" }, sitioGastos.id);
    expect(dto.entradasSaidas?.meses).toEqual([
      { mes: "2026-09", entradas: 0, saidas: 1300, resultado: -1300 },
      { mes: "2026-10", entradas: 0, saidas: -1300, resultado: 1300 },
    ]);
    expect(dto.resumo).toMatchObject({ saidas: 0, nLancamentos: 2 });
    expect(dto.operacoes.find((item) => item.tipo === "estorno")).toMatchObject({ quantidade: 1, valor: 1300 });
    expect(dto.categorias?.itens.map(({ categoria, total }) => [categoria, total])).toEqual([
      ["Nutrição", 0], ["Benfeitorias", 0],
    ]);
  });

  it("soma realizados dos dois modos no consolidado e consulta somente saldos dos sítios em Contas", async () => {
    mocks.propriedades.mockResolvedValue([sitioContas, sitioGastos]);
    const contaAntiga = uid(502);
    mocks.transacoes.mockResolvedValue([
      transacao(100, {}, "200"),
      transacao(101, { ...lancamentoSemConta }, "300"),
      transacao(102, { propriedadeId: sitioGastos.id, propriedade: sitioGastos, movimentos: [
        { id: uid(103), seq: 103, contaId: CONTA, direcao: "SAIDA", valor: d("100"), conta: { nome: "Banco", propriedade: sitioContas } },
      ] }, "100"),
      transacao(104, { movimentos: [
        { id: uid(105), seq: 105, contaId: contaAntiga, direcao: "SAIDA", valor: d("75"), conta: { nome: "Banco oculto", propriedade: sitioGastos } },
      ] }, "75"),
    ]);

    // A conta em Contas tem R$ 200 do próprio sítio e R$ 100 de um fato legado do outro sítio.
    mocks.groupBy.mockImplementation(async ({ where }) => where.transacao.data.lt ? [] : [
      { contaId: CONTA, direcao: "SAIDA", _sum: { valor: d("300") } },
    ]);
    const dto = await gerarRelatorioGerencial(query, null);
    expect(dto.resumo).toMatchObject({ saidas: 675, saldoContasFinal: 4700 });
    expect(dto.saldoContas).toMatchObject({
      somenteSitiosModoContas: true, nomesSitiosComContas: [sitioContas.nome],
      contas: [{ id: CONTA, saidas: 300 }],
      total: { saidas: 300, saldoFinal: 4700 },
    });
    const escopoContas = { propriedadeId: { in: [sitioContas.id] }, propriedade: { modoFinanceiro: "CONTAS" } };
    expect(mocks.contas).toHaveBeenCalledWith(expect.objectContaining({ where: escopoContas }));
    expect(mocks.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { conta: escopoContas, transacao: { data: { lt: new Date("2026-09-01T00:00:00Z") } } } }));

    mocks.propriedades.mockResolvedValue([sitioGastos]);
    const semContas = await gerarRelatorioGerencial(query, null);
    expect(semContas.saldoContas).toBeNull();
    expect(semContas.resumo.saldoContasFinal).toBeNull();
  });

  it("apresenta saldo como indisponível quando o sítio ainda não tem contas cadastradas", async () => {
    mocks.transacoes.mockResolvedValue([]);
    mocks.contas.mockResolvedValue([]);
    const dto = await gerarRelatorioGerencial(query, sitioContas.id);
    expect(dto.resumo).toMatchObject({ saidas: 0, saldoContasFinal: null });
    expect(dto.saldoContas).toBeNull();
  });

  it("filtra pagamentos avulsos e estornos pelo parceiro da transação", async () => {
    const fornecedorA = uid(701);
    const fornecedorB = uid(702);
    const fornecedor = { parceiroId: fornecedorA, parceiro: { nome: "Fornecedor A" } };
    mocks.propriedades.mockResolvedValue([sitioGastos]);
    mocks.transacoes.mockResolvedValue([
      transacao(20, { ...lancamentoSemConta, ...fornecedor, status: "REVERTIDA" }, "120"),
      transacao(21, {
        ...lancamentoSemConta, ...fornecedor, tipo: "REVERSAO", reversaoDe: { tipo: "PAGAMENTO" },
        data: new Date("2026-10-01T00:00:00Z"),
      }, "120"),
      transacao(22, { ...lancamentoSemConta, ...fornecedor }, "10"),
      transacao(23, { ...lancamentoSemConta, parceiroId: fornecedorB, parceiro: { nome: "Fornecedor B" } }, "50"),
      transacao(24, { ...lancamentoSemConta, parceiroId: null }, "40"),
    ]);

    const somente = (parceiroId: string) => gerarRelatorioGerencial(
      { ...query, fim: "2026-10-31" }, sitioGastos.id, { ...semFiltro, parceiroIds: [parceiroId] },
    );
    const [a, b, semParceiro] = await Promise.all([somente(fornecedorA), somente(fornecedorB), somente(SEM_VINCULO)]);
    expect(a.resumo).toMatchObject({ saidas: 10, nLancamentos: 3 });
    expect(a.entradasSaidas?.meses.map(mes => mes.saidas)).toEqual([130, -120]);
    expect(a.operacoes.find(item => item.tipo === "estorno")).toMatchObject({ quantidade: 1, valor: 120 });
    expect(b.resumo).toMatchObject({ saidas: 50, nLancamentos: 1 });
    expect(semParceiro.resumo).toMatchObject({ saidas: 40, nLancamentos: 1 });
    expect(b.rastreabilidade.estornados).toBe(0);
    expect(semParceiro.rastreabilidade.estornados).toBe(0);
  });

  it("recorta cada baixa pelo parceiro da obrigação e separa o residual da mesma categoria", async () => {
    const ana = uid(701);
    const fornecedorOrigem = uid(704);
    const categoriaId = uid(720);
    const origem = {
      ...compraMista, tipo: "SERVICO", parceiroId: fornecedorOrigem, parceiro: { nome: "Fornecedor anterior" },
      categoriaId, categoriaNome: "Salários", itens: [], transacoes: [],
    };
    const operacaoFolha = { id: uid(77), tipo: "PAGAMENTO_FOLHA_SALARIAL", status: "CANCELADA", descricao: null, categoriaId, categoriaNome: "Salários" };
    const debitosFolha = [{
      pagamento: { operacao: operacaoFolha },
      liquidacoes: [
        { valor: d("250"), compromisso: { parceiroId: ana }, itemFolha: { nome: "Ana" } },
        { valor: d("350"), compromisso: { parceiroId: null }, itemFolha: { nome: "Bia" } },
      ],
    }];
    mocks.propriedades.mockResolvedValue([sitioGastos]);
    mocks.transacoes.mockResolvedValue([
      transacao(20, { ...lancamentoSemConta, operacao: origem, debitosFolha, status: "REVERTIDA" }, "1000"),
      transacao(21, {
        ...lancamentoSemConta, operacao: origem, tipo: "REVERSAO", reversaoDe: { tipo: "PAGAMENTO", debitosFolha },
        data: new Date("2026-10-01T00:00:00Z"),
      }, "1000"),
    ]);
    const relatorio = (filtro: Parameters<typeof gerarRelatorioGerencial>[2]) =>
      gerarRelatorioGerencial({ ...query, fim: "2026-10-31" }, sitioGastos.id, filtro);
    const [tudo, folha, servico, porAna, semParceiro, porOrigem] = await Promise.all([
      relatorio(semFiltro),
      relatorio({ ...semFiltro, tipos: ["FOLHA_SALARIAL"] }),
      relatorio({ ...semFiltro, tipos: ["SERVICO"] }),
      relatorio({ ...semFiltro, parceiroIds: [ana] }),
      relatorio({ ...semFiltro, parceiroIds: [SEM_VINCULO] }),
      relatorio({ ...semFiltro, parceiroIds: [fornecedorOrigem] }),
    ]);
    const saidas = (r: typeof tudo) => r.entradasSaidas?.meses.map(m => m.saidas);
    expect(saidas(tudo)).toEqual([1000, -1000]);
    expect(tudo.resumo).toMatchObject({ saidas: 0, nLancamentos: 2 });
    expect(saidas(folha)).toEqual([600, -600]);
    expect(saidas(servico)).toEqual([400, -400]);
    expect(saidas(porAna)).toEqual([250, -250]);
    expect(saidas(semParceiro)).toEqual([350, -350]);
    expect(saidas(porOrigem)).toEqual([400, -400]);
  });
});

it("filtra o previsto da folha pelo parceiro de cada saldo individual", async () => {
  const ana = uid(41), bia = uid(42);
  mocks.compromissos.mockResolvedValue([{
    id: uid(45), seq: 1, status: "PARCIAL", tipo: "PAGAR", valorOriginal: d("600"), dataVencimento: new Date("2026-09-05"),
    parceiroId: null, documentos: [], folhaAgrupadaId: uid(46),
    operacao: { ...compraMista, tipo: "FOLHA_SALARIAL", itens: [], transacoes: [], categoriaNome: "Salários", valorTotal: d("600") },
    itensFolha: [{ id: uid(43), parceiroId: ana, nome: "Ana", valorDevido: d("250") },
      { id: uid(44), parceiroId: bia, nome: "Bia", valorDevido: d("350") }],
    liquidacoes: [{ itemFolhaId: uid(43), valor: d("250"), transacao: { status: "CONFIRMADA" } }],
  }]);
  for (const [parceiroId, saldo] of [[ana, 0], [bia, 350], [SEM_VINCULO, 0]] as const) {
    const dto = await gerarRelatorioGerencial({ ...query, regime: "previsto" }, 7, { ...semFiltro, parceiroIds: [parceiroId] });
    expect(dto.resumo.aPagar).toBe(saldo);
  }
});

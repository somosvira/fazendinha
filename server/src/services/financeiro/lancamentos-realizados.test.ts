import { Prisma } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../db.js";
import { consultarPaginaBalanco, listarLancamentosBalanco, listarRealizadosDoPeriodo, obterDetalheLancamentoBalanco, projetarLancamentos } from "./lancamentos-realizados.js";
import { movimentoRealizado } from "./dashboard.calc.js";
import { analisarCategorias } from "./analise-categorias.js";

const valor = new Prisma.Decimal(1000);
const pagamento = {
  id: "pagamento", seq: 10, tipo: "PAGAMENTO" as const, status: "CONFIRMADA",
  valorTotal: valor, semMovimentoConta: true, propriedade: { modoFinanceiro: "GASTOS" as const },
  movimentos: [], reversaoDe: null,
};

describe("leituras de pagamentos e recebimentos", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it("reconhece o pagamento pelo modo de registro mesmo depois de o sítio voltar a usar contas", () => {
    const [linha] = projetarLancamentos({ ...pagamento, propriedade: { modoFinanceiro: "CONTAS" } });
    expect(linha).toMatchObject({ id: "pagamento", contaId: null, movimentoId: null, direcao: "SAIDA" });
    expect(movimentoRealizado(linha)).toEqual({ campo: "saidas", valor });
  });

  it("um estorno reduz a natureza original em sua própria data", () => {
    const data = new Date("2026-11-01");
    const [linha] = projetarLancamentos({ ...pagamento, tipo: "REVERSAO", data, reversaoDe: { tipo: "PAGAMENTO", debitosFolha: [] } });
    expect(linha.transacao.data).toEqual(data);
    expect(movimentoRealizado(linha)).toEqual({ campo: "saidas", valor: valor.negated() });
  });

  it("um pagamento legado mantém valor e direção, com identidade bancária oculta no modo Gastos", () => {
    const movimento = { id: "movimento", seq: 4, contaId: "conta", direcao: "SAIDA" as const, valor,
      conta: { nome: "Conta de testes", propriedadeId: 1, propriedade: { modoFinanceiro: "CONTAS" as const } } };
    const transacao = { ...pagamento, semMovimentoConta: false, movimentos: [movimento] };
    expect(projetarLancamentos(transacao, true)).toEqual([expect.objectContaining({ id: movimento.id, seq: movimento.seq, valor, contaId: null, movimentoId: null })]);
    const emContas = { ...transacao, propriedade: { modoFinanceiro: "CONTAS" as const } };
    expect(projetarLancamentos(emContas, true)[0])
      .toMatchObject({ contaId: "conta", movimentoId: "movimento" });
    expect(projetarLancamentos(emContas, false)[0]).toMatchObject({ contaId: null, movimentoId: null, conta: null, valor });
    expect(projetarLancamentos({ ...transacao, movimentos: [] })).toEqual([]);
  });

  it("identifica um pagamento bancário antigo apenas pela transação na resposta pública de Gastos", async () => {
    const movimento = { id: "movimento-privado", seq: 712, contaId: "conta-privada", direcao: "SAIDA", valor };
    const data = new Date("2026-12-01");
    const registro = {
      ...pagamento, data, status: "CONFIRMADA" as const, semMovimentoConta: false,
      propriedadeId: 1, criadoPorId: null, formaPagamento: null, bancoReferencia: null, descricao: null,
      operacaoId: null, parceiroId: null, reversaoDeId: null, createdAt: data, updatedAt: data,
      movimentos: [movimento], operacao: null, parceiro: null,
    };
    vi.spyOn(prisma.transacaoFinanceira, "findMany").mockResolvedValueOnce([registro]);
    const resposta = await listarRealizadosDoPeriodo(1, data, data, true);
    expect(resposta).toMatchObject([{ id: pagamento.id, seq: pagamento.seq, propriedadeId: 1, contaId: null, movimentoId: null }]);
    expect(JSON.stringify(resposta)).not.toMatch(/movimento-privado|conta-privada|712/);
  });

  it("registra recebimento sem banco e não atribui despesa às duas pontas de transferência histórica", () => {
    const [receita] = projetarLancamentos({ ...pagamento, tipo: "RECEBIMENTO" });
    expect(movimentoRealizado(receita)).toEqual({ campo: "entradas", valor });
    const comum = { seq: 1, valor, contaId: "conta", conta: { nome: "Conta de testes", propriedadeId: 1, propriedade: { modoFinanceiro: "CONTAS" as const } } };
    const pontas = projetarLancamentos({ ...pagamento, propriedade: comum.conta.propriedade, tipo: "TRANSFERENCIA", semMovimentoConta: false, movimentos: [
      { ...comum, id: "origem", direcao: "SAIDA" }, { ...comum, id: "destino", direcao: "ENTRADA" },
    ] }, true);
    expect(pontas.map(ponta => ponta.id)).toEqual(["origem", "destino"]);
    expect(pontas.map(movimentoRealizado)).toEqual([null, null]);
  });

  it("lista Contas e Gastos no mesmo consolidado com o sinal do realizado e só divulga contas permitidas", async () => {
    const inicio = new Date("2026-12-01T00:00:00Z");
    const fim = new Date("2026-12-31T23:59:59.999Z");
    const dto = {
      ...pagamento, data: inicio, status: "CONFIRMADA" as const,
      propriedadeId: 1, criadoPorId: null, formaPagamento: null, bancoReferencia: null, descricao: null,
      operacaoId: null, parceiroId: null, reversaoDeId: null, createdAt: inicio, updatedAt: inicio,
      operacao: null, parceiro: null,
    };
    const contas = { modoFinanceiro: "CONTAS" as const };
    const gastos = { modoFinanceiro: "GASTOS" as const };
    const movimento = (id: string, direcao: "ENTRADA" | "SAIDA", propriedade: typeof contas | typeof gastos = contas) => ({
      id, seq: 50, contaId: `conta-${id}`, direcao, valor, conta: { nome: `Banco ${id}`, propriedadeId: propriedade.modoFinanceiro === "CONTAS" ? 1 : 2, propriedade },
    });
    const estornoBancario = {
      ...dto, id: "estorno-contas", seq: 21, tipo: "REVERSAO" as const, semMovimentoConta: false, propriedade: contas,
      movimentos: [movimento("visível", "ENTRADA")], reversaoDe: { tipo: "PAGAMENTO" as const },
    };
    const pagamentoOculto = { ...dto, id: "antigo", semMovimentoConta: false, propriedadeId: 2, movimentos: [movimento("oculto", "SAIDA")] };
    const contaOculta = { ...pagamentoOculto, id: "conta-do-outro-modo", propriedadeId: 1, propriedade: contas, movimentos: [movimento("privado", "SAIDA", gastos)] };
    const recebimentoSemConta = { ...dto, id: "recebimento", tipo: "RECEBIMENTO" as const, propriedade: contas, bancoReferencia: "Sicredi" };
    const transferencia = { ...dto, id: "transferencia", tipo: "TRANSFERENCIA" as const, semMovimentoConta: false, propriedade: contas, movimentos: [movimento("origem", "SAIDA"), movimento("destino", "ENTRADA")] };
    const reversaoTransferencia = { ...transferencia, id: "reversao-transferencia", tipo: "REVERSAO" as const, reversaoDe: { tipo: "TRANSFERENCIA" as const } };
    const transacoes = [estornoBancario, recebimentoSemConta, transferencia, reversaoTransferencia, pagamentoOculto, contaOculta];
    const consulta = vi.spyOn(prisma.transacaoFinanceira, "findMany").mockResolvedValueOnce(transacoes);

    const resultado = await listarRealizadosDoPeriodo(null, inicio, fim, true);
    expect(consulta).toHaveBeenCalledWith(expect.objectContaining({ where: { data: { gte: inicio, lte: fim } }, orderBy: [{ data: "desc" }, { seq: "desc" }] }));
    expect(resultado).toHaveLength(4);
    expect(resultado[0]).toMatchObject({
      id: "visível", movimentoId: "visível", contaId: "conta-visível", conta: { nome: "Banco visível", propriedadeId: 1 },
      transacaoId: "estorno-contas", campo: "saidas", valorRealizado: valor.negated(),
    });
    expect(resultado[1]).toMatchObject({ id: "recebimento", conta: null, campo: "entradas", valorRealizado: valor, transacao: { bancoReferencia: "Sicredi" } });
    expect(resultado[2]).toMatchObject({ id: "antigo", propriedadeId: 2, contaId: null, movimentoId: null, conta: null, campo: "saidas", valorRealizado: valor });
    expect(resultado[3]).toMatchObject({ id: "conta-do-outro-modo", contaId: null, movimentoId: null, conta: null });
    expect(JSON.stringify(resultado)).not.toMatch(/Banco oculto|Banco privado|conta-oculto|conta-privado|transferencia/);

    const filtro = { base: "pagamentos" as const, inicio: "2026-12-01", fim: "2026-12-31" };
    consulta.mockResolvedValueOnce(transacoes);
    const analise = await analisarCategorias(filtro, null, true);
    expect(analise.total).toBe("1000.00");
    expect(analise.linhas).toMatchObject([
      { transacaoId: estornoBancario.id, contaId: "conta-visível", movimentoId: "visível", valor: "-1000.00", data: filtro.inicio },
      { transacaoId: pagamentoOculto.id, contaId: null, movimentoId: null, valor: "1000.00", data: filtro.inicio },
      { transacaoId: contaOculta.id, contaId: null, movimentoId: null, valor: "1000.00", data: filtro.inicio },
    ]);
    expect(JSON.stringify(analise)).not.toMatch(/Banco oculto|Banco privado|conta-oculto|conta-privado/);

    consulta.mockResolvedValueOnce([]);
    await listarRealizadosDoPeriodo(2, inicio, fim);
    expect(consulta).toHaveBeenLastCalledWith(expect.objectContaining({ where: { propriedadeId: 2, data: { gte: inicio, lte: fim } } }));
  });
});

describe("Balanço para sítios em Gastos", () => {
  const inicio = new Date("2026-12-01T00:00:00.000Z");
  const fim = new Date("2026-12-31T23:59:59.999Z");
  const novembro = new Date("2026-11-29T00:00:00.000Z");
  const operacao = {
    id: "compra", numero: 41, descricao: "Compra de ração", tipo: "COMPRA_ESTOQUE",
    valorTotal: new Prisma.Decimal(3000), status: "CONFIRMADA", propriedadeId: 1, parceiro: { nome: "Fornecedor" },
  };
  const compromisso = {
    id: "parcela-2", operacaoId: operacao.id, numeroParcela: 2, totalParcelas: 3, parcelaImediata: false, valorOriginal: valor,
  };
  const parcial = {
    id: "pagamento-parcial", tipo: "PAGAMENTO", seq: 15, data: novembro, status: "REVERTIDA", propriedadeId: 1,
    descricao: "Baixa da parcela", bancoReferencia: "Sicoob", parceiro: null, operacao,
    valorTotal: new Prisma.Decimal(400), liquidacoes: [{ compromisso, valor: new Prisma.Decimal(400) }], reversaoDe: null,
  };
  const estorno = {
    ...parcial, id: "estorno-parcial", tipo: "REVERSAO", seq: 20, data: inicio, status: "CONFIRMADA", descricao: "Pagamento duplicado",
    bancoReferencia: null, parceiro: null, operacao: null, liquidacoes: [], reversaoDe: parcial,
  };
  const imediata = {
    ...parcial, id: "pagamento-imediato", seq: 11, status: "CONFIRMADA", valorTotal: valor, bancoReferencia: null,
    liquidacoes: [{ compromisso: { ...compromisso, id: "entrada", numeroParcela: 1, parcelaImediata: true }, valor }],
    movimentos: [{ id: "movimento-privado", conta: { nome: "Banco privado" } }, { id: "outra-alocacao" }],
  };

  function consultasSemBanco() {
    const tx = {
      $queryRaw: vi.fn(),
      propriedade: { findMany: vi.fn().mockResolvedValue([{ id: 1, modoFinanceiro: "GASTOS" }]) },
      transacaoFinanceira: { findMany: vi.fn(), findFirst: vi.fn() },
      compromissoFinanceiro: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const transacao = vi.spyOn(prisma, "$transaction").mockImplementation(executar => executar(tx as unknown as Prisma.TransactionClient));
    return { ...tx, transacao };
  }

  afterEach(() => vi.restoreAllMocks());

  it("considera apenas sítios ativos de Gastos no consolidado e usa um único fato por transação", async () => {
    const { propriedade, transacaoFinanceira, transacao } = consultasSemBanco();
    propriedade.findMany.mockResolvedValueOnce([{ id: 1, modoFinanceiro: "GASTOS" }, { id: 2, modoFinanceiro: "GASTOS" }]);
    const venda = { ...operacao, id: "venda", tipo: "VENDA", propriedadeId: 2, parceiro: { nome: "Laticínio" } };
    const recebimento = {
      ...parcial, id: "recebimento", tipo: "RECEBIMENTO", status: "CONFIRMADA", data: inicio, propriedadeId: 2, operacao: venda,
      liquidacoes: [{ compromisso: { ...compromisso, operacaoId: venda.id }, valor: new Prisma.Decimal(400) }],
    };
    const capital = { ...imediata, id: "capital-indireto", operacao: { ...operacao, tipo: "APORTE" } };
    const ajuste = { ...imediata, id: "ajuste", tipo: "AJUSTE" };
    const estornoOutroSitio = { ...estorno, id: "estorno-outro-sitio", propriedadeId: 2 };
    transacaoFinanceira.findMany.mockResolvedValueOnce([estorno, recebimento, { ...imediata, data: inicio }, capital, ajuste, estornoOutroSitio]);

    const lista = await listarLancamentosBalanco(null, inicio, fim);

    expect(transacao).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
    expect(propriedade.findMany).toHaveBeenCalledWith({
      where: { ativo: true }, select: { id: true, modoFinanceiro: true },
    });
    const temRegistroRealizado = { OR: [{ semMovimentoConta: true }, { movimentos: { some: {} } }] };
    expect(transacaoFinanceira.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        propriedade: { ativo: true, modoFinanceiro: "GASTOS" }, data: { gte: inicio, lte: fim },
        AND: [temRegistroRealizado],
        OR: [
          { tipo: { in: ["PAGAMENTO", "RECEBIMENTO"] } },
          { tipo: "REVERSAO", reversaoDe: { tipo: { in: ["PAGAMENTO", "RECEBIMENTO"] }, ...temRegistroRealizado } },
        ],
      },
      select: expect.objectContaining({ valorTotal: true }),
    }));
    expect(transacaoFinanceira.findMany.mock.calls[0][0].select).not.toHaveProperty("movimentos");
    expect(lista).toMatchObject([
      {
        id: "estorno-parcial", tipo: "REVERSAO", campo: "saidas", valorRealizado: new Prisma.Decimal(-400), data: inicio,
        descricao: estorno.descricao, bancoReferencia: "Sicoob", reversaoDeId: parcial.id, operacao: { id: operacao.id },
        parcelas: [{ id: compromisso.id, numeroParcela: 2, valorOriginal: valor, valorLiquidado: new Prisma.Decimal(400) }],
      },
      { id: "recebimento", propriedadeId: 2, campo: "entradas", valorRealizado: new Prisma.Decimal(400), parceiro: { nome: "Laticínio" },
        parcelas: [{ valorOriginal: valor, valorLiquidado: new Prisma.Decimal(400) }] },
      { id: "pagamento-imediato", valorRealizado: valor, bancoReferencia: null, parcelas: [{ id: "entrada", parcelaImediata: true }] },
    ]);
    expect(JSON.stringify(lista)).not.toMatch(/movimento-privado|Banco privado|contaId|outra-alocacao|capital-indireto/);
  });

  it("hidrata apenas os lançamentos da página e preserva a ordem e os totais retornados pelo banco", async () => {
    const { $queryRaw, transacaoFinanceira, transacao } = consultasSemBanco();
    $queryRaw.mockResolvedValue([{
      ids: [estorno.id, imediata.id], total: 17, pagina: 2, totalPeriodo: 23,
      bancos: ["banco:Sicoob", "sem-banco"], totais: { entradas: "3500.25", saidas: "1300.50" },
      serie: [{ data: "2026-12-01", entradas: "3500.25", saidas: "1300.50" }],
    }]);
    transacaoFinanceira.findMany.mockResolvedValue([imediata, estorno]);

    const resultado = await consultarPaginaBalanco(1, inicio, fim, {
      pagina: 1, linha: estorno.id, busca: "RÁÇÃO 2/3 % _", ordem: "valor", direcao: "asc",
    });

    expect(transacao).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
    expect($queryRaw).toHaveBeenCalledTimes(1);
    const consulta: Prisma.Sql = $queryRaw.mock.calls[0][0];
    expect(consulta.values).toContainEqual(["racao", "2/3", "%", "_"]);
    expect(consulta.values).toContain(estorno.id);
    expect(consulta.text).toContain("ORDER BY CASE WHEN entrada THEN valor ELSE -valor END ASC, data DESC, seq DESC");
    expect(consulta.text).not.toContain(estorno.id);
    expect(transacaoFinanceira.findMany).toHaveBeenCalledTimes(1);
    expect(transacaoFinanceira.findMany).toHaveBeenCalledWith({
      where: { id: { in: [estorno.id, imediata.id] } }, select: expect.not.objectContaining({ movimentos: expect.anything() }),
    });
    expect(resultado).toMatchObject({
      total: 17, pagina: 2, porPagina: 15, totalPeriodo: 23, bancos: ["banco:Sicoob", "sem-banco"],
      totais: { entradas: "3500.25", saidas: "1300.50" },
      serie: [{ data: "2026-12-01", entradas: "3500.25", saidas: "1300.50" }],
      itens: [
        { id: estorno.id, campo: "saidas", valorRealizado: new Prisma.Decimal(-400), bancoReferencia: "Sicoob" },
        { id: imediata.id, campo: "saidas", valorRealizado: valor, bancoReferencia: null },
      ],
    });
    expect(JSON.stringify(resultado)).not.toMatch(/contaId|movimentoId|Banco privado/);
  });

  it("preserva o catálogo do período quando os filtros retornam uma página vazia", async () => {
    const { $queryRaw, transacaoFinanceira } = consultasSemBanco();
    $queryRaw.mockResolvedValue([{
      ids: [], total: 0, pagina: 1, totalPeriodo: 4, bancos: ["banco:Sicoob", "sem-banco"],
      totais: { entradas: "0", saidas: "0" }, serie: [],
    }]);

    await expect(consultarPaginaBalanco(1, inicio, fim, { pagina: 2, busca: "sem resultados" })).resolves.toEqual({
      itens: [], total: 0, pagina: 1, porPagina: 15, totalPeriodo: 4, bancos: ["banco:Sicoob", "sem-banco"],
      totais: { entradas: "0", saidas: "0" }, serie: [],
    });
    expect(transacaoFinanceira.findMany).not.toHaveBeenCalled();
  });

  it.each([
    { escopo: null, sitios: [{ id: 2, modoFinanceiro: "CONTAS" }] },
    { escopo: 2, sitios: [{ id: 2, modoFinanceiro: "CONTAS" }] },
    { escopo: 2, sitios: [] },
  ])("recusa o Balanço antes de consultar lançamentos do escopo incompatível", async ({ escopo, sitios }) => {
    const { $queryRaw, propriedade, transacaoFinanceira } = consultasSemBanco();
    propriedade.findMany.mockResolvedValue(sitios);

    await expect(listarLancamentosBalanco(escopo, inicio, fim)).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(consultarPaginaBalanco(escopo, inicio, fim, { pagina: 1 })).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(obterDetalheLancamentoBalanco(escopo, parcial.id)).rejects.toMatchObject({ code: "CONFLITO" });
    expect($queryRaw).not.toHaveBeenCalled();
    expect(transacaoFinanceira.findMany).not.toHaveBeenCalled();
    expect(transacaoFinanceira.findFirst).not.toHaveBeenCalled();
  });

  it("em Todos os sítios com modos mistos consulta só os sítios em Gastos", async () => {
    const { propriedade, transacaoFinanceira } = consultasSemBanco();
    propriedade.findMany.mockResolvedValue([{ id: 1, modoFinanceiro: "GASTOS" }, { id: 2, modoFinanceiro: "CONTAS" }]);
    transacaoFinanceira.findMany.mockResolvedValue([]);

    await expect(listarLancamentosBalanco(null, inicio, fim)).resolves.toEqual([]);
    const where = transacaoFinanceira.findMany.mock.calls[0][0].where;
    expect(where.propriedade).toEqual({ ativo: true, modoFinanceiro: "GASTOS" });
    expect(where.propriedadeId).toBeUndefined();
  });

  it("calcula a ficha do estorno com todo o histórico da operação no sítio do fato", async () => {
    const { propriedade, transacaoFinanceira, compromissoFinanceiro } = consultasSemBanco();
    transacaoFinanceira.findFirst.mockResolvedValue(estorno);
    const vinculoHistoricoInconsistente = {
      ...estorno, id: "outro-estorno", operacao,
      reversaoDe: { ...parcial, operacao: { ...operacao, id: "outra-operacao" } },
    };
    transacaoFinanceira.findMany.mockResolvedValue([vinculoHistoricoInconsistente, estorno, parcial, imediata]);
    compromissoFinanceiro.findMany.mockResolvedValue([
      { status: "LIQUIDADO", valorOriginal: valor, liquidacoes: [{ valor, transacao: { status: "CONFIRMADA" } }] },
      { status: "PENDENTE", valorOriginal: valor, liquidacoes: [{ valor: parcial.valorTotal, transacao: { status: "REVERTIDA" } }] },
      { status: "PENDENTE", valorOriginal: valor, liquidacoes: [] },
    ]);

    const detalhe = await obterDetalheLancamentoBalanco(1, estorno.id);

    expect(propriedade.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1, ativo: true } }));
    expect(transacaoFinanceira.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: estorno.id, propriedadeId: 1 }),
    }));
    expect(transacaoFinanceira.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        AND: [
          expect.objectContaining({ propriedade: { ativo: true, modoFinanceiro: "GASTOS" } }),
          { propriedadeId: 1, OR: [{ operacaoId: operacao.id }, { reversaoDe: { operacaoId: operacao.id } }] },
        ],
      }),
    }));
    expect(detalhe).toMatchObject({
      lancamento: { id: estorno.id, operacao: { id: operacao.id } },
      historico: [{ id: estorno.id }, { id: parcial.id, status: "REVERTIDA" }, { id: imediata.id }],
      operacao: { valorTotal: new Prisma.Decimal(3000), valorRealizado: valor, saldoPendente: new Prisma.Decimal(2000) },
    });
    expect(compromissoFinanceiro.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { operacaoId: operacao.id } }));
  });

  it("usa compromissos exigíveis e mantém separado um estorno legado de entrada sem parcela", async () => {
    const { transacaoFinanceira, compromissoFinanceiro } = consultasSemBanco();
    const entradaContas = {
      ...imediata, operacao: { ...operacao, valorTotal: valor }, valorTotal: new Prisma.Decimal(300),
      liquidacoes: [], status: "REVERTIDA",
    };
    const estornoEntrada = { ...estorno, valorTotal: entradaContas.valorTotal, reversaoDe: entradaContas };
    transacaoFinanceira.findFirst.mockResolvedValue(estornoEntrada);
    transacaoFinanceira.findMany.mockResolvedValue([estornoEntrada, entradaContas]);
    compromissoFinanceiro.findMany.mockResolvedValue([
      { status: "PENDENTE", valorOriginal: new Prisma.Decimal(700), liquidacoes: [] },
      { status: "CANCELADO", valorOriginal: new Prisma.Decimal(400), liquidacoes: [{ valor: new Prisma.Decimal(100), transacao: { status: "REVERTIDA" } }] },
    ]);

    const detalhe = await obterDetalheLancamentoBalanco(1, estornoEntrada.id);

    expect(detalhe.operacao).toMatchObject({
      valorTotal: valor, valorRealizado: new Prisma.Decimal(0), saldoPendente: new Prisma.Decimal(700),
    });
  });

  it("resolve o original de um estorno avulso sem abrir o histórico de outros sítios", async () => {
    const { transacaoFinanceira } = consultasSemBanco();
    const original = { ...parcial, tipo: "RECEBIMENTO", operacao: null, liquidacoes: [] };
    const reversao = { ...estorno, reversaoDe: original };
    transacaoFinanceira.findFirst.mockResolvedValue(reversao);
    transacaoFinanceira.findMany.mockResolvedValue([reversao, original]);

    const detalhe = await obterDetalheLancamentoBalanco(null, reversao.id);

    expect(detalhe.lancamento).toMatchObject({ id: reversao.id, campo: "entradas", valorRealizado: new Prisma.Decimal(-400) });
    expect(detalhe.operacao).toBeNull();
    expect(detalhe.historico).toMatchObject([{ id: reversao.id }, { id: original.id }]);
    expect(transacaoFinanceira.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        AND: [
          expect.objectContaining({ propriedade: { ativo: true, modoFinanceiro: "GASTOS" } }),
          { propriedadeId: 1, OR: [{ id: original.id }, { reversaoDeId: original.id }] },
        ],
      }),
    }));
  });
});

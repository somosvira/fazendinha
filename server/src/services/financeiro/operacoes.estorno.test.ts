import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  executeRaw: vi.fn(),
  periodo: vi.fn(),
  transacaoFindFirst: vi.fn(),
  transacaoFindUniqueOrThrow: vi.fn(),
  transacaoCreate: vi.fn(),
  transacaoUpdate: vi.fn(),
  compromissoFindUniqueOrThrow: vi.fn(),
  compromissoFindUnique: vi.fn(),
  compromissoUpdate: vi.fn(),
  compromissoUpdateMany: vi.fn(),
  liquidacaoCreate: vi.fn(),
  operacaoFindFirst: vi.fn(),
  operacaoCreate: vi.fn(),
  operacaoUpdate: vi.fn(),
  movimentoEstoqueCreate: vi.fn(),
  movimentoEstoqueUpdate: vi.fn(),
  auditoriaCreate: vi.fn(),
  auditoriaFindFirst: vi.fn(),
  configuracao: vi.fn(),
  contaFindFirst: vi.fn(),
  aplicacaoFindFirst: vi.fn(),
  exameFindFirst: vi.fn(),
  execucaoFindFirst: vi.fn(),
  tentativaFindFirst: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("../estoque/valorizacao.js", () => ({ travarValorizacaoTx: vi.fn(), registrarInversoValorizadoTx: vi.fn(), planejarSaidaTx: vi.fn(), registrarEntradaValorizadaTx: vi.fn(), registrarSaidaValorizadaTx: vi.fn() }));
vi.mock("../../db.js", () => {
  const tx = {
    $executeRaw: mocks.executeRaw,
    periodoFinanceiro: { findUnique: mocks.periodo },
    propriedade: { findUnique: mocks.configuracao },
    transacaoFinanceira: { findFirst: mocks.transacaoFindFirst, findUniqueOrThrow: mocks.transacaoFindUniqueOrThrow, create: mocks.transacaoCreate, update: mocks.transacaoUpdate },
    compromissoFinanceiro: { findUniqueOrThrow: mocks.compromissoFindUniqueOrThrow, findUnique: mocks.compromissoFindUnique, update: mocks.compromissoUpdate, updateMany: mocks.compromissoUpdateMany },
    liquidacao: { create: mocks.liquidacaoCreate },
    operacao: { findFirst: mocks.operacaoFindFirst, update: mocks.operacaoUpdate, create: mocks.operacaoCreate },
    movimentoConta: { findMany: vi.fn().mockResolvedValue([]) },
    movimentoEstoque: { findMany: vi.fn().mockResolvedValue([]), create: mocks.movimentoEstoqueCreate, update: mocks.movimentoEstoqueUpdate },
    auditoriaFinanceira: { create: mocks.auditoriaCreate, findFirst: mocks.auditoriaFindFirst },
    contaFinanceira: { findFirst: mocks.contaFindFirst },
    aplicacaoProduto: { findFirst: mocks.aplicacaoFindFirst },
    exameAnimal: { findFirst: mocks.exameFindFirst },
    tentativaReprodutiva: { findFirst: mocks.tentativaFindFirst },
    participacaoProtocolo: { findFirst: mocks.execucaoFindFirst },
    $queryRaw: mocks.queryRaw,
  };
  mocks.transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
  return { prisma: { $transaction: mocks.transaction, itemOperacao: { count: async () => 0 } } };
});

import { criarTransacaoAvulsa, estornarOperacao, estornarTransacao, liquidarCompromisso, obterOperacao, simularParcelas, transferir } from "./operacoes.js";

const decimal = (valor: Prisma.Decimal.Value) => new Prisma.Decimal(valor);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.executeRaw.mockResolvedValue(0);
  mocks.queryRaw.mockResolvedValue([{ id: uid(5) }]); // bloqueio FOR NO KEY UPDATE encontra a linha
  mocks.periodo.mockResolvedValue(null); // sem PeriodoFinanceiro cadastrado = mês aberto
  mocks.configuracao.mockResolvedValue({ modoFinanceiro: "CONTAS", bancosReferencia: [] });
  mocks.auditoriaFindFirst.mockResolvedValue(null);
  mocks.aplicacaoFindFirst.mockResolvedValue(null);
  mocks.exameFindFirst.mockResolvedValue(null);
  mocks.execucaoFindFirst.mockResolvedValue(null);
  mocks.tentativaFindFirst.mockResolvedValue(null);
  mocks.transacaoCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: uid(900), ...data, movimentos: [] }));
  mocks.transacaoUpdate.mockResolvedValue({});
  mocks.compromissoUpdate.mockResolvedValue({});
  mocks.compromissoUpdateMany.mockResolvedValue({ count: 0 });
  mocks.auditoriaCreate.mockResolvedValue({});
  mocks.operacaoUpdate.mockResolvedValue({ id: uid(1), status: "CANCELADA" });
});

describe("estornarTransacao", () => {
  it("preserva a Liquidacao, cria a REVERSAO com movimentos inversos e recalcula o compromisso para PARCIAL", async () => {
    mocks.transacaoFindFirst.mockResolvedValue({
      id: uid(10), seq: 10, status: "CONFIRMADA", propriedadeId: 1, operacaoId: uid(5), parceiroId: null, valorTotal: decimal("60.00"), revertidaPor: null,
      movimentos: [{ contaId: uid(3), direcao: "SAIDA", valor: decimal("60.00") }],
      liquidacoes: [{ id: uid(1), compromissoId: uid(77), valor: decimal("60.00") }],
    });
    mocks.compromissoFindUniqueOrThrow.mockResolvedValue({
      id: uid(77), seq: 77, status: "PARCIAL", valorOriginal: decimal("100.00"),
      liquidacoes: [{ valor: decimal("60.00"), transacao: { status: "REVERTIDA" } }],
    });

    await estornarTransacao(uid(10), "Pagamento em duplicidade", { propriedadeId: 1, usuarioId: 1 });

    // Nunca apaga a liquidação original — só cria o evento inverso.
    expect(mocks.transacaoCreate).toHaveBeenCalledTimes(1);
    const [{ data: dadosEstorno }] = mocks.transacaoCreate.mock.calls[0];
    expect(dadosEstorno.tipo).toBe("REVERSAO");
    expect(dadosEstorno.reversaoDeId).toBe(uid(10));
    expect(dadosEstorno.movimentos.create).toEqual([{ contaId: uid(3), direcao: "ENTRADA", valor: decimal("60.00") }]);
    expect(mocks.transacaoUpdate).toHaveBeenCalledWith({ where: { id: uid(10) }, data: { status: "REVERTIDA" } });
    // Sem liquidação CONFIRMADA restante → volta para PENDENTE, nunca some do compromisso.
    expect(mocks.compromissoUpdate).toHaveBeenCalledWith({ where: { id: uid(77) }, data: { status: "PENDENTE" } });
    expect(mocks.auditoriaCreate).toHaveBeenCalledTimes(1);
  });

  it("não reabre um compromisso já CANCELADO ao estornar a liquidação dele", async () => {
    mocks.transacaoFindFirst.mockResolvedValue({
      id: uid(11), seq: 11, status: "CONFIRMADA", propriedadeId: 1, operacaoId: uid(5), parceiroId: null, valorTotal: decimal("60.00"), revertidaPor: null,
      movimentos: [{ contaId: uid(3), direcao: "SAIDA", valor: decimal("60.00") }],
      liquidacoes: [{ id: uid(2), compromissoId: uid(88), valor: decimal("60.00") }],
    });
    mocks.compromissoFindUniqueOrThrow.mockResolvedValue({
      id: uid(88), seq: 88, status: "CANCELADO", valorOriginal: decimal("60.00"),
      liquidacoes: [{ valor: decimal("60.00"), transacao: { status: "REVERTIDA" } }],
    });

    await estornarTransacao(uid(11), "Estorno após cancelamento", { propriedadeId: 1, usuarioId: 1 });
    expect(mocks.compromissoUpdate).not.toHaveBeenCalled();
  });

  it("recusa estornar uma transação que já foi revertida", async () => {
    mocks.transacaoFindFirst.mockResolvedValue({ id: uid(12), seq: 12, status: "REVERTIDA", propriedadeId: 1, revertidaPor: null, movimentos: [], liquidacoes: [] });
    await expect(estornarTransacao(uid(12), "Duplo estorno", { propriedadeId: 1, usuarioId: 1 })).rejects.toMatchObject({ code: "JA_REVERTIDO" });
    expect(mocks.transacaoCreate).not.toHaveBeenCalled();
  });

  it("recusa usar um estorno como origem de outra reversão", async () => {
    mocks.transacaoFindFirst.mockResolvedValue({ id: uid(12), tipo: "REVERSAO", status: "CONFIRMADA", propriedadeId: 1 });
    await expect(estornarTransacao(uid(12), "Outra reversão", { propriedadeId: 1, usuarioId: 1 })).rejects.toMatchObject({ code: "VALIDACAO" });
    expect(mocks.transacaoCreate).not.toHaveBeenCalled();
  });

  it("estorna um pagamento em Gastos conservando a referência e reabre a entrada quitada", async () => {
    mocks.transacaoFindFirst.mockResolvedValue({
      id: uid(12), seq: 12, tipo: "PAGAMENTO", status: "CONFIRMADA", propriedadeId: 1, operacaoId: uid(5),
      parceiroId: null, valorTotal: decimal(40), bancoReferencia: "Banco Minas", semMovimentoConta: true,
      revertidaPor: null, movimentos: [], liquidacoes: [{ compromissoId: uid(77), valor: decimal(40) }],
    });
    mocks.compromissoFindUniqueOrThrow.mockResolvedValue({
      id: uid(77), status: "LIQUIDADO", parcelaImediata: true, valorOriginal: decimal(40),
      liquidacoes: [{ valor: decimal(40), transacao: { status: "REVERTIDA" } }],
    });
    await estornarTransacao(uid(12), "Pagamento informado em duplicidade", { propriedadeId: 1, usuarioId: 1 });
    const [{ data }] = mocks.transacaoCreate.mock.calls[0];
    expect(data).toMatchObject({ tipo: "REVERSAO", semMovimentoConta: true, bancoReferencia: "Banco Minas", reversaoDeId: uid(12) });
    expect(data).not.toHaveProperty("movimentos");
    expect(mocks.compromissoUpdate).toHaveBeenCalledWith({ where: { id: uid(77) }, data: { status: "PENDENTE" } });
  });

  it("uma nova liquidação após o estorno pode usar o saldo integral (a estornada não conta mais)", async () => {
    mocks.compromissoFindUnique.mockResolvedValue({
      id: uid(77), seq: 77, operacaoId: uid(5), tipo: "PAGAR", parceiroId: null, status: "PENDENTE", valorOriginal: decimal("100.00"),
      operacao: { propriedadeId: 1 }, itensFolha: [],
      // a liquidação antiga aponta para a transação REVERTIDA — não deve contar no cálculo do restante.
      liquidacoes: [{ id: uid(1), valor: decimal("60.00"), transacao: { status: "REVERTIDA" } }],
    });
    mocks.contaFindFirst.mockResolvedValue({ id: uid(3), ativo: true });

    await liquidarCompromisso(uid(77), { valor: decimal("100.00"), data: new Date("2026-09-20T00:00:00Z"), contaId: uid(3), usuarioId: 1 } as never);

    expect(mocks.compromissoUpdate).toHaveBeenCalledWith({ where: { id: uid(77) }, data: { status: "LIQUIDADO" } });
  });
});

it("reenvia uma transferência sem duplicar movimentos e recusa outra intenção, sítio ou autor", async () => {
  mocks.contaFindFirst.mockResolvedValue({ ativo: true });
  mocks.operacaoCreate.mockResolvedValue({ id: uid(20), descricao: "Transferência entre contas" });
  const dados = { chave: uid(55), data: new Date("2026-09-20"), contaOrigemId: uid(1), contaDestinoId: uid(2), valor: 1000, propriedadeId: 1, usuarioId: 7 };
  // Simula a espera pelo primeiro commit. A segunda transação não pode
  // consultar o recibo antes de adquirir o mesmo bloqueio.
  let liberar!: () => void;
  const bloqueio = new Promise<void>(resolve => { liberar = resolve; });
  mocks.executeRaw.mockResolvedValueOnce(0).mockReturnValueOnce(bloqueio);
  const primeira = transferir(dados);
  const segunda = transferir(dados);
  const recibo = await primeira;
  expect(mocks.executeRaw.mock.calls[0][0].join("")).toContain("pg_advisory_xact_lock");
  expect(mocks.executeRaw.mock.calls[1]).toEqual(mocks.executeRaw.mock.calls[0]);
  expect(mocks.auditoriaFindFirst).toHaveBeenCalledOnce();
  mocks.transacaoFindUniqueOrThrow.mockResolvedValue(recibo);
  mocks.auditoriaFindFirst.mockResolvedValue(mocks.auditoriaCreate.mock.calls[0][0].data);
  liberar();
  await expect(segunda).resolves.toEqual(recibo);
  expect(mocks.transacaoFindUniqueOrThrow).toHaveBeenCalledWith(expect.objectContaining({ where: { id: recibo.id, propriedadeId: 1 } }));
  for (const troca of [{ valor: 1001 }, { propriedadeId: 2 }, { usuarioId: 8 }]) {
    await expect(transferir({ ...dados, ...troca })).rejects.toMatchObject({ code: "CONFLITO" });
  }
  expect(mocks.operacaoCreate).toHaveBeenCalledOnce();
  expect(mocks.transacaoCreate).toHaveBeenCalledOnce();
  expect(mocks.transacaoCreate.mock.calls[0][0].data.movimentos.create).toMatchObject([
    { contaId: uid(1), direcao: "SAIDA" }, { contaId: uid(2), direcao: "ENTRADA" },
  ]);
  expect(mocks.auditoriaCreate).toHaveBeenCalledOnce();
  mocks.auditoriaFindFirst.mockResolvedValue(null);
  await transferir({ ...dados, chave: uid(56) });
  expect(mocks.transacaoCreate).toHaveBeenCalledTimes(2);
});

describe("escritas financeiras no modo Gastos", () => {
  const data = new Date("2026-09-20T00:00:00Z");

  beforeEach(() => {
    mocks.configuracao.mockResolvedValue({ modoFinanceiro: "GASTOS", bancosReferencia: ["Banco Minas"] });
  });

  it("nega contas reais, rótulos de outro sítio e operações bancárias", async () => {
    const base = { tipo: "PAGAMENTO" as const, propriedadeId: 1, data, descricao: "Despesa avulsa", valor: 10 };
    await expect(criarTransacaoAvulsa({ ...base, contaId: uid(3) })).rejects.toMatchObject({ campo: "contaId" });
    await expect(criarTransacaoAvulsa({ ...base, bancoReferencia: "Banco Sul" })).rejects.toMatchObject({ campo: "bancoReferencia" });
    await expect(criarTransacaoAvulsa({ ...base, tipo: "APORTE" })).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(transferir({ ...base, contaOrigemId: uid(3), contaDestinoId: uid(4) })).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.transacaoCreate).not.toHaveBeenCalled();
    expect(mocks.contaFindFirst).not.toHaveBeenCalled();
  });

  it("grava o rótulo cadastrado no sítio e dispensa referência em um pagamento avulso", async () => {
    const base = { tipo: "PAGAMENTO" as const, propriedadeId: 1, data, descricao: "Despesa avulsa", valor: 10 };
    await criarTransacaoAvulsa({ ...base, bancoReferencia: "banco   minas" });
    expect(mocks.transacaoCreate.mock.calls[0][0].data).toMatchObject({ bancoReferencia: "Banco Minas", semMovimentoConta: true });
    expect(mocks.transacaoCreate.mock.calls[0][0].data).not.toHaveProperty("movimentos");
    await criarTransacaoAvulsa(base);
    expect(mocks.transacaoCreate.mock.calls[1][0].data).toMatchObject({ semMovimentoConta: true, bancoReferencia: undefined });
    expect(mocks.contaFindFirst).not.toHaveBeenCalled();
  });

  it("devolve o mesmo recibo de liquidação no reenvio e rejeita o uso com outra intenção", async () => {
    mocks.compromissoFindUnique.mockResolvedValue({
      id: uid(77), seq: 77, operacaoId: uid(5), tipo: "PAGAR", status: "PENDENTE", valorOriginal: decimal(100),
      operacao: { propriedadeId: 1 }, itensFolha: [], liquidacoes: [],
    });
    const input = { chave: uid(99), propriedadeId: 1, data, valor: 40, usuarioId: 7, bancoReferencia: "Banco Minas" };
    const recibo = await liquidarCompromisso(uid(77), input);
    mocks.transacaoFindUniqueOrThrow.mockResolvedValue(recibo);
    const [{ data: auditoria }] = mocks.auditoriaCreate.mock.calls[0];
    mocks.auditoriaFindFirst.mockResolvedValue(auditoria);
    expect(await liquidarCompromisso(uid(77), input)).toEqual(recibo);
    await expect(liquidarCompromisso(uid(77), { ...input, valor: 41 })).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.liquidacaoCreate).toHaveBeenCalledOnce();
    expect(mocks.transacaoCreate).toHaveBeenCalledOnce();
    expect(mocks.compromissoUpdate).toHaveBeenCalledWith({ where: { id: uid(77) }, data: { status: "PARCIAL" } });
  });
});

describe("estornarOperacao", () => {
  const operacaoBase = {
    id: uid(5), numero: 5, propriedadeId: 1, status: "CONFIRMADA",
    transacoes: [{ id: uid(10), status: "CONFIRMADA", tipo: "PAGAMENTO" }],
    compromissos: [{ id: uid(78), status: "PENDENTE", itensFolha: [] }],
    movimentosEstoque: [{ id: uid(30), status: "CONFIRMADO", tipo: "ENTRADA", produtoId: uid(4), quantidade: decimal("10"), custoUnitario: decimal("5"), valorTotal: decimal("50"), propriedadeId: 1, reversaoDeId: null, revertidoPor: null, alocacaoPartidaEstoques: [] }],
  };

  it("bloqueia o cancelamento da venda que devolveria saldo ao cadastro anterior", async () => {
    mocks.operacaoFindFirst.mockResolvedValue({ ...operacaoBase, tipo: "VENDA",
      movimentosEstoque: [{ ...operacaoBase.movimentosEstoque[0], tipo: "SAIDA" }],
    });
    mocks.queryRaw.mockImplementation(async (sql: TemplateStringsArray) =>
      sql.join("").includes("produto_tem_sucessor_embalagem_v1") ? [{ reclassificado: true }] : [{ id: uid(5) }]);
    await expect(estornarOperacao(uid(5), "Estorno da venda", { propriedadeId: 1 }))
      .rejects.toMatchObject({ code: "CONFLITO", message: expect.stringContaining("estoque reclassificado") });
    expect(mocks.transacaoCreate).not.toHaveBeenCalled();
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
    expect(mocks.compromissoUpdateMany).not.toHaveBeenCalled();
    expect(mocks.operacaoUpdate).not.toHaveBeenCalled();
  });

  it("bloqueia cancelamento genérico da substituta leiteira sem movimentos próprios", async () => {
    mocks.operacaoFindFirst.mockResolvedValue({ ...operacaoBase, tipo: "VENDA", movimentosEstoque: [], versaoComercialLeite: { retiradaId: uid(99), versao: 2 } });
    await expect(estornarOperacao(uid(5), "Correção de preço", { propriedadeId: 1, usuarioId: 1 })).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.transacaoCreate).not.toHaveBeenCalled();
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
    expect(mocks.operacaoUpdate).not.toHaveBeenCalled();
  });

  it("não cancela Serviço que financia tentativa reprodutiva válida", async () => {
    mocks.operacaoFindFirst.mockResolvedValue({ ...operacaoBase, tipo: "SERVICO" });
    mocks.tentativaFindFirst.mockResolvedValue({ id: uid(92) });
    await expect(estornarOperacao(uid(5), "Cancelamento do serviço", { propriedadeId: 1, usuarioId: 1 })).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.transacaoCreate).not.toHaveBeenCalled(); expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled(); expect(mocks.operacaoUpdate).not.toHaveBeenCalled();
  });
  it("com parcela paga: estorna a transação, reverte o estoque e cancela os compromissos pendentes numa única transação", async () => {
    mocks.operacaoFindFirst.mockResolvedValue(operacaoBase);
    mocks.transacaoFindFirst.mockResolvedValue({
      id: uid(10), seq: 10, status: "CONFIRMADA", propriedadeId: 1, operacaoId: uid(5), parceiroId: null, valorTotal: decimal("50"), revertidaPor: null,
      movimentos: [{ contaId: uid(3), direcao: "SAIDA", valor: decimal("50") }], liquidacoes: [],
    });
    mocks.movimentoEstoqueCreate.mockResolvedValue({});
    mocks.movimentoEstoqueUpdate.mockResolvedValue({});

    await estornarOperacao(uid(5), "Compra cancelada pelo fornecedor", { propriedadeId: 1, usuarioId: 1 });

    expect(mocks.transacaoCreate).toHaveBeenCalledTimes(1); // reversão da transação
    expect(mocks.movimentoEstoqueCreate).toHaveBeenCalledTimes(1);
    expect(mocks.movimentoEstoqueCreate.mock.calls[0][0].data.tipo).toBe("SAIDA"); // inverte a ENTRADA original
    expect(mocks.movimentoEstoqueUpdate).toHaveBeenCalledWith({ where: { id: uid(30) }, data: { status: "REVERTIDO" } });
    expect(mocks.compromissoUpdateMany).toHaveBeenCalledWith({ where: { operacaoId: uid(5), status: { not: "CANCELADO" } }, data: { status: "CANCELADO" } });
    expect(mocks.operacaoUpdate).toHaveBeenCalledWith({ where: { id: uid(5) }, data: { status: "CANCELADA" } });
  });

  it("usa o mês da fazenda no fechamento e a mesma data nos dois estornos", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-01T02:59:00Z"));
      const periodoDaFazenda = { where: { propriedadeId_ano_mes: { propriedadeId: 1, mes: 11, ano: 2026 } } };
      mocks.operacaoFindFirst.mockResolvedValue(operacaoBase);
      mocks.transacaoFindFirst.mockResolvedValue({
        id: uid(10), seq: 10, status: "CONFIRMADA", propriedadeId: 1, operacaoId: uid(5),
        valorTotal: decimal("50"), movimentos: [], liquidacoes: [], revertidaPor: null,
      });
      mocks.movimentoEstoqueCreate.mockResolvedValue({ id: uid(31) });
      mocks.periodo.mockResolvedValueOnce({ status: "FECHADO" });

      await expect(estornarOperacao(uid(5), "Compra cancelada", { propriedadeId: 1 })).rejects.toMatchObject({ code: "PERIODO_FECHADO" });
      expect(mocks.periodo).toHaveBeenCalledWith(periodoDaFazenda);
      expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();

      await estornarOperacao(uid(5), "Compra cancelada", { propriedadeId: 1 });
      for (const gravar of [mocks.movimentoEstoqueCreate, mocks.transacaoCreate]) {
        expect(gravar).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ data: new Date("2026-11-30") }) }));
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("estorna a entrada futura no dia físico original e o financeiro no dia da ação", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-01T02:59:00Z"));
      const dataFutura = new Date("2026-12-01");
      mocks.operacaoFindFirst.mockResolvedValue({
        ...operacaoBase, movimentosEstoque: [{ ...operacaoBase.movimentosEstoque[0], data: dataFutura }],
      });
      mocks.transacaoFindFirst.mockResolvedValue({
        id: uid(10), seq: 10, status: "CONFIRMADA", propriedadeId: 1, operacaoId: uid(5),
        valorTotal: decimal("50"), movimentos: [], liquidacoes: [], revertidaPor: null,
      });
      mocks.movimentoEstoqueCreate.mockResolvedValue({ id: uid(31) });
      const periodoFuturo = { where: { propriedadeId_ano_mes: { propriedadeId: 1, mes: 12, ano: 2026 } } };
      mocks.periodo.mockResolvedValueOnce(null).mockResolvedValueOnce({ status: "FECHADO" });
      await expect(estornarOperacao(uid(5), "Entrada futura indevida", { propriedadeId: 1 })).rejects.toMatchObject({ code: "PERIODO_FECHADO" });
      expect(mocks.periodo).toHaveBeenCalledWith(periodoFuturo);
      expect(mocks.transacaoCreate).not.toHaveBeenCalled();
      expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();

      await estornarOperacao(uid(5), "Entrada futura indevida", { propriedadeId: 1 });
      expect(mocks.movimentoEstoqueCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ data: dataFutura, tipo: "SAIDA", quantidade: decimal("10"), reversaoDeId: uid(30) }),
      }));
      expect(mocks.transacaoCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ data: new Date("2026-11-30") }),
      }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("recusa cancelar uma operação já cancelada", async () => {
    mocks.operacaoFindFirst.mockResolvedValue({ ...operacaoBase, status: "CANCELADA" });
    await expect(estornarOperacao(uid(5), "Motivo qualquer", { propriedadeId: 1, usuarioId: 1 })).rejects.toMatchObject({ code: "JA_REVERTIDO" });
    expect(mocks.operacaoUpdate).not.toHaveBeenCalled();
  });

  it("propaga a falha de uma reversão sem cancelar a operação (atomicidade)", async () => {
    mocks.operacaoFindFirst.mockResolvedValue(operacaoBase);
    mocks.transacaoFindFirst.mockResolvedValue({
      id: uid(10), seq: 10, status: "CONFIRMADA", propriedadeId: 1, operacaoId: uid(5), parceiroId: null, valorTotal: decimal("50"), revertidaPor: null,
      movimentos: [{ contaId: uid(3), direcao: "SAIDA", valor: decimal("50") }], liquidacoes: [],
    });
    mocks.transacaoCreate.mockRejectedValueOnce(new Error("conexão perdida"));

    await expect(estornarOperacao(uid(5), "Compra cancelada", { propriedadeId: 1, usuarioId: 1 })).rejects.toThrow("conexão perdida");
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
    expect(mocks.compromissoUpdateMany).not.toHaveBeenCalled();
    expect(mocks.operacaoUpdate).not.toHaveBeenCalled();
  });
});

describe("simularParcelas", () => {
  it("aceita o contrato HTTP com desconto explícito e itens não elegíveis", async () => {
    const { simulacaoParcelasSchema } = await import("./schemas.js");
    const input = simulacaoParcelasSchema.parse({
      itens: [{ quantidade: 1, valorTotal: 100, elegivelDesconto: false }, { quantidade: 1, valorTotal: 100, elegivelDesconto: true }],
      descontoComercial: 10, distribuicaoDesconto: [0, 10],
      quantidadeParcelas: 2, frequencia: "MENSAL", primeiroVencimento: "2026-10-01",
    });
    const resultado = simularParcelas(input);
    expect(resultado.totalOperacao.toFixed(2)).toBe("190.00");
    expect(resultado.composicaoComercial.map(item => item.valorLiquido.toFixed(2))).toEqual(["100.00", "90.00"]);
    expect(resultado.parcelas.map(parcela => parcela.valor.toFixed(2))).toEqual(["95.00", "95.00"]);
  });
  it("em liquidação parcial, divide só o saldo restante depois do valor pago agora", () => {
    const resultado = simularParcelas({ itens: [], valorTotal: 300, valorPagoAgora: 100, quantidadeParcelas: 2, frequencia: "MENSAL", primeiroVencimento: "2026-10-01" });
    expect(resultado.saldoAPrazo.toString()).toBe("200");
    expect(resultado.parcelas.map((p) => p.valor.toString())).toEqual(["100", "100"]);
  });

  it("recusa quando o valor pago agora consome o total (saldo a prazo zero)", () => {
    expect(() => simularParcelas({ itens: [], valorTotal: 100, valorPagoAgora: 100, quantidadeParcelas: 1, frequencia: "MENSAL", primeiroVencimento: "2026-10-01" }))
      .toThrow(expect.objectContaining({ code: "VALIDACAO", campo: "valorPagoAgora" }));
  });
});

describe("resumoCancelamento (via obterOperacao)", () => {
  it.each([true, false])("protege vínculos cruzados nas transações, nas parcelas e no resumo (autorizado=%s)", async autorizado => {
    const data = new Date("2026-09-10");
    const valor = decimal("50");
    const sitio = (modoFinanceiro: "CONTAS" | "GASTOS") => ({ modoFinanceiro });
    const transacao = (id: string, modoTransacao: "CONTAS" | "GASTOS", modoConta: "CONTAS" | "GASTOS") => ({
      id, propriedadeId: modoTransacao === "CONTAS" ? 1 : 2, propriedade: sitio(modoTransacao),
      tipo: "PAGAMENTO", status: "CONFIRMADA", data, valorTotal: valor, bancoReferencia: "Sicredi", revertidaPor: null,
      movimentos: [{ id: `movimento-${id}`, contaId: `conta-${id}`, direcao: "SAIDA", valor,
        conta: { id: `conta-${id}`, nome: `Banco ${id}`, propriedadeId: modoConta === "CONTAS" ? 1 : 2, propriedade: sitio(modoConta) } }],
    });
    const transacoes = [transacao("transacao-privada", "GASTOS", "CONTAS"), transacao("conta-privada", "CONTAS", "GASTOS"), transacao("visivel", "CONTAS", "CONTAS")];
    mocks.operacaoFindFirst.mockResolvedValue({
      id: uid(9), propriedadeId: 1, propriedade: sitio("CONTAS"), parceiro: null, itens: [],
      compromissos: [{ id: uid(10), status: "LIQUIDADO", valorOriginal: valor.mul(3), itensFolha: [], liquidacoes: transacoes.map(t => ({ valor, transacao: t })) }],
      transacoes, movimentosEstoque: [], documentos: [],
    });

    const operacao = await obterOperacao(uid(9), null, autorizado);
    const movimentosVisiveis = [[], [], autorizado ? [expect.objectContaining({ contaId: "conta-visivel", conta: { id: "conta-visivel", nome: "Banco visivel", propriedadeId: 1 } })] : []];
    expect(operacao.transacoes.map(t => t.movimentos)).toEqual(movimentosVisiveis);
    expect(operacao.compromissos[0].liquidacoes.map(l => l.transacao.movimentos)).toEqual(movimentosVisiveis);
    expect(operacao.compromissos[0].valorLiquidado).toEqual(valor.mul(3));
    expect(operacao.resumoCancelamento.transacoes.map(t => t.movimentos)).toEqual(movimentosVisiveis);
    expect(operacao.resumoCancelamento.impactosPorConta.map(i => i.conta.id)).toEqual(autorizado ? ["conta-visivel"] : []);
    expect(operacao.transacoes).toEqual(transacoes.map(({ id, bancoReferencia }, i) => expect.objectContaining({ id, bancoReferencia, data, valorTotal: valor, movimentos: movimentosVisiveis[i] })));
    expect(JSON.stringify(operacao)).not.toMatch(/movimento-transacao-privada|conta-transacao-privada|Banco transacao-privada|movimento-conta-privada|conta-conta-privada|Banco conta-privada/);
  });

  it("usa a unidade e o nome reais do produto, não um literal fixo", async () => {
    mocks.operacaoFindFirst.mockResolvedValue({
      id: uid(9), propriedadeId: 1, propriedade: { modoFinanceiro: "GASTOS" }, parceiro: null, itens: [],
      compromissos: [],
      transacoes: [{ id: uid(40), tipo: "PAGAMENTO", status: "CONFIRMADA", data: new Date("2026-09-10"), valorTotal: decimal("50"), tipoRevertida: null, revertidaPor: null, movimentos: [] }],
      movimentosEstoque: [{ id: uid(31), status: "CONFIRMADO", tipo: "ENTRADA", produtoId: uid(4), quantidade: decimal("10"), reversaoDeId: null, revertidoPor: null, produto: { id: uid(4), nome: "Ração bovina", unidade: "KG" } }],
      documentos: [],
    });

    const operacao = await obterOperacao(uid(9));

    expect(operacao.modoFinanceiro).toBe("GASTOS");
    expect(operacao.resumoCancelamento.estoque).toEqual([{ id: uid(31), produtoId: uid(4), produtoNome: "Ração bovina", quantidade: decimal("10"), unidade: "kg", tipo: "ENTRADA" }]);
  });
});

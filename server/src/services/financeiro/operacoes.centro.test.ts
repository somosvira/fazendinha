import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), plano: vi.fn(), entradaValor: vi.fn(), saidaValor: vi.fn(),
  periodo: vi.fn(),
  configuracao: vi.fn(),
  parceiro: vi.fn(),
  categoria: vi.fn(),
  centro: vi.fn(),
  produto: vi.fn(),
  operacaoCreate: vi.fn(),
  operacaoFindUniqueOrThrow: vi.fn(),
  movimentoEstoqueCreate: vi.fn(),
  movimentoEstoqueFindMany: vi.fn(),
  movimentoEstoqueFindFirst: vi.fn(),
  configuracaoEstoque: vi.fn(),
  movimentoEstoqueGroupBy: vi.fn(),
  auditoriaCreate: vi.fn(),
  compromissoCreate: vi.fn(),
  transacaoCreate: vi.fn(),
}));

vi.mock("../estoque/valorizacao.js", () => ({ travarValorizacaoTx: vi.fn(), planejarSaidaTx: mocks.plano, registrarEntradaValorizadaTx: mocks.entradaValor, registrarSaidaValorizadaTx: mocks.saidaValor, registrarInversoValorizadoTx: vi.fn() }));
vi.mock("../../db.js", () => {
  const tx = {
    $queryRaw: mocks.configuracaoEstoque,
    $executeRaw: vi.fn().mockResolvedValue(0),
    periodoFinanceiro: { findUnique: mocks.periodo },
    propriedade: { findUnique: mocks.configuracao, findFirst: vi.fn().mockResolvedValue({ id: 1 }) },
    parceiro: { findFirst: mocks.parceiro },
    categoria: { findFirst: mocks.categoria },
    centroCusto: { findMany: mocks.centro, findFirst: async ({ where }: { where: { id: string } }) => ({ id: where.id, nome: "Logística", ativo: true }) },
    produto: { findMany: mocks.produto },
    operacao: { create: mocks.operacaoCreate, findUniqueOrThrow: mocks.operacaoFindUniqueOrThrow },
    movimentoEstoque: { create: mocks.movimentoEstoqueCreate, findMany: mocks.movimentoEstoqueFindMany, findFirst: mocks.movimentoEstoqueFindFirst, groupBy: mocks.movimentoEstoqueGroupBy },
    auditoriaFinanceira: { create: mocks.auditoriaCreate },
    compromissoFinanceiro: { create: mocks.compromissoCreate },
    transacaoFinanceira: { create: mocks.transacaoCreate },
  };
  mocks.transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
  return { prisma: { $transaction: mocks.transaction, propriedade: { findFirst: vi.fn().mockResolvedValue({ id: 1 }) } } };
});

import { criarOperacao } from "./operacoes.js";
import { consumirEstoqueTx } from "../pecuaria/consumo.js";
import { prisma } from "../../db.js";

// Item base de uma operação SERVICO (sem efeito de estoque) — usado nos
// testes de validação de centro por item, que não precisam de produto.
const baseServico = {
  tipo: "SERVICO" as const,
  data: new Date("2026-09-10T00:00:00Z"),
  descricao: "Serviço de manutenção",
  propriedadeId: 1,
  financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" as const },
};

function itemNaoEstocavel(parcial: Partial<Record<string, unknown>> = {}) {
  return {
    descricao: "Item", quantidade: 1, unidade: "un", valorTotal: 100, estocavel: false,
    ...parcial,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.plano.mockResolvedValue({ metodo: "FIFO_AQUISICAO_V1", parcelas: [], valorTotal: new Prisma.Decimal(30), custoUnitario: new Prisma.Decimal(6) });
  mocks.movimentoEstoqueCreate.mockResolvedValue({ id: uid(900) });
  mocks.periodo.mockResolvedValue(null);
  mocks.configuracaoEstoque.mockResolvedValue([{ modo: "POR_SITIO" }]);
  mocks.movimentoEstoqueFindFirst.mockResolvedValue(null);
  mocks.configuracao.mockResolvedValue({ modoFinanceiro: "CONTAS", bancosReferencia: [] });
  mocks.parceiro.mockResolvedValue(null);
  mocks.categoria.mockResolvedValue(null);
  mocks.centro.mockResolvedValue([]);
  mocks.produto.mockResolvedValue([]);
  // A criação em si não importa para os testes (a)-(e): o que se verifica é
  // o payload que chegou em `operacao.create`.
  mocks.operacaoCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) =>
    ({ id: 99, itens: (data.itens as { create: unknown[] }).create.map((item, indice) => ({ id: 100 + indice, ...(item as object) })) }));
  mocks.operacaoFindUniqueOrThrow.mockImplementation(async () => ({ id: 99, itens: [], compromissos: [], transacoes: [], movimentosEstoque: [], documentos: [], parceiro: null }));
  mocks.auditoriaCreate.mockResolvedValue({});
  mocks.transacaoCreate.mockResolvedValue({ id: uid(92) });
});

describe("parcela de entrada da operação em Gastos", () => {
  const parcelas = [
    { valor: 1000, dataVencimento: new Date("2026-10-10T00:00:00Z") },
    { valor: 1000, dataVencimento: new Date("2026-11-10T00:00:00Z") },
  ];
  const operacao = {
    ...baseServico, valorTotal: 3000, itens: [], parceiroId: uid(7),
    financeiro: { condicao: "PARCIAL" as const, valorPago: 1000, bancoReferencia: "Banco Minas", parcelas },
  };

  beforeEach(() => {
    mocks.configuracao.mockResolvedValue({ modoFinanceiro: "GASTOS", bancosReferencia: ["Banco Minas"] });
    mocks.parceiro.mockResolvedValue({ id: uid(7), tipo: "FORNECEDOR", papeis: [{ papel: "PRESTADOR_SERVICO" }] });
  });

  it("vincula a entrada quitada à transação no mesmo lançamento e numera as parcelas futuras", async () => {
    await criarOperacao(operacao, { origem: "direta" });
    expect(mocks.transacaoCreate.mock.calls[0][0].data).toMatchObject({ operacaoId: 99, bancoReferencia: "Banco Minas", semMovimentoConta: true });
    expect(mocks.transacaoCreate.mock.calls[0][0].data).not.toHaveProperty("movimentos");
    expect(mocks.compromissoCreate.mock.calls.map(([{ data }]) => data)).toMatchObject([
      { numeroParcela: 1, totalParcelas: 3, status: "LIQUIDADO", parcelaImediata: true, dataVencimento: baseServico.data,
        liquidacoes: { create: { transacaoId: uid(92), valor: new Prisma.Decimal(1000) } } },
      { numeroParcela: 2, totalParcelas: 3, dataVencimento: parcelas[0].dataVencimento, valorOriginal: new Prisma.Decimal(1000) },
      { numeroParcela: 3, totalParcelas: 3, dataVencimento: parcelas[1].dataVencimento, valorOriginal: new Prisma.Decimal(1000) },
    ]);
  });

  it("rejeita frações de centavo antes de gravar mesmo se a soma coincide", async () => {
    await expect(criarOperacao({ ...operacao, financeiro: { ...operacao.financeiro, parcelas: [
      { ...parcelas[0], valor: 1000.001 }, { ...parcelas[1], valor: 999.999 },
    ] } })).rejects.toMatchObject({ code: "VALIDACAO", campo: "financeiro.parcelas.0.valor" });
    expect(mocks.operacaoCreate).not.toHaveBeenCalled();
    expect(mocks.compromissoCreate).not.toHaveBeenCalled();
  });
});

describe("centro de custo efetivo do item — criarOperacao", () => {
  it("(a) item não estocável sem centro efetivo (nem próprio, nem da operação) é recusado", async () => {
    await expect(criarOperacao({
      ...baseServico,
      itens: [itemNaoEstocavel()],
    })).rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    expect(mocks.operacaoCreate).not.toHaveBeenCalled();
  });

  it("(b) centro informado no item mas inativo (não devolvido por centroCusto.findMany) é recusado", async () => {
    // O item pede o centro 5, mas o findMany (filtro ativo: true) não o devolve.
    mocks.centro.mockResolvedValue([]);
    await expect(criarOperacao({
      ...baseServico,
      itens: [itemNaoEstocavel({ centroCustoId: uid(5) })],
    })).rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    expect(mocks.operacaoCreate).not.toHaveBeenCalled();
  });

  it("(c) produto com exatamente 1 centro cadastrado: item sem centroCustoId explícito herda o id do produto e o nome vivo do centro", async () => {
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [{ centroCustoId: uid(3) }] }]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }]);
    await criarOperacao({
      ...baseServico,
      itens: [itemNaoEstocavel({ produtoId: uid(42), centroCustoId: undefined })],
    });
    expect(mocks.operacaoCreate).toHaveBeenCalledTimes(1);
    const dataArg = mocks.operacaoCreate.mock.calls[0][0].data;
    expect(dataArg.itens.create[0]).toMatchObject({ centroCustoId: uid(3), centroCustoNome: "Pecuária" });
  });

  it("(d) produto com 2 centros cadastrados: item sem centroCustoId explícito não herda nenhum (fica null)", async () => {
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [{ centroCustoId: uid(3) }, { centroCustoId: uid(4) }] }]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }, { id: uid(4), nome: "Agronomia" }]);
    // Precisa de um centro padrão na operação, já que o item não tem centro
    // próprio (não estocável exige um centro efetivo de algum lugar).
    await criarOperacao({
      ...baseServico,
      centroCustoId: uid(3),
      itens: [itemNaoEstocavel({ produtoId: uid(42), centroCustoId: undefined })],
    });
    const dataArg = mocks.operacaoCreate.mock.calls[0][0].data;
    expect(dataArg.itens.create[0]).toMatchObject({ centroCustoId: null, centroCustoNome: null });
  });

  it("(e) centroCustoId: null explícito no item ignora o centro único do produto e herda o da operação", async () => {
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [{ centroCustoId: uid(3) }] }]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }, { id: uid(7), nome: "Sede" }]);
    await criarOperacao({
      ...baseServico,
      centroCustoId: uid(7),
      itens: [itemNaoEstocavel({ produtoId: uid(42), centroCustoId: null })],
    });
    const dataArg = mocks.operacaoCreate.mock.calls[0][0].data;
    expect(dataArg.itens.create[0]).toMatchObject({ centroCustoId: null, centroCustoNome: null });
    // O item herda o centro 7 da operação nos relatórios (centroEfetivo), mas
    // o registro do item em si fica com null — quem resolve o efetivo é quem lê.
    expect(dataArg.centroCustoId).toBe(uid(7));
  });

  it("(f) movimentoEstoque.create recebe o centro efetivo (item, senão o da operação)", async () => {
    mocks.produto.mockResolvedValue([
      { id: uid(42), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [{ centroCustoId: uid(3) }] },
      { id: uid(43), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [] },
    ]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }, { id: uid(7), nome: "Sede" }]);
    await criarOperacao({
      tipo: "COMPRA_ESTOQUE",
      data: new Date("2026-09-10T00:00:00Z"),
      descricao: "Compra de insumos",
      propriedadeId: 1,
      centroCustoId: uid(7),
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      itens: [
        // Item com centro próprio (via produto de 1 centro): usa o do item.
        { descricao: "Ração", quantidade: 10, unidade: "sc", valorTotal: 500, estocavel: true, produtoId: uid(42) },
        // Item sem centro próprio (produto sem centro cadastrado): usa o da operação.
        { descricao: "Sal mineral", quantidade: 5, unidade: "sc", valorTotal: 200, estocavel: true, produtoId: uid(43) },
      ],
    });
    expect(mocks.movimentoEstoqueCreate).toHaveBeenCalledTimes(2);
    const centrosUsados = mocks.movimentoEstoqueCreate.mock.calls.map((call) => call[0].data.centroCustoId);
    expect(centrosUsados).toEqual([uid(3), uid(7)]);
  });
});

describe("custo da SAIDA de venda — criarOperacao", () => {
  it("recusa unidade divergente antes de gravar estoque e lote", async () => {
    mocks.produto.mockResolvedValue([{ id: uid(42), ativo: true, unidade: "ML", categoriaId: null, centrosCusto: [] }]);
    await expect(criarOperacao({
      tipo: "COMPRA_ESTOQUE", data: new Date("2026-09-10T00:00:00Z"), descricao: "Compra", propriedadeId: 1,
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      itens: [{ descricao: "Medicamento", quantidade: 1, unidade: "L", valorTotal: 70, produtoId: uid(42), estocavel: true }],
    })).rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.unidade" });
    expect(mocks.operacaoCreate).not.toHaveBeenCalled();
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
  });
  it("VENDA baixa o estoque pelo custo médio do sítio, não pelo preço de venda", async () => {
    const { Prisma } = await import("@prisma/client");
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [{ centroCustoId: uid(3) }] }]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }]);
    // Duas consultas distintas: "tem estoque no sítio" (sem _sum) e a base do
    // custo médio agregada no banco (compras 10×5 + 10×7 → 20 / R$ 120).
    mocks.movimentoEstoqueGroupBy.mockImplementation(async (args: { _sum?: unknown }) => args._sum
      ? [{ produtoId: uid(42), _sum: { quantidade: new Prisma.Decimal(20), valorTotal: new Prisma.Decimal(120) } }]
      : [{ produtoId: uid(42) }]);
    await criarOperacao({
      tipo: "VENDA", data: new Date("2026-09-10T00:00:00Z"), descricao: "Venda de ração", propriedadeId: 1,
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      itens: [{ descricao: "Ração", quantidade: 5, unidade: "sc", valorTotal: 100, estocavel: true, produtoId: uid(42) }],
    });
    const dados = mocks.movimentoEstoqueCreate.mock.calls[0][0].data;
    expect(dados.tipo).toBe("SAIDA");
    expect(Number(dados.custoUnitario)).toBe(6);
    expect(Number(dados.valorTotal)).toBe(30);
  });

  it("COMPRA_ESTOQUE segue valorizando a ENTRADA pelo item", async () => {
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [{ centroCustoId: uid(3) }] }]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }]);
    await criarOperacao({
      tipo: "COMPRA_ESTOQUE", data: new Date("2026-09-10T00:00:00Z"), descricao: "Compra", propriedadeId: 1,
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      itens: [{ descricao: "Ração", quantidade: 10, unidade: "sc", valorTotal: 70, estocavel: true, produtoId: uid(42) }],
    });
    const dados = mocks.movimentoEstoqueCreate.mock.calls[0][0].data;
    expect(Number(dados.custoUnitario)).toBe(7);
    expect(Number(dados.valorTotal)).toBe(70);
    expect(mocks.movimentoEstoqueFindMany).not.toHaveBeenCalled();
    expect(mocks.movimentoEstoqueGroupBy).not.toHaveBeenCalled();
  });
});

describe("VENDA/DEVOLUCAO só retiram do estoque produto que teve entrada no sítio — criarOperacao", () => {
  const venda = (itens: unknown[], extra: Record<string, unknown> = {}) => criarOperacao({
    tipo: "VENDA", data: new Date("2026-09-10T00:00:00Z"), descricao: "Venda", propriedadeId: 1,
    financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" }, itens, ...extra,
  } as never);

  beforeEach(() => {
    // Produto 42 teve entrada no sítio; 43 nunca teve.
    mocks.produto.mockResolvedValue([
      { id: uid(42), unidade: "SC", ativo: true, categoriaId: null, centrosCusto: [] },
      { id: uid(43), unidade: "UN", ativo: true, categoriaId: null, centrosCusto: [] },
    ]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }]);
    mocks.movimentoEstoqueGroupBy.mockImplementation(async (args: { _sum?: unknown; where: { produtoId: { in: string[] } } }) =>
      args._sum ? [] : args.where.produtoId.in.filter((id) => id === uid(42)).map((produtoId) => ({ produtoId })));
  });

  it("consulta o estoque de todos os produtos em lote, uma vez, no escopo do sítio", async () => {
    await venda([
      { descricao: "Ração", quantidade: 1, unidade: "sc", valorTotal: 10, produtoId: uid(42) },
      { descricao: "Bezerro", quantidade: 1, unidade: "un", valorTotal: 10, produtoId: uid(43), centroCustoId: uid(3) },
    ]);
    const temEstoque = mocks.movimentoEstoqueGroupBy.mock.calls.filter(([args]) => !args._sum);
    expect(temEstoque).toHaveLength(1);
    expect(temEstoque[0][0].where).toMatchObject({ produtoId: { in: [uid(42), uid(43)] }, status: "CONFIRMADO", reversaoDeId: null });
  });

  it("venda de produto com entrada no sítio gera SAIDA", async () => {
    await venda([{ descricao: "Ração", quantidade: 2, unidade: "sc", valorTotal: 50, produtoId: uid(42) }]);
    expect(mocks.movimentoEstoqueCreate).toHaveBeenCalledTimes(1);
    expect(mocks.movimentoEstoqueCreate.mock.calls[0][0].data).toMatchObject({ produtoId: uid(42), tipo: "SAIDA" });
    expect(mocks.operacaoCreate.mock.calls[0][0].data.itens.create[0].estocavel).toBe(true);
  });

  it("venda de produto sem entrada no sítio não movimenta estoque e exige centro de custo", async () => {
    await expect(venda([{ descricao: "Bezerro", quantidade: 1, unidade: "un", valorTotal: 900, produtoId: uid(43) }]))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    expect(mocks.operacaoCreate).not.toHaveBeenCalled();

    await venda([{ descricao: "Bezerro", quantidade: 1, unidade: "un", valorTotal: 900, produtoId: uid(43) }], { centroCustoId: uid(3) });
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
    expect(mocks.operacaoCreate.mock.calls[0][0].data.itens.create[0]).toMatchObject({ produtoId: uid(43), estocavel: false });
  });

  it("mesmo com estocavel: true do cliente, produto sem entrada no sítio não gera SAIDA", async () => {
    await venda([{ descricao: "Bezerro", quantidade: 1, unidade: "un", valorTotal: 900, produtoId: uid(43), estocavel: true, centroCustoId: uid(3) }]);
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
  });

  it("DEVOLUCAO segue a mesma regra", async () => {
    await criarOperacao({
      tipo: "DEVOLUCAO", data: new Date("2026-09-10T00:00:00Z"), descricao: "Devolução", propriedadeId: 1, centroCustoId: uid(3),
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      itens: [
        { descricao: "Ração", quantidade: 1, unidade: "sc", valorTotal: 10, produtoId: uid(42) },
        { descricao: "Outro", quantidade: 1, unidade: "un", valorTotal: 10, produtoId: uid(43) },
      ],
    } as never);
    expect(mocks.movimentoEstoqueCreate).toHaveBeenCalledTimes(1);
    expect(mocks.movimentoEstoqueCreate.mock.calls[0][0].data).toMatchObject({ produtoId: uid(42), tipo: "SAIDA", origem: "DEVOLUCAO" });
  });

  it("venda sem produto (leite em texto livre) continua válida com centro de custo, sem movimento", async () => {
    mocks.produto.mockResolvedValue([]);
    await venda([{ descricao: "Leite — quinzena", quantidade: 3000, unidade: "L", valorTotal: 7500, centroCustoId: uid(3) }]);
    expect(mocks.operacaoCreate).toHaveBeenCalledTimes(1);
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
    expect(mocks.movimentoEstoqueGroupBy).not.toHaveBeenCalled(); // nada a consultar
  });

  it("tipos que põem no estoque não consultam o estoque prévio (compra de produto novo entra)", async () => {
    await criarOperacao({
      tipo: "COMPRA_ESTOQUE", data: new Date("2026-09-10T00:00:00Z"), descricao: "Compra", propriedadeId: 1,
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      itens: [{ descricao: "Outro", quantidade: 1, unidade: "un", valorTotal: 10, produtoId: uid(43) }],
    } as never);
    expect(mocks.movimentoEstoqueGroupBy).not.toHaveBeenCalled();
    expect(mocks.movimentoEstoqueCreate.mock.calls[0][0].data).toMatchObject({ produtoId: uid(43), tipo: "ENTRADA" });
  });
});

describe("composição comercial da compra", () => {
  it("material 300 e logística 30 criam entrada física de 300 e obrigação de 330", async () => {
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "UN", ativo: true, categoriaId: null, centrosCusto: [] }]);
    mocks.centro.mockResolvedValue([{ id: uid(3), nome: "Pecuária" }]);
    mocks.categoria.mockResolvedValue({ id: uid(8), nome: "Frete", classificacao: "CUSTEIO" });
    await criarOperacao({ tipo: "COMPRA_ESTOQUE", data: new Date("2026-10-01"), propriedadeId: 1, descricao: "Material e logística", centroCustoId: uid(3),
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" }, itens: [{ produtoId: uid(42), descricao: "Material", quantidade: 10, unidade: "un", valorTotal: 300, estocavel: true }],
      logistica: { valor: 30, descricao: "Entrega do fornecedor", categoriaId: uid(8) } });
    const operacao = mocks.operacaoCreate.mock.calls[0][0].data;
    expect(operacao.valorTotal.toString()).toBe("330");
    expect(operacao.itens.create.map((i: {valorTotal: Prisma.Decimal}) => i.valorTotal.toString())).toEqual(["300","30"]);
    expect(mocks.movimentoEstoqueCreate).toHaveBeenCalledTimes(1);
    expect(mocks.movimentoEstoqueCreate.mock.calls[0][0].data.valorTotal.toString()).toBe("300");
  });
  it("desconto comercial proporcional reduz itens antes de valorar, sem preço negativo", async () => {
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "UN", ativo: true, categoriaId: null, centrosCusto: [] }]);
    const input = { tipo: "COMPRA_ESTOQUE" as const, data: new Date("2026-10-01"), propriedadeId: 1, descricao: "Material com desconto", descontoComercial: 30,
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" as const }, itens: [100,200].map(valorTotal => ({ produtoId: uid(42), descricao: "Material", quantidade: 1, unidade: "un", valorTotal, estocavel: true })) };
    await criarOperacao(input);
    expect(mocks.operacaoCreate.mock.calls[0][0].data.valorTotal.toString()).toBe("270");
    expect(mocks.movimentoEstoqueCreate.mock.calls.map(([a]) => a.data.valorTotal.toString())).toEqual(["90","180"]);
    await expect(criarOperacao({...input,descontoComercial:301})).rejects.toMatchObject({code:"VALIDACAO"});
  });
  it("a rota alternativa financeira não pode reprecificar ajustes", async () => {
    await expect(criarOperacao({ ...baseServico, tipo: "AJUSTE_ESTOQUE", itens: [] })).rejects.toMatchObject({code:"VALIDACAO",campo:"tipo"});
    expect(mocks.operacaoCreate).not.toHaveBeenCalled();
  });
});

describe("estoque físico integrado às operações", () => {
  it.each(["SANIDADE", "REPRODUCAO", "NUTRICAO"] as const)(
    "compra no sítio A abastece %s no sítio B sem nova operação financeira",
    async origem => {
      mocks.configuracaoEstoque.mockResolvedValue([{ modo: "UNICO" }]);
      const produto = { id: uid(42), unidade: "ML", ativo: true, rastrearPartidas: false, centrosCusto: [] };
      mocks.produto.mockResolvedValue([produto]);
      const quantidadeCompra = new Prisma.Decimal(50);
      mocks.movimentoEstoqueCreate.mockResolvedValueOnce({ id: "compra" }).mockResolvedValueOnce({ id: "consumo" });
      await criarOperacao({
        ...baseServico, tipo: "COMPRA_ESTOQUE", propriedadeId: 1,
        itens: [{ produtoId: produto.id, descricao: "Insumo", quantidade: 50, valorTotal: 300, unidade: "mL", estocavel: true }],
      });
      const [{ data: compra }] = mocks.movimentoEstoqueCreate.mock.calls[0];
      expect(compra).toMatchObject({ produtoId: produto.id, propriedadeId: 1, tipo: "ENTRADA", quantidade: quantidadeCompra });
      mocks.movimentoEstoqueFindMany.mockImplementation(async ({ where }) =>
        where.estoqueUnico || where.propriedadeId === compra.propriedadeId ? [compra] : []);

      const consumo = await prisma.$transaction(tx => consumirEstoqueTx(tx, {
        produto, propriedadeId: 2, data: baseServico.data, quantidade: new Prisma.Decimal(5), origem,
        campoQuantidade: "quantidade", observacao: "Consumo no sítio B", usuarioId: null,
      }));

      expect(consumo).toMatchObject({ movimentoEstoqueId: "consumo", valorProdutoAtribuido: new Prisma.Decimal(30) });
      expect(mocks.movimentoEstoqueCreate.mock.calls[1][0].data).toMatchObject({
        propriedadeId: 2, origem, tipo: "SAIDA", quantidade: new Prisma.Decimal(5), valorTotal: new Prisma.Decimal(30),
      });
      expect(mocks.operacaoCreate).toHaveBeenCalledOnce();
      expect(mocks.transacaoCreate).not.toHaveBeenCalled();
    },
  );

  it("reconhece a entrada em outro sítio para valorar uma venda no estoque único", async () => {
    mocks.configuracaoEstoque.mockResolvedValue([{ modo: "UNICO" }]);
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "KG", ativo: true, rastrearPartidas: false, centrosCusto: [] }]);
    mocks.movimentoEstoqueGroupBy.mockResolvedValue([{ produtoId: uid(42) }]);
    await criarOperacao({
      ...baseServico, tipo: "VENDA", propriedadeId: 2,
      itens: [{ produtoId: uid(42), descricao: "Insumo comprado no sítio A", quantidade: 5, valorTotal: 70, unidade: "kg", estocavel: true }],
    });

    expect(mocks.movimentoEstoqueGroupBy).toHaveBeenCalledWith({ by: ["produtoId"], where: expect.objectContaining({
      produtoId: { in: [uid(42)] },
      AND: expect.arrayContaining([{ estoqueUnico: true }]),
    }) });
    expect(mocks.movimentoEstoqueCreate.mock.calls[0][0].data).toMatchObject({
      propriedadeId: 2, tipo: "SAIDA", quantidade: new Prisma.Decimal(5), valorTotal: new Prisma.Decimal(30),
    });
  });

  it("reserva a venda de produto de leite V5 ao fluxo com origens específicas em estoque único", async () => {
    mocks.configuracaoEstoque.mockResolvedValue([{ modo: "UNICO" }]);
    mocks.produto.mockResolvedValue([{ id: uid(42), unidade: "L", ativo: true, rastrearPartidas: false, centrosCusto: [] }]);
    mocks.movimentoEstoqueFindFirst.mockResolvedValue({ produtoId: uid(42) });

    await expect(criarOperacao({
      ...baseServico, tipo: "VENDA", propriedadeId: 2,
      itens: [{ produtoId: uid(42), descricao: "Leite V5", quantidade: 7, valorTotal: 14, unidade: "L", estocavel: true }],
    })).rejects.toMatchObject({ code: "CONFLITO", campo: "itens.0.produtoId" });

    expect(mocks.movimentoEstoqueFindFirst).toHaveBeenCalledWith({
      where: { produtoId: { in: [uid(42)] }, metodoValorizacao: "LEITE_FIFO_V1" }, select: { produtoId: true },
    });
    expect(mocks.operacaoCreate).not.toHaveBeenCalled();
    expect(mocks.movimentoEstoqueCreate).not.toHaveBeenCalled();
  });
});

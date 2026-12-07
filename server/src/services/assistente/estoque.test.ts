import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ listarSaldos: vi.fn(), listarMovimentos: vi.fn(), produtos: vi.fn(), consumo: vi.fn(), totais: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: { produto: { findMany: mocks.produtos } } }));
vi.mock("../estoque/estoque.js", () => ({ listarSaldos: mocks.listarSaldos, listarMovimentos: mocks.listarMovimentos, consumoPorProduto: mocks.consumo, totaisMovimentosPorProduto: mocks.totais }));
import { ferramentaEstoque } from "./estoque.js";
import type { ContextoAssistente } from "./tipos.js";

const usuario = { id: 2, nome: "Fixture", email: "fixture@example.test", papel: "membro", status: "ATIVO", dono: false, flags: ["verValores"], areas: ["financeiro"], abas: [] } as ContextoAssistente["usuario"];
const ctx: ContextoAssistente = { canal: "app", usuario, propriedadeId: 3, nomeEscopo: "Sítio Boa Vista", agora: new Date("2026-12-07T15:00:00Z") };
const saldo = (nome: string, saldo: number, extra: Partial<Record<string, unknown>> = {}) => ({ produtoId: nome, nome, unidade: "KG", saldo, valor: saldo * 2, minimoEstoque: null, abaixoMinimo: false, ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listarSaldos.mockResolvedValue([
    saldo("Ração Engorda", 500, { minimoEstoque: 800, abaixoMinimo: true }),
    saldo("Sal mineral", 30, { minimoEstoque: 100, abaixoMinimo: true }),
    saldo("Ivermectina", 2, { unidade: "L" }),
    saldo("Milho", 0),
  ]);
});

describe("consultar_estoque", () => {
  it("acha o produto pelo nome sem acento e mostra o mínimo", async () => {
    const r = await ferramentaEstoque.executar({ visao: "saldo", produto: "racao", inicio: null, fim: null }, ctx);
    expect(r.dados?.titulo).toBe("Ração Engorda");
    expect(r.dados?.numeros[0]).toMatchObject({ rotulo: "Saldo", valor: "500 kg", detalhe: "mínimo 800 kg · abaixo do mínimo" });
    expect(r.dados?.numeros[1]).toMatchObject({ rotulo: "Valor em estoque", valor: "R$ 1.000,00" });
    expect(mocks.listarSaldos).toHaveBeenCalledWith({ propriedadeId: 3, materialGeneticoVisivel: false });
  });

  it("sem permissão de ver valores, não mostra custo", async () => {
    const r = await ferramentaEstoque.executar({ visao: "saldo", produto: null, inicio: null, fim: null }, { ...ctx, usuario: { ...usuario, flags: [] } });
    expect(r.dados?.numeros.map((n) => n.rotulo)).toEqual(["Produtos com saldo"]);
    expect(r.dados?.tabela?.colunas.map((c) => c.titulo)).toEqual(["Produto", "Saldo"]);
    expect(r.resposta).not.toContain("R$");
    // Produto zerado fica de fora da lista geral.
    expect(r.dados?.tabela?.linhas).toHaveLength(3);
  });

  it("lista abaixo do mínimo do mais crítico ao menos crítico", async () => {
    const r = await ferramentaEstoque.executar({ visao: "abaixo_minimo", produto: null, inicio: null, fim: null }, ctx);
    expect(r.dados?.numeros[0].valor).toBe("2");
    expect(r.dados?.tabela?.linhas.map((l) => l.celulas[0])).toEqual(["Sal mineral", "Ração Engorda"]);
  });

  it("movimentos do mês atual com unidade, sentido e origem", async () => {
    mocks.listarMovimentos.mockResolvedValue({ total: 2, itens: [
      { produtoId: "p1", produto: "Ração Engorda", tipo: "ENTRADA", origem: "COMPRA", reversaoDeId: null, data: "2026-12-05", quantidade: 1000, valorTotal: 2000 },
      { produtoId: "p1", produto: "Ração Engorda", tipo: "SAIDA", origem: "NUTRICAO", reversaoDeId: null, data: "2026-12-06", quantidade: 40, valorTotal: -80 },
    ] });
    mocks.produtos.mockResolvedValue([{ id: "p1", nome: "Ração Engorda", unidade: "KG" }]);
    mocks.totais.mockResolvedValue([
      { produtoId: "p1", tipo: "ENTRADA", _sum: { quantidade: { toNumber: () => 1000 } }, _count: { _all: 1 } },
      { produtoId: "p1", tipo: "SAIDA", _sum: { quantidade: { toNumber: () => 40 } }, _count: { _all: 1 } },
    ]);
    const r = await ferramentaEstoque.executar({ visao: "movimentos", produto: "ração", inicio: null, fim: null }, ctx);
    expect(mocks.listarMovimentos).toHaveBeenCalledWith(expect.objectContaining({ q: "ração", de: "2026-12-01", ate: "2026-12-31", propriedadeId: 3, vinculosVisiveis: { pecuaria: false } }));
    expect(r.dados?.tabela?.linhas[0].celulas).toEqual(["05/12", "Ração Engorda · entrada (compra)", "+1.000 kg", "R$ 2.000,00"]);
    expect(r.dados?.tabela?.linhas[1].celulas).toEqual(["06/12", "Ração Engorda · saída (nutrição)", "−40 kg", "R$ 80,00"]);
    expect(mocks.totais).toHaveBeenCalledWith({ propriedadeId: 3, q: "ração", de: "2026-12-01", ate: "2026-12-31" });
    expect(r.resposta).toContain("Ração Engorda: entradas 1.000 kg (1), saídas 40 kg (1)");
  });

  it("previsão de um produto: saldo ÷ consumo médio dos últimos 30 dias", async () => {
    mocks.consumo.mockResolvedValue(new Map([["Ração Engorda", { consumo: 600, primeiroMovimento: "2026-01-10" }]]));
    const r = await ferramentaEstoque.executar({ visao: "previsao", produto: "ração", inicio: null, fim: null }, ctx);
    expect(mocks.consumo).toHaveBeenCalledWith({ propriedadeId: 3, produtoIds: ["Ração Engorda"], de: "2026-11-08" });
    expect(r.dados?.numeros).toEqual([
      expect.objectContaining({ rotulo: "Deve acabar", valor: "em 25 dias", detalhe: "por volta de 01/01/2027", destaque: true }),
      expect.objectContaining({ rotulo: "Saldo atual", valor: "500 kg", detalhe: "abaixo do mínimo" }),
      expect.objectContaining({ rotulo: "Consumo médio", valor: "20 kg por dia" }),
    ]);
    expect(r.resposta).toContain("deve acabar em 25 dias");
  });

  it("previsão de produto novo usa os dias desde o primeiro movimento; sem saída não prevê", async () => {
    mocks.consumo.mockResolvedValue(new Map([
      ["Sal mineral", { consumo: 10, primeiroMovimento: "2026-12-03" }],
      ["Ivermectina", { consumo: 0, primeiroMovimento: "2026-01-01" }],
    ]));
    const sal = await ferramentaEstoque.executar({ visao: "previsao", produto: "sal", inicio: null, fim: null }, ctx);
    // 10 kg em 5 dias (03 a 07/12) = 2 kg/dia; 30 kg duram 15 dias.
    expect(sal.dados?.numeros[0]).toMatchObject({ valor: "em 15 dias", detalhe: "por volta de 22/12/2026" });
    const iver = await ferramentaEstoque.executar({ visao: "previsao", produto: "iver", inicio: null, fim: null }, ctx);
    expect(iver.dados?.numeros.map((n) => n.rotulo)).toEqual(["Saldo atual"]);
    expect(iver.dados?.leitura).toContain("Não houve saída");
  });

  it("previsão longa aparece em meses ou anos", async () => {
    mocks.consumo.mockResolvedValue(new Map([["Ração Engorda", { consumo: 60, primeiroMovimento: "2026-01-01" }]]));
    const meses = await ferramentaEstoque.executar({ visao: "previsao", produto: "ração", inicio: null, fim: null }, ctx);
    expect(meses.dados?.numeros[0]).toMatchObject({ valor: "em cerca de 8 meses", detalhe: "por volta de 14/08/2027" });
    mocks.consumo.mockResolvedValue(new Map([["Ração Engorda", { consumo: 3, primeiroMovimento: "2026-01-01" }]]));
    const anos = await ferramentaEstoque.executar({ visao: "previsao", produto: "ração", inicio: null, fim: null }, ctx);
    expect(anos.dados?.numeros[0].valor).toBe("em mais de 13 anos");
  });

  it("previsão geral ordena do que acaba primeiro e deixa de fora quem não teve saída", async () => {
    mocks.consumo.mockResolvedValue(new Map([
      ["Ração Engorda", { consumo: 600, primeiroMovimento: "2026-01-01" }],
      ["Sal mineral", { consumo: 300, primeiroMovimento: "2026-01-01" }],
      ["Ivermectina", { consumo: 0, primeiroMovimento: "2026-01-01" }],
    ]));
    const r = await ferramentaEstoque.executar({ visao: "previsao", produto: null, inicio: null, fim: null }, ctx);
    // Milho (saldo 0) nem entra na conta.
    expect(mocks.consumo).toHaveBeenCalledWith(expect.objectContaining({ produtoIds: ["Ração Engorda", "Sal mineral", "Ivermectina"] }));
    expect(r.dados?.numeros[0]).toMatchObject({ rotulo: "Acabam em até 30 dias", valor: "2" });
    expect(r.dados?.tabela?.linhas.map((l) => l.celulas)).toEqual([
      ["Sal mineral", "em 3 dias · 10/12", "30 kg"],
      ["Ração Engorda", "em 25 dias · 01/01", "500 kg"],
    ]);
    expect(r.dados?.tabela?.linhas[0].atraso).toBe(true);
    expect(r.dados?.tabela?.nota).toContain("1 produto sem saída");
  });

  it("quem não tem Financeiro nem Pecuária recebe acesso negado", async () => {
    const r = await ferramentaEstoque.executar({ visao: "saldo", produto: null, inicio: null, fim: null }, { ...ctx, usuario: { ...usuario, areas: [] } });
    expect(r.modo).toBe("acesso_negado");
    expect(mocks.listarSaldos).not.toHaveBeenCalled();
  });

  it("rejeita argumentos fora do schema", async () => {
    await expect(ferramentaEstoque.executar({ visao: "saldo", produto: null, inicio: null, fim: null, sitio: 9 }, ctx)).rejects.toThrow();
  });
});

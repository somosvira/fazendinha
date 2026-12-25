import { Prisma } from "@prisma/client";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../lib/uid.fixture.js";
import { exigeQualquerArea } from "../middleware/permissao.js";
import { estoqueRouter } from "./estoque.js";

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  materialGenetico: { findUnique: vi.fn() },
  movimentoEstoque: { groupBy: vi.fn(), aggregate: vi.fn() },
  produto: { findUnique: vi.fn() },
  propriedade: { findMany: vi.fn() },
}));
vi.mock("../db.js", () => ({ prisma: db }));
vi.mock("../services/estoque/configuracao.js", async original => ({
  ...await original<typeof import("../services/estoque/configuracao.js")>(),
  modoEstoque: async () => "UNICO",
}));
vi.mock("../services/estoque/partidas.js", async original => ({
  ...await original<typeof import("../services/estoque/partidas.js")>(),
  listarPartidas: async () => [],
}));

const produtoId = uid(1);
const materialId = uid(2);
const produto = { id: produtoId, nome: "Dose em estoque", unidade: "DOSE", usoGenetico: true, materialGenetico: { id: materialId }, fornecedores: [], centrosCusto: [] };
const holandesa = { id: uid(3), nome: "Holandesa", sigla: "HO" };
const gir = { id: uid(4), nome: "Gir", sigla: "GI" };
const touroExterno = { nome: "Touro da central", composicao: [{ raca: holandesa, fracao64: 64 }] };
const doadora = {
  id: uid(5), nome: "Aurora", brinco: "125", localizacoes: [{ propriedadeId: 3 }],
  composicao: [{ raca: gir, fracao64: 48 }, { raca: holandesa, fracao64: 16 }],
};
const material = { tipo: "EMBRIAO", touro: null, touroExterno, doadora, doadoraExterna: null };

function detalhe(area: "financeiro" | "pecuaria", propriedadeId?: number) {
  const app = new Hono().use("*", async (c, next) => {
    c.set("usuario" as never, { id: 7, papel: "OPERADOR", areas: [area], flags: [], dono: false } as never);
    await next();
  }).use("/estoque/*", exigeQualquerArea(["financeiro", "pecuaria"])).route("/", estoqueRouter);
  return app.request(`/estoque/produtos/${produtoId}`, {
    headers: propriedadeId == null ? {} : { "X-Propriedade-Id": String(propriedadeId) },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.$queryRaw.mockResolvedValue([]);
  db.produto.findUnique.mockResolvedValue(produto);
  db.movimentoEstoque.groupBy.mockResolvedValue([]);
  db.movimentoEstoque.aggregate.mockResolvedValue({ _sum: { quantidade: null } });
  db.materialGenetico.findUnique.mockResolvedValue(material);
  db.propriedade.findMany.mockResolvedValue([{ id: 3 }, { id: 4 }]);
});

afterEach(() => vi.useRealTimers());

it("retorna consumo agregado no estoque compartilhado nas 30 datas locais, incluindo hoje", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
  db.movimentoEstoque.groupBy.mockResolvedValue([
    { produtoId, propriedadeId: 3, tipo: "ENTRADA", _sum: { quantidade: new Prisma.Decimal(120) }, _max: { data: new Date("2026-10-01") } },
    { produtoId, propriedadeId: 4, tipo: "SAIDA", _sum: { quantidade: new Prisma.Decimal(102) }, _max: { data: new Date("2026-12-12") } },
  ]);
  db.movimentoEstoque.aggregate.mockResolvedValue({ _sum: { quantidade: new Prisma.Decimal("101.125") } });

  const resposta = await detalhe("financeiro", 3);
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toMatchObject({ saldo: "18", temMovimentacao: true, consumoOperacional30Dias: 101.125 });
  expect(db.movimentoEstoque.groupBy).toHaveBeenCalledWith({
    by: ["produtoId", "propriedadeId", "tipo"],
    where: { produtoId: { in: [produtoId] }, estoqueUnico: true, status: { in: ["CONFIRMADO", "REVERTIDO"] }, data: { lte: new Date("2026-12-12") } },
    _sum: { quantidade: true }, _max: { data: true },
  });
  expect(db.movimentoEstoque.aggregate).toHaveBeenCalledWith({
    where: {
      produtoId,
      tipo: "SAIDA",
      status: "CONFIRMADO",
      reversaoDeId: null,
      data: { gte: new Date("2026-11-13"), lte: new Date("2026-12-12") },
      origem: { in: ["APLICACAO", "SANIDADE", "REPRODUCAO", "NUTRICAO", "RETIRADA_CAIXA", "CONSUMO_DIRETO"] },
      AND: [{ estoqueUnico: true }, { OR: [{ operacaoId: null }, { operacao: { tipo: { not: "VENDA" } } }] }],
    },
    _sum: { quantidade: true },
  });
});

describe("Genética no GET /estoque/produtos/:id", () => {
  it("preserva o detalhe de estoque e não consulta o material para quem só tem Financeiro", async () => {
    const resposta = await detalhe("financeiro", 3);
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ id: produtoId, materialGeneticoId: null, genetica: null, saldo: "0" });
    expect(db.materialGenetico.findUnique).not.toHaveBeenCalled();
  });

  it("devolve apenas o touro no sêmen", async () => {
    db.materialGenetico.findUnique.mockResolvedValue({ ...material, tipo: "SEMEN", doadora: null });
    const resposta = await detalhe("pecuaria", 3);
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).genetica).toEqual({ tipo: "SEMEN", touro: { animalId: null, nome: "Touro da central", brinco: null } });
  });

  it("prevê a composição racial do embrião com genitores internos e externos", async () => {
    const resposta = await detalhe("pecuaria", 3);
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).genetica).toEqual({
      tipo: "EMBRIAO",
      touro: { animalId: null, nome: "Touro da central", brinco: null },
      doadora: { animalId: doadora.id, nome: "Aurora", brinco: "125" },
      composicao: [{ racaId: holandesa.id, nome: "Holandesa", sigla: "HO", fracao64: 40 }, { racaId: gir.id, nome: "Gir", sigla: "GI", fracao64: 24 }],
    });
  });

  it("preserva raças distintas com a mesma sigla", async () => {
    const outraHolandesa = { id: uid(6), nome: "Holandesa vermelha", sigla: "HO" };
    db.materialGenetico.findUnique.mockResolvedValue({
      ...material, doadora: { ...doadora, composicao: [{ raca: outraHolandesa, fracao64: 64 }] },
    });
    const resposta = await detalhe("pecuaria", 3);
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).genetica.composicao).toEqual(expect.arrayContaining([
      { racaId: outraHolandesa.id, nome: outraHolandesa.nome, sigla: "HO", fracao64: 32 },
      { racaId: holandesa.id, nome: holandesa.nome, sigla: "HO", fracao64: 32 },
    ]));
  });

  it("oculta a doadora de outro sítio e a composição derivada mesmo em estoque único", async () => {
    const resposta = await detalhe("pecuaria", 4);
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).genetica).toEqual({
      tipo: "EMBRIAO", touro: { animalId: null, nome: "Touro da central", brinco: null }, doadora: null,
    });
  });

  it("respeita a leitura consolidada de Pecuária", async () => {
    const resposta = await detalhe("pecuaria");
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).genetica).toMatchObject({ doadora: { animalId: doadora.id }, composicao: expect.any(Array) });
  });

  it("não consulta a Pecuária para produto sem material vinculado", async () => {
    db.produto.findUnique.mockResolvedValue({ ...produto, materialGenetico: null });
    const resposta = await detalhe("pecuaria", 3);
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ materialGeneticoId: null, genetica: null });
    expect(db.materialGenetico.findUnique).not.toHaveBeenCalled();
  });
});

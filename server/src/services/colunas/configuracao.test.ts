import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({
  configuracaoColunasTabela: { findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: banco }));

import { configuracaoColunasSchema, listarConfiguracoesColunas, restaurarConfiguracaoColunas, salvarConfiguracaoColunas, tabelaColunasValida } from "./configuracao.js";

const alteradoEm = new Date("2026-12-21T13:42:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("configuracaoColunasSchema", () => {
  it("aceita lista válida", () => {
    expect(configuracaoColunasSchema.safeParse({ colunas: ["brinco", "lote"] }).success).toBe(true);
  });

  it("recusa lista vazia, repetida, chave inválida e campo extra", () => {
    for (const entrada of [{ colunas: [] }, { colunas: ["lote", "lote"] }, { colunas: ["a b"] }, { colunas: ["a"], x: 1 }, { colunas: Array.from({ length: 41 }, (_, i) => `c${i}`) }]) {
      expect(configuracaoColunasSchema.safeParse(entrada).success).toBe(false);
    }
  });
});

it("tabelaColunasValida aceita só identificadores modulo.tabela", () => {
  expect(tabelaColunasValida("rebanho.animais")).toBe(true);
  expect(tabelaColunasValida("reproducao.manejo")).toBe(true);
  for (const invalida of ["Rebanho", "rebanho", "a.b.c", "", "rebanho.animais;drop"]) expect(tabelaColunasValida(invalida)).toBe(false);
});

it("salvar faz upsert com autor e devolve alteradoEm em ISO", async () => {
  banco.configuracaoColunasTabela.upsert.mockResolvedValue({ tabela: "rebanho.animais", colunas: ["brinco", "idade"], alteradoPorId: 1, alteradoPorNome: "Rafael", alteradoEm });
  const dto = await salvarConfiguracaoColunas("rebanho.animais", ["brinco", "idade"], { id: 1, nome: "Rafael" });
  expect(banco.configuracaoColunasTabela.upsert).toHaveBeenCalledWith({
    where: { tabela: "rebanho.animais" },
    create: { tabela: "rebanho.animais", colunas: ["brinco", "idade"], alteradoPorId: 1, alteradoPorNome: "Rafael" },
    update: { colunas: ["brinco", "idade"], alteradoPorId: 1, alteradoPorNome: "Rafael" },
  });
  expect(dto).toEqual({ tabela: "rebanho.animais", colunas: ["brinco", "idade"], alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" });
});

it("listar devolve todas as configurações em DTO", async () => {
  banco.configuracaoColunasTabela.findMany.mockResolvedValue([{ tabela: "rebanho.animais", colunas: ["lote"], alteradoPorId: null, alteradoPorNome: "Rafael", alteradoEm }]);
  expect(await listarConfiguracoesColunas()).toEqual([{ tabela: "rebanho.animais", colunas: ["lote"], alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" }]);
});

it("restaurar apaga a configuração da tabela", async () => {
  banco.configuracaoColunasTabela.deleteMany.mockResolvedValue({ count: 1 });
  await restaurarConfiguracaoColunas("rebanho.animais");
  expect(banco.configuracaoColunasTabela.deleteMany).toHaveBeenCalledWith({ where: { tabela: "rebanho.animais" } });
});

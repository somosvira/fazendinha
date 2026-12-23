import { describe, expect, it } from "vitest";
import { basicos, campos } from "./busca-catalogo.js";
import { comparar, consultaBuscaSchema, predicado } from "./busca.calc.js";

const base = { versao: 1, filtros: {}, colunas: [], page: 1, pageSize: 10 };
const consulta = (chave: string, filtro: unknown) =>
  consultaBuscaSchema.safeParse({
    ...base,
    filtros: { [chave]: filtro },
  });

describe("contrato dos filtros da busca", () => {
  it("preserva as 68 chaves distintas, seis eixos e oito filtros básicos", () => {
    expect(campos.map((c) => c.chave)).toHaveLength(68);
    expect(new Set(campos.map((c) => c.chave)).size).toBe(68);
    const contagens: Record<string, number> = {};
    for (const campo of campos)
      contagens[campo.eixo] = (contagens[campo.eixo] ?? 0) + 1;
    expect(contagens).toEqual({
      Rebanho: 16,
      Reprodução: 18,
      Produção: 11,
      Sanidade: 8,
      Manejo: 11,
      Genealogia: 4,
    });
    expect(basicos).toEqual([
      "status",
      "sex",
      "cat",
      "lot",
      "age",
      "del",
      "dpp",
      "rep",
    ]);
    expect(
      campos
        .filter((c) => c.basico)
        .map((c) => c.chave)
        .sort(),
    ).toEqual([...basicos].sort());
    expect(
      consultaBuscaSchema.safeParse({
        ...base,
        colunas: campos.map((c) => c.chave),
      }).success,
    ).toBe(true);
    expect(consulta("campo-inexistente", { op: "none" }).success).toBe(false);
  });

  it.each(campos)("valida operadores de $chave ($tipo)", (campo) => {
    expect(consulta(campo.chave, { op: "has" }).success).toBe(true);
    expect(consulta(campo.chave, { op: "none" }).success).toBe(true);
    expect(consulta(campo.chave, ["Opção"]).success).toBe(campo.tipo === "set");
    expect(consulta(campo.chave, { op: "contains", a: "abc" }).success).toBe(
      campo.tipo === "text",
    );
    expect(consulta(campo.chave, { op: "starts", a: "abc" }).success).toBe(
      campo.tipo === "text",
    );
    expect(consulta(campo.chave, { op: "exact", a: "abc" }).success).toBe(
      campo.tipo === "text",
    );
    const a = campo.tipo === "date" ? "2026-01-01" : 0;
    const b = campo.tipo === "date" ? "2026-01-03" : 3;
    for (const filtro of [
      { op: "min", a },
      { op: "max", b },
      { op: "eq", a },
      { op: "range", a, b },
    ]) {
      expect(consulta(campo.chave, filtro).success).toBe(
        campo.tipo === "num" || campo.tipo === "date",
      );
    }
    expect(consulta(campo.chave, { op: "list", a: "001; A1" }).success).toBe(
      campo.chave === "id",
    );
  });

  it("rejeita faixa invertida, datas inválidas, valores ausentes e tipo errado", () => {
    expect(consulta("del", { op: "range", a: 2, b: 1 }).success).toBe(false);
    expect(
      consulta("birth", { op: "range", a: "2026-12-21", b: "2026-11-21" })
        .success,
    ).toBe(false);
    expect(consulta("birth", { op: "eq", a: "2026-02-30" }).success).toBe(
      false,
    );
    expect(consulta("del", { op: "max" }).success).toBe(false);
    expect(consulta("del", { op: "eq", a: "0" }).success).toBe(false);
    expect(consulta("del", { op: "eq", a: -1 }).success).toBe(false);
    expect(consulta("del", { op: "eq", a: 1.5 }).success).toBe(false);
    expect(consulta("gain", { op: "eq", a: -0.1 }).success).toBe(true);
    expect(consulta("name", { op: "contains", a: "" }).success).toBe(false);
    expect(consulta("sex", []).success).toBe(false);
  });
});

describe("semântica dos predicados", () => {
  it("distingue ausência de informação, arrays vazios, zero e D0", () => {
    const ausente = predicado({ op: "none" });
    const presente = predicado({ op: "has" });
    for (const valor of [null, "", []]) {
      expect(ausente(valor)).toBe(true);
      expect(presente(valor)).toBe(false);
    }
    expect(ausente(0)).toBe(false);
    expect(presente(0)).toBe(true);
    expect(predicado({ op: "eq", a: 0 })(0)).toBe(true);
    expect(predicado({ op: "eq", a: 0 })(null)).toBe(false);
    expect(predicado({ op: "range", a: 0, b: 3 })(0)).toBe(true);
    expect(predicado({ op: "range", a: 0, b: 3 })(3)).toBe(true);
    expect(predicado(["Sem informação"])([])).toBe(true);
    expect(predicado(["Sem informação"])(["Gir"])).toBe(false);
    expect(predicado(["Gir", "Jersey"])(["Girolando", "Gir"])).toBe(true);
  });

  it("mantém zeros iniciais e letras de brincos e aceita separadores de colagem", () => {
    const lista = predicado({ op: "list", a: "001, A1; 002\nB2" });
    expect(["001", "1", "a1", "002", "B2", "0020"].filter(lista)).toEqual([
      "001",
      "a1",
      "002",
      "B2",
    ]);
    expect(predicado({ op: "exact", a: "001" })("1")).toBe(false);
    expect(predicado({ op: "exact", a: "A1" })("a1")).toBe(true);
    expect(predicado({ op: "starts", a: "jo" })("João")).toBe(true);
    expect(predicado({ op: "contains", a: "joao" })("São João")).toBe(true);
  });

  it("ordena naturalmente e mantém ausentes ao final em ambas direções", () => {
    expect(comparar("2", "10", "asc")).toBeLessThan(0);
    expect(comparar("2", "10", "desc")).toBeGreaterThan(0);
    expect(comparar(null, "2", "asc")).toBeGreaterThan(0);
    expect(comparar(null, "2", "desc")).toBeGreaterThan(0);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("../../db.js", () => ({ prisma: {} }));
vi.mock("../../env.js", () => ({ env: {} }));
const { prepararSql, escopoDoUsuario } = await import("./consulta-livre.js");
import type { ContextoAssistente } from "./tipos.js";

const ctx = (u: Partial<ContextoAssistente["usuario"]>) =>
  ({ usuario: { id: 1, dono: false, areas: [], abas: [], flags: [], ...u }, propriedadeId: 1, nomeEscopo: "S", agora: new Date() }) as unknown as ContextoAssistente;

describe("consulta livre", () => {
  it("aceita um SELECT ou WITH e tira o ponto e vírgula final", () => {
    expect(prepararSql("select 1;")).toEqual({ sql: "select 1" });
    expect(prepararSql("  WITH x AS (select 1) select * from x ")).toEqual({ sql: "WITH x AS (select 1) select * from x" });
  });

  it("recusa mais de um comando e o que não é consulta", () => {
    expect(prepararSql("select 1; delete from ia.animais")).toHaveProperty("erro");
    expect(prepararSql("delete from ia.animais")).toHaveProperty("erro");
    expect(prepararSql("reset role")).toHaveProperty("erro");
  });

  it("escopo segue a área e as permissões do usuário", () => {
    expect(escopoDoUsuario(ctx({ dono: true }))).toEqual({ pecuaria: true, estoque: true, financeiro: true, valores: true });
    expect(escopoDoUsuario(ctx({ areas: ["pecuaria"] }))).toEqual({ pecuaria: true, estoque: true, financeiro: false, valores: false });
    // Ver valores sem a área Financeiro não libera valores (regra das telas).
    expect(escopoDoUsuario(ctx({ areas: ["pecuaria"], flags: ["verValores"] }))).toMatchObject({ valores: false });
    // Financeiro sem ver salários fica de fora, como na consulta pronta.
    expect(escopoDoUsuario(ctx({ areas: ["financeiro"], abas: ["dashboard"], flags: ["verValores"] }))).toMatchObject({ financeiro: false, valores: true });
    const autorizado = { areas: ["financeiro"], abas: ["dashboard", "gastos"], flags: ["verValores", "verSalarios"] };
    expect(escopoDoUsuario(ctx(autorizado))).toMatchObject({ financeiro: true });
    expect(escopoDoUsuario(ctx({ ...autorizado, abas: ["dashboard"] }))).toMatchObject({ financeiro: false });
    expect(escopoDoUsuario(ctx({ ...autorizado, abas: ["gastos"] }))).toMatchObject({ financeiro: false });
    expect(escopoDoUsuario(ctx({ dono: true, id: 0 }))).toMatchObject({ financeiro: false });
  });
});

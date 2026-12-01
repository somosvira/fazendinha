import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ local: vi.fn(), via: vi.fn() }));
vi.mock("../services/financeiro/cep.js", () => ({ sugerirCepLocal: mocks.local, sugerirCep: mocks.via }));
import { financeiroRouter } from "./financeiro.js";
function app(flags: string[]) { return new Hono().use("*", async (c, next) => { c.set("usuario" as never, { id: 7, dono: false, areas: ["financeiro"], flags, abas: [], status: "ATIVO" } as never); await next(); }).route("/", financeiroRouter); }
describe("sugestões de CEP", () => {
  it("exige permissão de lançamento e valida o termo", async () => {
    expect((await app([]).request("/financeiro/ceps?q=12345")).status).toBe(403);
    expect((await app(["lancar"]).request("/financeiro/ceps?q=123abc")).status).toBe(400);
  });
  it("separa busca local parcial e ViaCEP completo", async () => {
    mocks.local.mockResolvedValue([{ cep: "12345678", cidade: "Cidade" }]); mocks.via.mockResolvedValue([]);
    const parcial = await app(["lancar"]).request("/financeiro/ceps?q=12345");
    expect(await parcial.json()).toEqual({ origem: "local", sugestoes: [{ cep: "12345678", cidade: "Cidade" }] });
    const completo = await app(["lancar"]).request("/financeiro/ceps?q=12345678");
    expect(await completo.json()).toEqual({ origem: "viacep", sugestoes: [] });
    expect(mocks.local).toHaveBeenCalledWith("12345"); expect(mocks.via).toHaveBeenCalledWith("12345678");
  });
  it("não devolve detalhes de erro da origem", async () => {
    mocks.via.mockRejectedValue(new Error("payload privado"));
    const r = await app(["lancar"]).request("/financeiro/ceps?q=12345678");
    expect(r.status).toBe(502); expect(JSON.stringify(await r.json())).not.toContain("payload privado");
  });
});

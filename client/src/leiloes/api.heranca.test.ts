import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../propriedadeScope", () => ({ comPropriedade: (h: Record<string, string>) => h }));
import { previaHerancaCria } from "./api";

afterEach(() => vi.unstubAllGlobals());
describe("previaHerancaCria", () => {
  it("consulta a rota de reprodução do rebanho", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ origem: null }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await previaHerancaCria({ animalId: "a1", data: "2026-12-01", gestacaoId: "g1" });
    expect((fetchMock.mock.calls[0] as unknown[])[0]).toBe("/api/pecuaria/rebanho/reproducao/heranca-cria?animalId=a1&data=2026-12-01&gestacaoId=g1");
  });
});

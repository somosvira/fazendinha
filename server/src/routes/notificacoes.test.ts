import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ situacao: vi.fn(), inscrever: vi.fn(), desinscrever: vi.fn(), salvarPreferencias: vi.fn(), enviarTeste: vi.fn() }));
vi.mock("../services/notificacoes/inscricoes.js", async (original) => ({ ...(await original<typeof import("../services/notificacoes/inscricoes.js")>()), ...mocks }));
const caixaMocks = vi.hoisted(() => ({ caixa: vi.fn(), contarNovas: vi.fn(), marcarLidas: vi.fn() }));
vi.mock("../services/notificacoes/caixa.js", () => caixaMocks);
import { notificacoesRouter } from "./notificacoes.js";

function app(logado = true) {
  return new Hono().use("*", async (c, next) => { if (logado) c.set("usuario" as never, { id: 7, dono: false, areas: ["financeiro"], flags: [], abas: [], status: "ATIVO" } as never); await next(); }).route("/", notificacoesRouter);
}
const json = (corpo: unknown, method = "POST") => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
const inscricao = { endpoint: "https://web.push.apple.com/QGuQyavXutnMH", keys: { p256dh: `B${"a".repeat(86)}`, auth: "b".repeat(22) } };

beforeEach(() => { vi.clearAllMocks(); for (const m of Object.values(mocks)) m.mockResolvedValue({ ok: true }); });

describe("rotas de notificações", () => {
  it("lê e limpa a caixa do sininho só do usuário logado", async () => {
    caixaMocks.caixa.mockResolvedValue({ novas: 2, itens: [] });
    caixaMocks.marcarLidas.mockResolvedValue({ marcadas: 2 });
    expect(await (await app().request("/notificacoes/caixa")).json()).toEqual({ novas: 2, itens: [] });
    expect(caixaMocks.caixa).toHaveBeenCalledWith(expect.objectContaining({ id: 7, areas: ["financeiro"], flags: [] }));
    expect((await app().request("/notificacoes/caixa/lidas", { method: "POST" })).status).toBe(200);
    expect(caixaMocks.marcarLidas).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }), undefined);
    caixaMocks.contarNovas.mockResolvedValue(1);
    expect(await (await app().request("/notificacoes/caixa?resumo=1")).json()).toEqual({ novas: 1 });
    expect(caixaMocks.caixa).toHaveBeenCalledTimes(1);
    const ate = "2026-12-25T10:00:00.000Z";
    expect((await app().request("/notificacoes/caixa/lidas?ate=" + ate, { method: "POST" })).status).toBe(200);
    expect(caixaMocks.marcarLidas).toHaveBeenLastCalledWith(expect.objectContaining({ id: 7 }), new Date(ate));
    expect((await app().request("/notificacoes/caixa/lidas?ate=ontem", { method: "POST" })).status).toBe(400);
    expect((await app(false).request("/notificacoes/caixa")).status).toBe(401);
  });

  it("exige sessão", async () => {
    expect((await app(false).request("/notificacoes")).status).toBe(401);
  });

  it("inscreve o aparelho do usuário logado", async () => {
    const resposta = await app().request("/notificacoes/inscricoes", { ...json(inscricao), headers: { "content-type": "application/json", "user-agent": "iPhone" } });
    expect(resposta.status).toBe(200);
    expect(mocks.inscrever).toHaveBeenCalledWith(7, inscricao, "iPhone");
  });

  it.each(["http://web.push.apple.com/x", "https://localhost:41873/api", "https://evil.example.com/push"])("recusa endpoint fora dos serviços de push (%s)", async (endpoint) => {
    expect((await app().request("/notificacoes/inscricoes", json({ ...inscricao, endpoint }))).status).toBe(400);
    expect(mocks.inscrever).not.toHaveBeenCalled();
  });

  it("responde 409 quando o endereço é de outro aparelho", async () => {
    const { InscricaoDeOutroAparelho } = await import("../services/notificacoes/inscricoes.js");
    mocks.inscrever.mockRejectedValue(new InscricaoDeOutroAparelho());
    expect((await app().request("/notificacoes/inscricoes", json(inscricao))).status).toBe(409);
  });

  it("valida os tipos desligados", async () => {
    expect((await app().request("/notificacoes/preferencias", json({ desligadas: ["estoque"] }, "PUT"))).status).toBe(200);
    expect(mocks.salvarPreferencias).toHaveBeenCalledWith(7, ["estoque"]);
    expect((await app().request("/notificacoes/preferencias", json({ desligadas: ["tudo"] }, "PUT"))).status).toBe(400);
  });

  it("teste devolve 503 com as notificações desligadas no ambiente", async () => {
    mocks.enviarTeste.mockResolvedValue(null);
    expect((await app().request("/notificacoes/teste", { method: "POST" })).status).toBe(503);
  });
});

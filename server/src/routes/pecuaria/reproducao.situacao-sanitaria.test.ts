import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "../../services/auth/sessao.js";
import { ConflitoSanitario } from "../../services/pecuaria/reproducao/alertas-sanitarios.js";
import { reproducaoRouter } from "./reproducao.js";

const mocks = vi.hoisted(() => ({ consultar: vi.fn(), criarTentativa: vi.fn() }));
vi.mock("../../services/pecuaria/reproducao/situacao-sanitaria.js", () => ({
  consultarSituacaoSanitariaTentativa: mocks.consultar,
}));
vi.mock("../../services/pecuaria/reproducao/registros.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../services/pecuaria/reproducao/registros.js")>()),
  criarTentativa: mocks.criarTentativa,
}));

const usuario: UsuarioContexto = {
  id: 7, nome: "Pessoa", email: "teste@example.test", papel: "consulta",
  areas: ["pecuaria"], abas: [], flags: ["lancar"], status: "ATIVO", dono: false,
};
function app(contexto?: UsuarioContexto) {
  return new Hono<{ Variables: { usuario: UsuarioContexto } }>()
    .use("*", async (c, next) => {
      if (contexto) c.set("usuario", contexto);
      await next();
    })
    .route("/", reproducaoRouter);
}

const entrada = { animalId: "4a6002e9-438b-469c-a103-821d3531c371", data: "2026-10-10", tipo: "TE" };
const caminho = (query: Record<string, string> = entrada) =>
  `/tentativas/situacao-sanitaria?${new URLSearchParams(query)}`;

beforeEach(() => vi.resetAllMocks());

describe("API da situação sanitária da tentativa", () => {
  it("autoriza os dados operacionais de Pecuária mesmo sem permissão para ver valores", async () => {
    mocks.consultar.mockResolvedValue({ propriedadeId: 2 });
    const resposta = await app(usuario).request(caminho(), { headers: { "X-Propriedade-Id": "7" } });
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect(await resposta.json()).toEqual({ propriedadeId: 2 });
    expect(mocks.consultar).toHaveBeenCalledWith(entrada, true);
  });

  it("recusa usuários sem área de Pecuária ou sem permissão de lançamento", async () => {
    expect((await app().request(caminho())).status).toBe(401);
    expect((await app({ ...usuario, areas: ["financeiro"] }).request(caminho())).status).toBe(403);
    expect((await app({ ...usuario, flags: ["verValores"] }).request(caminho())).status).toBe(403);
    expect(mocks.consultar).not.toHaveBeenCalled();
  });

  it("restringe a sessão sintética à conferência operacional e valida a data e o procedimento", async () => {
    mocks.consultar.mockResolvedValue({ cobertura: "RESTRITA" });
    const ponte = app({ ...usuario, id: 0, dono: true });
    expect((await ponte.request(caminho({ ...entrada, data: "2026-02-30" }))).status).toBe(422);
    expect((await ponte.request(caminho({ ...entrada, tipo: "IATF" }))).status).toBe(422);
    expect((await ponte.request(caminho())).status).toBe(200);
    expect(mocks.consultar).toHaveBeenCalledTimes(1);
    expect(mocks.consultar).toHaveBeenCalledWith(entrada, false);
  });

  it("distingue a revisão desatualizada no POST e repassa os dados ao comando idempotente", async () => {
    mocks.criarTentativa.mockRejectedValue(
      new ConflitoSanitario("REVISAO_SANITARIA_ALTERADA", "Consulte novamente", "cienciaSanitaria"),
    );
    const tentativa = {
      ...entrada, chave: "4903724f-ccef-4b92-81bb-497626158d79", propriedadeId: 2,
      origem: "DOCUMENTADA", cienciaSanitaria: true, revisaoSanitaria: "a".repeat(64),
    };
    const resposta = await app(usuario).request("/tentativas", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Propriedade-Id": "7" },
      body: JSON.stringify(tentativa),
    });
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toMatchObject({ code: "REVISAO_SANITARIA_ALTERADA", campo: "cienciaSanitaria" });
    expect(mocks.criarTentativa).toHaveBeenCalledWith(tentativa, usuario.id);
  });
});

import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "../services/auth/sessao.js";
import { folhaRecorrenciaRouter } from "./folha-recorrencia.js";

const mocks = vi.hoisted(() => ({ consultar: vi.fn(), salvar: vi.fn(), leitura: vi.fn(), escrita: vi.fn() }));
vi.mock("../services/financeiro/folha-recorrencia-config.js", async original => ({
  ...await original<typeof import("../services/financeiro/folha-recorrencia-config.js")>(),
  consultarConfiguracaoRecorrencia: mocks.consultar,
  salvarConfiguracaoRecorrencia: mocks.salvar,
}));
vi.mock("../services/propriedade.js", async original => ({
  ...await original<typeof import("../services/propriedade.js")>(),
  resolverEscopoLeitura: mocks.leitura,
  resolverEscopoEscrita: mocks.escrita,
}));

const caminho = "/api/financeiro/folha/recorrencia";
const usuario: UsuarioContexto = {
  id: 19, nome: "Pessoa fictícia", email: "pessoa@example.invalid", dono: false, status: "ATIVO",
  papel: "personalizado", areas: ["financeiro"], abas: ["gastos"], flags: ["verValores", "verSalarios"],
};
function app(sessao = usuario) {
  const servidor = new Hono<{ Variables: { usuario: UsuarioContexto } }>();
  servidor.use("*", (c, next) => { c.set("usuario", sessao); return next(); });
  return servidor.route("/api", folhaRecorrenciaRouter);
}

function patch(antecedenciaDias: number) {
  return { method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ habilitada: true, diaVencimento: 31, antecedenciaDias }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.leitura.mockResolvedValue(7);
  mocks.escrita.mockResolvedValue(7);
});

describe("configuração de recorrência da folha", () => {
  it("exige conta pessoal, acesso à aba e as permissões de salário e valor", async () => {
    expect((await app({ ...usuario, id: 0 }).request(caminho)).status).toBe(401);
    expect((await app({ ...usuario, abas: ["pessoas"] }).request(caminho)).status).toBe(403);
    expect((await app({ ...usuario, flags: ["verValores"] }).request(caminho)).status).toBe(403);
    expect(mocks.leitura).not.toHaveBeenCalled();
  });

  it("lê apenas um sítio e aplica o cache privado", async () => {
    const padrao = { habilitada: false, diaVencimento: 5, antecedenciaDias: 5, competenciaInicio: null };
    mocks.consultar.mockResolvedValue(padrao);
    const resposta = await app().request(caminho);
    expect(resposta.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await resposta.json()).toEqual(padrao);
    expect(mocks.consultar).toHaveBeenCalledWith(7);
    mocks.leitura.mockResolvedValueOnce(null);
    expect((await app().request(caminho)).status).toBe(422);
  });

  it("valida alterações antes de escrever e exige permissão para lançar no sítio ativo", async () => {
    expect((await app().request(caminho, patch(30))).status).toBe(403);
    const autorizado = app({ ...usuario, flags: [...usuario.flags, "lancar"] });
    expect((await autorizado.request(caminho, patch(31))).status).toBe(422);
    expect(mocks.salvar).not.toHaveBeenCalled();
    mocks.salvar.mockResolvedValue({ habilitada: true, diaVencimento: 31, antecedenciaDias: 30, competenciaInicio: "2026-12" });
    expect((await autorizado.request(caminho, patch(30))).status).toBe(200);
    expect(mocks.escrita).toHaveBeenCalledWith(expect.any(Object), null, "ATIVO");
    expect(mocks.salvar).toHaveBeenCalledWith({ propriedadeId: 7, autorId: 19 }, { habilitada: true, diaVencimento: 31, antecedenciaDias: 30 });
  });
});

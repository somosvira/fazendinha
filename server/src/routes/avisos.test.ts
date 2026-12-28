import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "../services/auth/sessao.js";
import type { Aviso } from "../services/avisos/tipos.js";
import { avisosRouter } from "./avisos.js";

const fontes = vi.hoisted(() => ({
  sitios: vi.fn(), financeiro: vi.fn(), estoque: vi.fn(), pecuaria: vi.fn(), nutricao: vi.fn(),
}));
vi.mock("../db.js", () => ({ prisma: { propriedade: { findMany: fontes.sitios } } }));
vi.mock("../services/avisos/financeiro.js", () => ({ avisosFinanceiro: fontes.financeiro }));
vi.mock("../services/avisos/estoque.js", () => ({ avisosEstoque: fontes.estoque }));
vi.mock("../services/avisos/pecuaria.js", () => ({ avisosPecuaria: fontes.pecuaria }));
vi.mock("../services/avisos/nutricao.js", () => ({ avisosNutricao: fontes.nutricao }));

const usuario: UsuarioContexto = {
  id: 5, nome: "Gestor", email: "", dono: false, papel: "gestor",
  status: "ATIVO", flags: ["verValores"], abas: ["gastos"], areas: ["financeiro", "pecuaria"],
};
function consultar(url: string, perfil: Partial<UsuarioContexto> = {}, method = "GET") {
  const app = new Hono<{ Variables: { usuario: UsuarioContexto } }>();
  app.use("*", async (c, next) => { c.set("usuario", { ...usuario, ...perfil }); await next(); });
  app.route("/api", avisosRouter);
  return app.request("/api/avisos" + url, { method, headers: { "X-Propriedade-Id": "1" } });
}
const salario: Aviso = {
  chave: "folha:1", eixo: "financeiro", subeixo: "Folha salarial", titulo: "Folha confidencial",
  situacao: "Parcial", resumo: "R$ 500", data: "2025-01-01", propriedadeId: 1,
  origem: "Folha", detalhes: [["Saldo", "500"]],
};
beforeEach(() => {
  vi.clearAllMocks();
  fontes.sitios.mockResolvedValue([{ id: 1, nome: "A" }]);
  fontes.estoque.mockResolvedValue([]);
  fontes.financeiro.mockResolvedValue([salario]);
  fontes.pecuaria.mockResolvedValue([]);
  fontes.nutricao.mockResolvedValue([]);
});
describe("GET /api/avisos", () => {
  it("recusa contas sintéticas, inativas e sem área", async () => {
    expect((await consultar("", { id: 0, dono: true })).status).toBe(401);
    expect((await consultar("", { status: "BLOQUEADO" })).status).toBe(401);
    expect((await consultar("", { areas: [] })).status).toBe(403);
    expect(fontes.estoque).not.toHaveBeenCalled();
  });
  it("nega acesso direto a origem não autorizada e não chama seus serviços", async () => {
    for (const u of [{ areas: ["pecuaria"] }, { flags: [] }, { abas: [] }]) {
      expect((await consultar("?eixo=financeiro", u)).status).toBe(403);
      expect((await consultar("?filtro=financeiro", u)).status).toBe(403);
    }
    expect(fontes.financeiro).not.toHaveBeenCalled();
  });
  it("exclui a folha antes de contar ou detalhar, mesmo se uma fonte devolver dados em excesso", async () => {
    const r = await consultar("");
    expect(await r.json()).toMatchObject({ contagens: { geral: 0, financeiro: 0 }, folha: false });
    expect(fontes.financeiro).toHaveBeenCalledWith(expect.objectContaining({ verSalarios: false, propriedadeId: 1 }));
    expect((await consultar("/folha%3A1")).status).toBe(404);
    const dono = await consultar("/folha%3A1", { dono: true });
    expect(dono.status).toBe(200);
    expect(dono.headers.get("Cache-Control")).toContain("no-store");
    expect(await dono.json()).toMatchObject({ titulo: salario.titulo });
  });
  it("isola o sítio até no detalhe e descarta dados de outro eixo", async () => {
    fontes.estoque.mockResolvedValue([salario, { ...salario, eixo: "estoque", subeixo: "Reposição", propriedadeId: 2 }]);
    expect((await consultar("/folha%3A1?eixo=estoque", { dono: true })).status).toBe(404);
    fontes.sitios.mockResolvedValue([]);
    expect((await consultar("")).status).toBe(404);
  });
  it("preserva a restrição do app, inclusive para o dono", async () => {
    expect(await (await consultar("?app=1", { dono: true })).json()).toMatchObject({ eixos: ["estoque", "financeiro"] });
    expect((await consultar("?app=1&eixo=pecuaria", { dono: true })).status).toBe(403);
    expect(fontes.pecuaria).not.toHaveBeenCalled();
    expect(fontes.nutricao).not.toHaveBeenCalled();
  });
  it("informa consulta parcial sem perder ocorrências de outras fontes", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      fontes.estoque.mockRejectedValueOnce(new Error("erro privado"));
      const res = await consultar("", { dono: true });
      expect(await res.json()).toMatchObject({ falhas: ["Estoque"], contagens: { geral: 1 } });
    } finally { log.mockRestore(); }
  });
  it("não aceita gravações ou filtros livres", async () => {
    for (const metodo of ["POST", "PUT", "PATCH", "DELETE"]) expect((await consultar("/x", {}, metodo)).status).toBe(404);
    expect((await consultar("?visao=agenda&data=2026-02-30")).status).toBe(422);
    expect((await consultar("?verSalarios=1")).status).toBe(422);
  });
});

import { describe, expect, it, vi } from "vitest";
vi.mock("../../env.js", () => ({ env: {} }));
vi.mock("../../db.js", () => ({ prisma: {} }));
import { executarFerramenta, ferramentasDisponiveis } from "./registro.js";
import type { ContextoAssistente } from "./tipos.js";

const usuario = { id: 1, nome: "Dono", email: "dono@example.test", papel: "proprietario", status: "ATIVO", dono: true, flags: [], areas: ["financeiro", "pecuaria"], abas: [] } as ContextoAssistente["usuario"];
const completo: ContextoAssistente = { usuario, propriedadeId: 1, nomeEscopo: "Sítio", agora: new Date("2026-12-07T12:00:00Z") };
const app: ContextoAssistente = { ...completo, canal: "app" };
const nomes = (ctx: ContextoAssistente) => ferramentasDisponiveis(ctx).map((f) => f.name);
const artigos = (ctx: ContextoAssistente) => (ferramentasDisponiveis(ctx).find((f) => f.name === "consultar_ajuda")!.parameters as { properties: { artigoId: { enum: string[] } } }).properties.artigoId.enum;

describe("recorte do assistente por canal", () => {
  it("o app tem Financeiro e Estoque, sem pesagem", () => {
    expect(nomes(app)).toEqual(expect.arrayContaining(["consultar_financeiro", "consultar_estoque", "consultar_ajuda", "fora_do_contexto"]));
    expect(nomes(app)).not.toContain("preparar_pesagem");
  });

  it("o assistente completo segue igual: sem a consulta de estoque do app", () => {
    expect(nomes(completo)).not.toContain("consultar_estoque");
    expect(nomes(completo)).toContain("consultar_financeiro");
  });

  it("no app, a ajuda não oferece artigos de rebanho", () => {
    expect(artigos(app)).toContain("assistente-app");
    expect(artigos(app)).toContain("estoque-saldos");
    expect(artigos(app)).not.toContain("rebanho-navegacao");
    expect(artigos(app)).not.toContain("assistente");
    expect(artigos(completo)).toContain("rebanho-navegacao");
    expect(artigos(completo)).not.toContain("assistente-app");
  });

  it("ferramenta de outro canal não executa, mesmo se o modelo pedir", async () => {
    await expect(executarFerramenta("preparar_pesagem", {}, app)).rejects.toMatchObject({ code: "VALIDACAO" });
    await expect(executarFerramenta("consultar_estoque", { visao: "saldo", produto: null, inicio: null, fim: null }, completo)).rejects.toMatchObject({ code: "VALIDACAO" });
  });

  it("fora do contexto no app fala só de Financeiro e Estoque", async () => {
    const r = await executarFerramenta("fora_do_contexto", {}, app);
    expect(r.resposta).toMatch(/só sobre o Financeiro e o Estoque/);
    expect((await executarFerramenta("fora_do_contexto", {}, completo)).resposta).not.toMatch(/app/);
  });

  it("a ajuda de estoque no app diz o que ele consulta", async () => {
    expect((await executarFerramenta("consultar_ajuda", { artigoId: "estoque-saldos" }, app)).resposta).toMatch(/Aqui no app posso consultar o saldo atual/);
    expect((await executarFerramenta("consultar_ajuda", { artigoId: "rebanho-navegacao" }, app)).modo).toBe("acesso_negado");
  });
});

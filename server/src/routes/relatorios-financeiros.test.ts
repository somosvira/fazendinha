import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listar: vi.fn(), obter: vi.fn(), gerar: vi.fn(), baixar: vi.fn(), salvarRascunho: vi.fn(), obterRascunho: vi.fn(), descartarRascunho: vi.fn(),
  sitios: vi.fn(), sitio: vi.fn(),
}));

vi.mock("../services/financeiro/relatorios.js", () => ({
  listarRelatorios: mocks.listar, obterRelatorio: mocks.obter, gerarRelatorio: mocks.gerar, baixarRelatorio: mocks.baixar,
  salvarRascunho: mocks.salvarRascunho, obterRascunho: mocks.obterRascunho, descartarRascunho: mocks.descartarRascunho,
}));
vi.mock("../db.js", () => ({ prisma: { propriedade: { findMany: mocks.sitios, findFirst: mocks.sitio } } }));

import { relatoriosFinanceirosRouter } from "./relatorios-financeiros.js";
import { FinanceiroError } from "../services/financeiro/regras.js";
import { uid } from "../lib/uid.fixture.js";

type Usuario = { id: number; nome: string; dono: boolean; abas: string[]; flags: string[]; areas: string[] };
const contador: Usuario = { id: 4, nome: "Contadora", dono: false, areas: ["financeiro"], abas: ["relatorio"], flags: ["exportar", "verValores"] };
const consulta: Usuario = { id: 5, nome: "Consulta", dono: false, areas: ["financeiro"], abas: ["relatorio"], flags: ["verValores"] };

function app(usuario: Usuario | null) {
  return new Hono()
    .use(async (c, next) => { if (usuario) c.set("usuario" as never, usuario as never); await next(); })
    .route("/", relatoriosFinanceirosRouter);
}
const config = { nome: "Setembro", dataInicio: "2026-09-01", dataFim: "2026-09-30", categoriaIds: [uid(3)] };
const post = (usuario: Usuario | null, configuracao: unknown, versaoRascunho?: number) => app(usuario).request("/financeiro/relatorios", { method: "POST", body: JSON.stringify({ configuracao, versaoRascunho }), headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sitios.mockResolvedValue([{ id: 7, ativo: true }]);
  mocks.sitio.mockResolvedValue({ id: 7 });
  mocks.listar.mockResolvedValue([]);
  mocks.gerar.mockResolvedValue({ id: uid(9) });
});

describe("rotas de relatórios financeiros", () => {
  it("o primeiro acesso sem sítio não procura rascunho em outra propriedade", async () => {
    mocks.sitio.mockResolvedValueOnce(null);
    const r = await app(contador).request("/financeiro/relatorios/rascunho");
    expect(r.status).toBe(200);
    expect(await r.json()).toBeNull();
    expect(mocks.obterRascunho).not.toHaveBeenCalled();
    expect(mocks.sitio).toHaveBeenCalledTimes(1);
  });
  it("sem sítio cadastrado, devolve histórico vazio e não amplia detalhe ou PDF ao consolidado", async () => {
    mocks.sitios.mockResolvedValue([]);
    const api = app(contador);
    const lista = await api.request("/financeiro/relatorios");
    expect(lista.status).toBe(200);
    expect(await lista.json()).toEqual([]);
    for (const sufixo of ["", "/download"]) {
      const r = await api.request(`/financeiro/relatorios/${uid(9)}${sufixo}`);
      expect(r.status).toBe(404);
      expect(await r.json()).toMatchObject({ code: "NAO_ENCONTRADO" });
    }
    expect(mocks.listar).not.toHaveBeenCalled();
    expect(mocks.obter).not.toHaveBeenCalled();
    expect(mocks.baixar).not.toHaveBeenCalled();
  });
  it.each([
    { ativo: false, outroAtivo: false, esperado: 8 },
    { ativo: true, outroAtivo: false, esperado: 8 },
    { ativo: true, outroAtivo: true, esperado: null },
  ])("preserva o histórico com sítios ativos ou inativos %#", async ({ ativo, outroAtivo, esperado }) => {
    mocks.sitios.mockResolvedValueOnce([{ id: 8, ativo }, { id: 9, ativo: outroAtivo }]);
    const lista = await app(contador).request("/financeiro/relatorios");
    expect(lista.status).toBe(200);
    expect(mocks.sitios).toHaveBeenCalledWith({
      orderBy: [{ ativo: "desc" }, { principal: "desc" }, { id: "asc" }], select: { id: true, ativo: true }, take: 2,
    });
    expect(mocks.listar).toHaveBeenCalledWith(esperado, true);
  });
  it("lê o rascunho no mesmo sítio histórico usado para gravar quando todos estão inativos", async () => {
    mocks.sitio.mockResolvedValue({ id: 8 });
    const rascunho = { configuracao: { nome: "Anterior" }, versao: 1 };
    mocks.salvarRascunho.mockResolvedValueOnce(rascunho);
    mocks.obterRascunho.mockResolvedValueOnce(rascunho);
    const api = app(contador);
    const gravacao = await api.request("/financeiro/relatorios/rascunho", {
      method: "PUT", body: JSON.stringify({ configuracao: rascunho.configuracao }), headers: { "Content-Type": "application/json" },
    });
    expect(gravacao.status).toBe(200);
    expect(mocks.salvarRascunho).toHaveBeenCalledWith(8, 4, expect.objectContaining({ nome: "Anterior" }), undefined);
    const leitura = await api.request("/financeiro/relatorios/rascunho");
    expect(await leitura.json()).toEqual(rascunho);
    expect(mocks.sitio).toHaveBeenLastCalledWith({
      orderBy: [{ ativo: "desc" }, { principal: "desc" }, { id: "asc" }], select: { id: true },
    });
    expect(mocks.obterRascunho).toHaveBeenCalledWith(8, 4);
  });
  it.each(["PUT", "DELETE", "POST"])("sem cadastro de sítio, orienta antes de gravar ou excluir (%s)", async method => {
    mocks.sitio.mockResolvedValue(null);
    const resposta = method === "POST" ? await post(contador, config)
      : await app(contador).request("/financeiro/relatorios/rascunho", {
          method,
          ...(method === "PUT" && { body: JSON.stringify({ configuracao: config }), headers: { "Content-Type": "application/json" } }),
        });
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ code: "ESCOPO_INVALIDO", error: expect.stringContaining("Cadastre um sítio") });
    expect(mocks.salvarRascunho).not.toHaveBeenCalled();
    expect(mocks.descartarRascunho).not.toHaveBeenCalled();
    expect(mocks.gerar).not.toHaveBeenCalled();
  });
  it("o descarte com sítio explícito não recai sobre o padrão, inclusive quando o cadastro não existe", async () => {
    const api = app(contador);
    const descartar = () => api.request("/financeiro/relatorios/rascunho", { method: "DELETE", headers: { "X-Propriedade-Id": "23" } });
    mocks.sitio.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 23 });
    expect((await descartar()).status).toBe(422);
    expect(mocks.descartarRascunho).not.toHaveBeenCalled();
    expect((await descartar()).status).toBe(204);
    expect(mocks.sitio).toHaveBeenCalledTimes(2);
    expect(mocks.sitio).toHaveBeenCalledWith({ where: { id: 23 }, select: { id: true } });
    expect(mocks.descartarRascunho).toHaveBeenCalledWith(23, 4);
  });
  it("honra sítio explícito, com prioridade do cabeçalho sobre a consulta", async () => {
    const api = app(contador);
    const consulta = await api.request("/financeiro/relatorios?propriedadeId=21");
    expect(consulta.status).toBe(200);
    expect(mocks.listar).toHaveBeenCalledWith(21, true);
    mocks.obterRascunho.mockResolvedValueOnce(null);
    const leitura = await api.request("/financeiro/relatorios/rascunho?propriedadeId=21", { headers: { "X-Propriedade-Id": "23" } });
    expect(leitura.status).toBe(200);
    expect(mocks.obterRascunho).toHaveBeenCalledWith(23, 4);
    expect(mocks.sitios).not.toHaveBeenCalled();
    expect(mocks.sitio).not.toHaveBeenCalled();
  });
  it.each(["", "/rascunho", `/${uid(9)}`, `/${uid(9)}/download`])("rejeita o sítio inválido com 422 antes de consultar dados em %s", async sufixo => {
    const r = await app(contador).request(`/financeiro/relatorios${sufixo}`, { headers: { "X-Propriedade-Id": "2147483648" } });
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ code: "ESCOPO_INVALIDO" });
    expect(mocks.sitios).not.toHaveBeenCalled();
    expect(mocks.sitio).not.toHaveBeenCalled();
    expect(mocks.listar).not.toHaveBeenCalled();
    expect(mocks.obterRascunho).not.toHaveBeenCalled();
    expect(mocks.obter).not.toHaveBeenCalled();
    expect(mocks.baixar).not.toHaveBeenCalled();
  });
  it("mantém o rascunho vinculado ao usuário e ao sítio", async () => {
    mocks.obterRascunho.mockResolvedValueOnce(null);
    const r = await app(contador).request("/financeiro/relatorios/rascunho");
    expect(r.status).toBe(200);
    expect(mocks.obterRascunho).toHaveBeenCalledWith(7, 4);
  });
  it.each(["", "/rascunho", `/${uid(9)}`, `/${uid(9)}/download`])("recusa relatório sem verValores, inclusive exportar isolado: %s", async sufixo => {
    const resposta = await app({ ...contador, flags: ["exportar"] }).request(`/financeiro/relatorios${sufixo}`);
    expect(resposta.status).toBe(403);
    expect(mocks.listar).not.toHaveBeenCalled(); expect(mocks.obter).not.toHaveBeenCalled(); expect(mocks.baixar).not.toHaveBeenCalled();
  });
  it("lista o histórico no escopo de leitura para quem tem a aba de relatórios", async () => {
    const res = await app(consulta).request("/financeiro/relatorios");
    expect(res.status).toBe(200);
    expect(mocks.listar).toHaveBeenCalledWith(7, true);
  });

  it("recusa quem não tem a aba de relatórios", async () => {
    const res = await app({ ...contador, abas: ["dashboard"] }).request("/financeiro/relatorios");
    expect(res.status).toBe(403);
    expect(mocks.listar).not.toHaveBeenCalled();
  });

  it("gerar exige a permissão de exportar", async () => {
    const res = await post(consulta, config);
    expect(res.status).toBe(403);
    expect(mocks.gerar).not.toHaveBeenCalled();
  });

  it("gera com o autor da sessão, ignorando autor enviado pelo cliente", async () => {
    const res = await post(contador, { ...config, autorNome: "Outra pessoa", autorId: 99 });
    expect(res.status).toBe(201);
    expect(mocks.gerar).toHaveBeenCalledWith(7, { id: 4, nome: "Contadora" }, expect.objectContaining({ nome: "Setembro", categoriaIds: [uid(3)], regime: "ambos" }), undefined, undefined, true);
    expect(mocks.gerar.mock.calls[0][2]).not.toHaveProperty("autorNome");
  });

  it("valida o período antes do service", async () => {
    const res = await post(contador, { ...config, dataFim: "2026-08-01" });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "VALIDACAO" });
    expect(mocks.gerar).not.toHaveBeenCalled();
  });

  it("dono sintético vê a central sem rascunho e não consegue gravar um", async () => {
    const sintetico = { ...contador, id: 0, dono: true };
    const leitura = await app(sintetico).request("/financeiro/relatorios/rascunho");
    expect(leitura.status).toBe(200);
    expect(await leitura.json()).toBeNull();
    expect(mocks.obterRascunho).not.toHaveBeenCalled();
    const gravacao = await app(sintetico).request("/financeiro/relatorios/rascunho", { method: "PUT", body: JSON.stringify({ configuracao: { nome: "x" } }), headers: { "Content-Type": "application/json" } });
    expect(gravacao.status).toBe(422);
    expect(mocks.salvarRascunho).not.toHaveBeenCalled();
  });

  it("download devolve PDF com nome codificado e respeita o escopo", async () => {
    mocks.baixar.mockResolvedValue({ nome: "Relatório setembro.pdf", buffer: Buffer.from("%PDF-1.4") });
    const res = await app(contador).request(`/financeiro/relatorios/${uid(9)}/download`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toBe("attachment; filename*=UTF-8''Relat%C3%B3rio%20setembro.pdf");
    expect(mocks.baixar).toHaveBeenCalledWith(uid(9), 7, true);
  });

  it("download recusa quem não pode exportar", async () => {
    expect((await app(consulta).request(`/financeiro/relatorios/${uid(9)}/download`)).status).toBe(403);
    expect(mocks.baixar).not.toHaveBeenCalled();
  });

  it("download de id inexistente vira 404 pelo service", async () => {
    mocks.baixar.mockRejectedValue(new FinanceiroError("NAO_ENCONTRADO", "Relatório não encontrado"));
    const res = await app(contador).request("/financeiro/relatorios/abc/download");
    expect(res.status).toBe(404);
    expect(mocks.baixar).toHaveBeenCalledWith("abc", 7, true);
  });
});

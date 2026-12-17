import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "../services/auth/sessao.js";

const mocks = vi.hoisted(() => ({
  listar: vi.fn(), buscar: vi.fn(), cadastrar: vi.fn(), prever: vi.fn(), editar: vi.fn(),
  escopoLeitura: vi.fn(), escopoEscrita: vi.fn(), recorrencia: vi.fn(),
}));
vi.mock("../services/pessoas/cadastro.js", async original => ({
  ...await original<typeof import("../services/pessoas/cadastro.js")>(),
  listarPessoas: mocks.listar, buscarPessoa: mocks.buscar, cadastrarPessoa: mocks.cadastrar,
  editarVinculo: mocks.editar,
}));
vi.mock("../services/pessoas/importacao.js", async original => ({
  ...await original<typeof import("../services/pessoas/importacao.js")>(), preverImportacao: mocks.prever,
}));
vi.mock("../services/financeiro/folha-recorrencia-config.js", async original => ({
  ...await original<typeof import("../services/financeiro/folha-recorrencia-config.js")>(),
  salvarRecorrenciaVinculo: mocks.recorrencia,
}));
vi.mock("../services/propriedade.js", async original => ({
  ...await original<typeof import("../services/propriedade.js")>(),
  resolverEscopoLeitura: mocks.escopoLeitura, resolverEscopoEscrita: mocks.escopoEscrita,
}));
import { pessoasRouter } from "./pessoas.js";
import { PessoasError } from "../services/pessoas/cadastro.js";

const usuario: UsuarioContexto = {
  id: 57, status: "ATIVO", dono: false, abas: ["pessoas"], areas: ["financeiro"], flags: [],
  nome: "Pessoa fictícia", email: "pessoa@example.invalid", papel: "personalizado",
};
const id = "08ddc5a9-031b-4a1c-8c21-498503039c1c";
const chave = "08ddc5a9-031b-4a1c-8c21-498503039c1d";

function app(sessao: UsuarioContexto | null = usuario) {
  const servidor = new Hono<{ Variables: { usuario: UsuarioContexto } }>();
  servidor.use("*", (c, next) => {
    if (sessao) c.set("usuario", sessao);
    return next();
  });
  return servidor.route("/api", pessoasRouter);
}

const corpoCadastro = (campos = {}) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ nome: "Pessoa fictícia", admissao: "2025-01-01", chave, ...campos }),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.escopoLeitura.mockResolvedValue(7);
  mocks.escopoEscrita.mockResolvedValue(7);
  mocks.cadastrar.mockResolvedValue({ id });
  mocks.buscar.mockResolvedValue({ id });
  mocks.editar.mockResolvedValue({ id });
  mocks.listar.mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 20 });
  mocks.prever.mockResolvedValue({ linhas: [], ignoradas: 0 });
});

describe("API de Pessoas", () => {
  it("recusa sessão inexistente, ponte compartilhada, área e aba ausentes antes de consultar", async () => {
    expect((await app(null).request("/api/pessoas")).status).toBe(401);
    expect((await app({ ...usuario, id: 0, dono: true }).request("/api/pessoas")).status).toBe(401);
    expect((await app({ ...usuario, areas: ["pecuaria"] }).request(`/api/pessoas/${id}`)).status).toBe(403);
    expect((await app({ ...usuario, abas: ["lancar"] }).request("/api/pessoas")).status).toBe(403);
    expect(mocks.escopoLeitura).not.toHaveBeenCalled();
  });

  it("repassa escopo e exige ambas as flags para valores", async () => {
    const restrita = await app({ ...usuario, flags: ["verValores"] }).request("/api/pessoas?situacao=TODOS&q=Exemplo");
    expect(restrita.status).toBe(200);
    expect(restrita.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await restrita.json()).toMatchObject({ podeVerSalarios: false, podeLancar: false });
    expect(mocks.listar).toHaveBeenCalledWith({ q: "Exemplo", situacao: "TODOS", pagina: 1 }, 7, false, false);
    await app({ ...usuario, flags: ["verValores", "verSalarios"] }).request(`/api/pessoas/${id}`);
    expect(mocks.buscar).toHaveBeenCalledWith(id, 7, true, false, false);
    await app({ ...usuario, flags: ["lancar"] }).request(`/api/pessoas/${id}`);
    expect(mocks.buscar).toHaveBeenLastCalledWith(id, 7, false, false, true);
  });

  it("permite cadastro operacional a quem lança e exige as duas flags para gravar remuneração", async () => {
    expect((await app().request("/api/pessoas", corpoCadastro())).status).toBe(403);
    const operadora = app({ ...usuario, flags: ["lancar", "verSalarios"] });
    expect((await operadora.request("/api/pessoas", corpoCadastro({ valor: "1200.00", unidade: "MES" }))).status).toBe(403);
    expect(mocks.cadastrar).not.toHaveBeenCalled();
    expect((await operadora.request("/api/pessoas", corpoCadastro())).status).toBe(201);
    expect(mocks.cadastrar).toHaveBeenCalledWith({ propriedadeId: 7, autorId: 57 },
      { nome: "Pessoa fictícia", admissao: "2025-01-01", chave }, false, false);
  });

  it("gates do upload acontecem antes de ler dados e o arquivo é entregue como bytes", async () => {
    const caminho = "/api/pessoas/importacao/previa";
    const restrita = await app({ ...usuario, flags: ["lancar", "verSalarios"] }).request(caminho, { method: "POST" });
    expect(restrita.status).toBe(403);
    expect(mocks.escopoEscrita).not.toHaveBeenCalled();
    const dados = new FormData();
    dados.append("arquivo", new Blob([Uint8Array.from([1, 2, 3])]), "pessoas-teste.xlsx");
    const autorizado = app({ ...usuario, flags: ["lancar", "verValores", "verSalarios"] });
    const previa = await autorizado.request(caminho, { method: "POST", body: dados });
    expect(previa.status).toBe(200);
    expect(previa.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.prever).toHaveBeenCalledWith({ propriedadeId: 7, autorId: 57 }, Uint8Array.from([1, 2, 3]));
  });

  it("traduz conflito de domínio em resposta sem detalhes do banco", async () => {
    mocks.buscar.mockRejectedValueOnce(new PessoasError("NAO_ENCONTRADO", "Pessoa não encontrada neste sítio"));
    const resposta = await app().request(`/api/pessoas/${id}`);
    expect(resposta.status).toBe(404);
    expect(await resposta.json()).toEqual({ code: "NAO_ENCONTRADO", error: "Pessoa não encontrada neste sítio" });
  });

  it("exige o valor anterior para cada campo alterado e devolve 409 se a edição estiver desatualizada", async () => {
    const servidor = app({ ...usuario, flags: ["lancar"] });
    const editar = (dados: object) => servidor.request(`/api/pessoas/${id}/vinculos/${chave}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados),
    });
    expect((await editar({ saida: "2026-01-12", anterior: {} })).status).toBe(422);
    expect(mocks.editar).not.toHaveBeenCalled();
    mocks.editar.mockRejectedValueOnce(new PessoasError("CONFLITO", "O vínculo mudou enquanto você editava."));
    expect((await editar({ saida: "2026-01-12", anterior: { saida: null } })).status).toBe(409);
    expect(mocks.editar).toHaveBeenCalledWith({ propriedadeId: 7, autorId: 57 }, id, chave,
      { saida: "2026-01-12", anterior: { saida: null } }, false, false);
  });

  it("exige Gastos também para alterar, ler ou filtrar participação recorrente", async () => {
    const flags: UsuarioContexto["flags"] = ["lancar", "verValores", "verSalarios"];
    const restrito = app({ ...usuario, flags });
    const autorizado = app({ ...usuario, abas: ["pessoas", "gastos"], flags });
    const alterar = (servidor: ReturnType<typeof app>, valorLiquido?: string) => servidor.request(
      `/api/pessoas/${id}/vinculos/${chave}/recorrencia-folha`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ habilitada: true, vigencia: "2026-12-01", valorLiquido }),
      },
    );
    expect((await restrito.request("/api/pessoas?participacao=NA_FOLHA")).status).toBe(403);
    expect((await alterar(restrito, "2300.15")).status).toBe(403);
    expect(mocks.recorrencia).not.toHaveBeenCalled();
    expect((await restrito.request("/api/pessoas")).status).toBe(200);
    expect(mocks.listar).toHaveBeenLastCalledWith({ q: "", situacao: "ATIVOS", pagina: 1 }, 7, true, false);
    expect((await autorizado.request("/api/pessoas?participacao=NA_FOLHA")).status).toBe(200);
    expect(mocks.listar).toHaveBeenLastCalledWith({ q: "", situacao: "ATIVOS", pagina: 1, participacao: "NA_FOLHA" }, 7, true, true);
    expect((await alterar(autorizado, "0")).status).toBe(422);
    mocks.recorrencia.mockResolvedValue({ habilitada: true, vigencia: "2026-12-01", valorLiquido: "2300.15" });
    expect((await alterar(autorizado, "2300.15")).status).toBe(201);
    expect(mocks.recorrencia).toHaveBeenCalledWith({ propriedadeId: 7, autorId: 57 }, id, chave, {
      habilitada: true, vigencia: "2026-12-01", valorLiquido: "2300.15",
    });
  });
});

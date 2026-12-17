import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  ler: vi.fn(), escrever: vi.fn(), historico: vi.fn(), coletivo: vi.fn(), afericoes: vi.fn(), registrar: vi.fn(), alterar: vi.fn(),
}));
vi.mock("../../db.js", () => ({ prisma: {} }));
vi.mock("../../services/propriedade.js", async original => ({ ...await original<typeof import("../../services/propriedade.js")>(), resolverEscopoLeitura: m.ler, resolverEscopoEscrita: m.escrever }));
vi.mock("../../services/pecuaria/leite/historico.js", () => ({ consultarHistoricoProdutivo: m.historico }));
vi.mock("../../services/pecuaria/leite/controle-historico.js", () => ({ consultarControlesColetivosLeite: m.coletivo }));
vi.mock("../../services/pecuaria/leite/afericoes.js", () => ({
  consultarAfericoesAnimal: m.afericoes, registrarAfericaoAnimal: m.registrar, alterarAfericaoAnimal: m.alterar,
}));
import { AfericaoLeiteError } from "../../services/pecuaria/leite/afericoes.calc.js";
import { leiteHistoricoRouter } from "./leite-historico.js";
const id = "10000000-0000-4000-8000-000000000001";
function app(autenticado = true, pecuaria = true, lancar = false) { return new Hono().use("*", async (c, next) => { if (autenticado) c.set("usuario" as never, { id: 7, dono: false, areas: [pecuaria ? "pecuaria" : "financeiro"], flags: lancar ? ["lancar"] : [], abas: [] } as never); await next(); }).route("/", leiteHistoricoRouter); }
beforeEach(() => { vi.clearAllMocks(); m.ler.mockResolvedValue(2); m.historico.mockResolvedValue({ itens: [] }); });
it("exige sessão/área, mas permite leitura sem lançamento ou acesso financeiro", async () => {
  expect((await app(false).request(`/animais/${id}`)).status).toBe(401);
  expect((await app(true, false).request(`/animais/${id}`)).status).toBe(403);
  expect((await app().request(`/animais/${id}?inicio=2026-10-01&fim=2026-10-19`)).status).toBe(200);
  expect(m.historico).toHaveBeenCalledWith(2, id, { inicio: "2026-10-01", fim: "2026-10-19", pagina: 1, tamanho: 20 });
});
it("não aceita leitura consolidada sem sítio nem intervalos impossíveis", async () => {
  m.ler.mockResolvedValue(null);
  expect((await app().request(`/animais/${id}`)).status).toBe(422);
  expect(m.historico).not.toHaveBeenCalled();
  expect((await app().request(`/animais/${id}?inicio=2026-02-30`)).status).toBe(422);
});
it("é somente leitura e valida identidade antes de buscar fatos", async () => {
  expect((await app().request(`/animais/${id}`, { method: "POST" })).status).toBe(404);
  expect((await app().request("/animais/invalido")).status).toBe(400);
  expect(m.historico).not.toHaveBeenCalled();
});

it("agregados coletivos exigem sessão e área; sem sítio consultam todos os sítios", async () => {
  const caminho = "/controles-historicos/coletivos?inicio=2024-10-01&fim=2024-10-31&pagina=2&tamanho=5";
  m.coletivo.mockResolvedValue({ itens: [], total: 0 });
  expect((await app(false).request(caminho)).status).toBe(401);
  expect((await app(true, false).request(caminho)).status).toBe(403);
  expect((await app().request(caminho)).status).toBe(200);
  expect(m.coletivo).toHaveBeenCalledWith(2, { inicio: "2024-10-01", fim: "2024-10-31", pagina: 2, tamanho: 5 });
  m.ler.mockResolvedValue(null);
  expect((await app().request(caminho)).status).toBe(200);
  expect(m.coletivo).toHaveBeenLastCalledWith(null, { inicio: "2024-10-01", fim: "2024-10-31", pagina: 2, tamanho: 5 });
});
it("consulta coletiva rejeita datas/paginação inválidas e escopo vindo da query", async () => {
  for (const query of ["", "inicio=2024-02-30&fim=2024-03-31", "inicio=2024-10-31&fim=2024-10-01", "inicio=2020-01-01&fim=2024-10-31", "inicio=2024-10-01&fim=2024-10-31&tamanho=101", "inicio=2024-10-01&fim=2024-10-31&propriedadeId=99"])
    expect((await app().request(`/controles-historicos/coletivos?${query}`)).status).toBe(422);
  expect(m.coletivo).not.toHaveBeenCalled();
  expect((await app().request("/controles-historicos/coletivos", { method: "POST" })).status).toBe(404);
});


it("autoriza consultar as aferições consolidadas e informa a permissão do perfil", async () => {
  m.ler.mockResolvedValue(null);
  m.afericoes.mockResolvedValue({ itens: [] });
  const caminho = `/animais/${id}/afericoes?lactacaoId=${id}&pagina=2&tamanho=50`;
  expect((await app(false).request(caminho)).status).toBe(401);
  expect((await app(true, false).request(caminho)).status).toBe(403);
  expect((await app().request(caminho)).status).toBe(200);
  expect(m.afericoes).toHaveBeenCalledWith({ animalId: id, propriedadeId: null }, { lactacaoId: id, pagina: 2, tamanho: 50 }, false);
  expect((await app(true, true, true).request(caminho)).status).toBe(200);
  expect(m.afericoes).toHaveBeenLastCalledWith({ animalId: id, propriedadeId: null }, { lactacaoId: id, pagina: 2, tamanho: 50 }, true);
});

it("exige permissão e sítio nas escritas e devolve duplicidade passível de confirmação", async () => {
  const caminho = `/animais/${id}/afericoes`;
  const total = { data: "2025-01-02", litros: 0, chaveIdempotencia: id };
  const post = (body: object) => ({ method: "POST", headers: { "Content-Type": "application/json", "X-Propriedade-Id": "7" }, body: JSON.stringify(body) });
  expect((await app().request(caminho, post(total))).status).toBe(403);
  expect(m.escrever).not.toHaveBeenCalled();
  expect((await app(true, true, true).request(caminho, post({ ...total, litros: 1.1234 }))).status).toBe(422);
  m.escrever.mockResolvedValue(7);
  m.registrar.mockRejectedValueOnce(new AfericaoLeiteError("AFERICAO_DUPLICADA", "Confirme outra aferição"));
  const duplicada = await app(true, true, true).request(caminho, post(total));
  expect(duplicada.status).toBe(409);
  expect(await duplicada.json()).toMatchObject({ code: "AFERICAO_DUPLICADA" });
  expect(m.registrar).toHaveBeenCalledWith({ animalId: id, propriedadeId: 7, usuarioId: 7 }, total);
  m.registrar.mockResolvedValueOnce({ id });
  expect((await app(true, true, true).request(caminho, post({ ...total, confirmarDuplicidade: true }))).status).toBe(201);

  const alteracao = { versaoEsperada: 2, motivo: "Revisão solicitada" };
  const anular = { ...post(alteracao), method: "DELETE" };
  expect((await app().request(`${caminho}/${id}`, anular)).status).toBe(403);
  m.alterar.mockResolvedValueOnce({ id, estado: "EXCLUIDO" });
  expect((await app(true, true, true).request(`${caminho}/${id}`, anular)).status).toBe(200);
  expect(m.alterar).toHaveBeenCalledWith({ animalId: id, propriedadeId: 7, usuarioId: 7 }, id, alteracao, "ANULACAO");
});

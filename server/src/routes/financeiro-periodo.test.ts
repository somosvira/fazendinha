import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(), realizados: vi.fn(), balanco: vi.fn(), detalheBalanco: vi.fn(), compromissos: vi.fn(), leitura: vi.fn(),
}));
vi.mock("../services/financeiro/dashboard.js", () => ({ obterDashboard: mocks.dashboard }));
vi.mock("../services/financeiro/lancamentos-realizados.js", () => ({
  listarRealizadosDoPeriodo: mocks.realizados, listarLancamentosBalanco: mocks.balanco, obterDetalheLancamentoBalanco: mocks.detalheBalanco,
}));
vi.mock("../services/financeiro/operacoes.js", () => ({ envolveAnimais: () => false, contarAnimaisOperacao: async () => 0, listarCompromissos: mocks.compromissos }));
vi.mock("../services/propriedade.js", async importOriginal => ({
  ...await importOriginal<typeof import("../services/propriedade.js")>(),
  resolverEscopoLeitura: mocks.leitura, resolverEscopoEscrita: vi.fn(),
}));
import { financeiroRouter } from "./financeiro.js";
const criarApp = (flags: string[], abas: string[] = [], dono = false) => new Hono().use("*", async (c, next) => { c.set("usuario" as never, { dono, flags, abas, areas: ["financeiro"] } as never); await next(); }).route("/", financeiroRouter);
const app = criarApp(["verValores"]);
const idBalanco = "3a2b399c-5327-47db-a7aa-a43a438f4f3f";
const urlBalanco = "/financeiro/lancamentos-realizados?inicio=2026-09-12&fim=2026-09-15&visao=balanco";
const urlDetalheBalanco = `/financeiro/lancamentos-realizados/${idBalanco}`;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.dashboard.mockResolvedValue({});
  mocks.realizados.mockResolvedValue([]);
  mocks.balanco.mockResolvedValue([]);
  mocks.detalheBalanco.mockResolvedValue({ lancamento: { id: idBalanco } });
  mocks.compromissos.mockResolvedValue([]);
  mocks.leitura.mockResolvedValue(8);
});
it.each(["dashboard", "compromissos"])("%s passa período inclusivo e escopo autorizado ao serviço", async route => {
  const response = await app.request(`/financeiro/${route}?inicio=2026-09-12&fim=2026-09-15`);
  expect(response.status).toBe(200);
  if (route === "dashboard") expect(mocks.dashboard).toHaveBeenCalledWith(8, new Date("2026-09-12T00:00:00Z"), new Date("2026-09-15T23:59:59.999Z"));
  else expect(mocks.compromissos).toHaveBeenCalledWith(8, { inicio: new Date("2026-09-12T00:00:00Z"), fim: new Date("2026-09-15T23:59:59.999Z") });
});
it("realizados usa o mesmo período inclusivo e escopo do painel", async () => {
  const response = await app.request("/financeiro/lancamentos-realizados?inicio=2026-09-12&fim=2026-09-15");
  expect(response.status).toBe(200);
  expect(mocks.realizados).toHaveBeenCalledWith(8, new Date("2026-09-12T00:00:00Z"), new Date("2026-09-15T23:59:59.999Z"));
});
it("protege realizados para usuário sem verValores", async () => {
  const response = await criarApp([]).request("/financeiro/lancamentos-realizados?inicio=2026-09-12&fim=2026-09-15");
  expect(response.status).toBe(403);
  expect(mocks.realizados).not.toHaveBeenCalled();
});
it.each([null, 8])("consulta Balanço usando o escopo explícito do seletor (%s)", async propriedadeId => {
  const contexto = propriedadeId == null ? {} : { headers: { "X-Propriedade-Id": String(propriedadeId) } };
  const api = criarApp(["verValores"], ["caixinha"]);
  const resultado = await api.request(urlBalanco, contexto);
  expect(resultado.status).toBe(200);
  expect(resultado.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.balanco).toHaveBeenCalledWith(propriedadeId, new Date("2026-09-12T00:00:00Z"), new Date("2026-09-15T23:59:59.999Z"));
  const detalhe = await api.request(urlDetalheBalanco, contexto);
  expect(detalhe.status).toBe(200);
  expect(detalhe.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.detalheBalanco).toHaveBeenCalledWith(propriedadeId, idBalanco);
  expect(mocks.leitura).not.toHaveBeenCalled();
  expect(mocks.realizados).not.toHaveBeenCalled();
});
it.each([
  { flags: ["verValores"], abas: [] },
  { flags: [], abas: ["caixinha"] },
])("protege lista e detalhe quando falta uma autorização do Balanço", async ({ flags, abas }) => {
  const api = criarApp(flags, abas);
  expect((await api.request(urlBalanco)).status).toBe(403);
  expect((await api.request(urlDetalheBalanco)).status).toBe(403);
  expect(mocks.balanco).not.toHaveBeenCalled();
  expect(mocks.detalheBalanco).not.toHaveBeenCalled();
});
it("permite ao dono e valida o escopo e o identificador antes de acessar os dados", async () => {
  const api = criarApp([], [], true);
  expect((await api.request(urlBalanco, { headers: { "X-Propriedade-Id": "inválido" } })).status).toBe(422);
  expect((await api.request("/financeiro/lancamentos-realizados/inválido")).status).toBe(422);
  expect(mocks.balanco).not.toHaveBeenCalled();
  expect(mocks.detalheBalanco).not.toHaveBeenCalled();
  expect((await api.request(urlDetalheBalanco)).status).toBe(200);
});
it.each(["inicio=2026-09-15&fim=2026-09-12", "inicio=2026-02-30&fim=2026-03-01", "inicio=inválido&fim=2026-09-15", "inicio=2026-09-12"])("recusa intervalo inválido: %s", async query => {
  const response = await app.request(`/financeiro/dashboard?${query}`);
  expect(response.status).toBe(422);
  expect(mocks.dashboard).not.toHaveBeenCalled();
});

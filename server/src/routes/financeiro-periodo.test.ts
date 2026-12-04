import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ dashboard: vi.fn(), realizados: vi.fn(), compromissos: vi.fn(), leitura: vi.fn() }));
vi.mock("../services/financeiro/dashboard.js", () => ({ obterDashboard: mocks.dashboard }));
vi.mock("../services/financeiro/lancamentos-realizados.js", () => ({ listarRealizadosDoPeriodo: mocks.realizados }));
vi.mock("../services/financeiro/operacoes.js", () => ({ envolveAnimais: () => false, contarAnimaisOperacao: async () => 0, listarCompromissos: mocks.compromissos }));
vi.mock("../services/propriedade.js", () => ({ resolverEscopoLeitura: mocks.leitura, resolverEscopoEscrita: vi.fn() }));
import { financeiroRouter } from "./financeiro.js";
const criarApp = (flags: string[]) => new Hono().use("*", async (c, next) => { c.set("usuario" as never, { dono: false, flags, areas: ["financeiro"] } as never); await next(); }).route("/", financeiroRouter);
const app = criarApp(["verValores"]);
beforeEach(() => { vi.clearAllMocks(); mocks.dashboard.mockResolvedValue({}); mocks.realizados.mockResolvedValue([]); mocks.compromissos.mockResolvedValue([]); mocks.leitura.mockResolvedValue(8); });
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
it.each(["inicio=2026-09-15&fim=2026-09-12", "inicio=2026-02-30&fim=2026-03-01", "inicio=inválido&fim=2026-09-15", "inicio=2026-09-12"])("recusa intervalo inválido: %s", async query => {
  const response = await app.request(`/financeiro/dashboard?${query}`);
  expect(response.status).toBe(422);
  expect(mocks.dashboard).not.toHaveBeenCalled();
});

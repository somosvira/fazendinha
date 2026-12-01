import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({ registrar: vi.fn(), escrita: vi.fn(), leitura: vi.fn(), opcoes: vi.fn(), criarParceiro: vi.fn(), listarCond: vi.fn(), detalhe: vi.fn(), ajustar: vi.fn(), listarArr: vi.fn() }));
vi.mock("../services/leiloes/arremates.js", () => ({ registrarArremate: mocks.registrar }));
vi.mock("../services/leiloes/condominios.js", () => ({ listarCondominios: mocks.listarCond, detalheCondominio: mocks.detalhe, ajustarComposicao: mocks.ajustar, listarArremates: mocks.listarArr }));
vi.mock("../services/leiloes/opcoes.js", () => ({ opcoesLeiloes: mocks.opcoes, criarParceiroLeilao: mocks.criarParceiro }));
vi.mock("../services/propriedade.js", () => ({ resolverEscopoEscrita: mocks.escrita, resolverEscopoLeitura: mocks.leitura }));
import { leiloesRouter } from "./leiloes.js";

function app(usuario: { areas: string[]; flags: string[] } | null) {
  return new Hono().use("*", async (c, next) => {
    if (usuario) c.set("usuario" as never, { id: 7, dono: false, abas: [], status: "ATIVO", ...usuario } as never);
    await next();
  }).route("/", leiloesRouter);
}
const headers = { "content-type": "application/json" };
const corpo = (cotas: unknown) => JSON.stringify({
  leilao: { nome: "Leilão Elite", data: "2026-11-28", lote: "12", leiloeiraId: uid(1) },
  animal: { destino: "FORA", custodianteId: uid(2), nome: "Aurora", sexo: "F" },
  lance: { valorParcela: 32000, parcelas: 30, comissaoPct: 5 },
  pagamento: { primeiroVencimento: "2027-01-05" },
  cotas,
  centroCustoId: uid(3),
});
const cotasOk = [{ propria: true, percentual: "50" }, { parceiroId: uid(2), percentual: "50" }];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.escrita.mockResolvedValue(3); mocks.leitura.mockResolvedValue(3);
  mocks.registrar.mockResolvedValue({ arremateId: uid(9), operacaoId: uid(8), condominioId: uid(7) });
});

describe("POST /leiloes/arremates", () => {
  it("exige a área Leilões", async () => {
    const r = await app({ areas: ["financeiro", "pecuaria"], flags: ["lancar"] }).request("/leiloes/arremates", { method: "POST", headers, body: corpo(cotasOk) });
    expect(r.status).toBe(403);
    expect(mocks.registrar).not.toHaveBeenCalled();
  });

  it("exige permissão de lançar", async () => {
    const r = await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/arremates", { method: "POST", headers, body: corpo(cotasOk) });
    expect(r.status).toBe(403);
  });

  it("recusa percentuais que não fecham 100% com 422 e mensagem em português", async () => {
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request("/leiloes/arremates", { method: "POST", headers, body: corpo([{ propria: true, percentual: "50" }, { parceiroId: uid(2), percentual: "49,9999" }]) });
    expect(r.status).toBe(422);
    expect((await r.json()).error).toBe("Os percentuais dos sócios precisam somar 100%");
  });

  it("registra no sítio do escopo com o autor da sessão", async () => {
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request("/leiloes/arremates", { method: "POST", headers, body: corpo(cotasOk) });
    expect(r.status).toBe(201);
    expect(mocks.registrar).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 3 }), 7);
  });
});

describe("GET /leiloes/opcoes", () => {
  it("responde a quem tem só a área Leilões", async () => {
    mocks.opcoes.mockResolvedValue({ parceiros: [], centrosCusto: [], categorias: [] });
    const r = await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/opcoes");
    expect(r.status).toBe(200);
  });
});

describe("condomínios", () => {
  it("lista com valores só para quem tem verValores, mesmo sem a área Financeiro", async () => {
    mocks.listarCond.mockResolvedValue([]);
    await app({ areas: ["leiloes"], flags: ["verValores"] }).request("/leiloes/condominios?situacao=encerrados");
    expect(mocks.listarCond).toHaveBeenLastCalledWith(3, "encerrados", true);
    await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/condominios");
    expect(mocks.listarCond).toHaveBeenLastCalledWith(3, "ativos", false);
  });

  it("ajuste de percentuais exige lançar e valida motivo", async () => {
    const id = uid(5);
    const semPermissao = await app({ areas: ["leiloes"], flags: [] }).request(`/leiloes/condominios/${id}/composicoes`, { method: "POST", headers, body: "{}" });
    expect(semPermissao.status).toBe(403);
    const semMotivo = await app({ areas: ["leiloes"], flags: ["lancar"] }).request(`/leiloes/condominios/${id}/composicoes`, { method: "POST", headers, body: JSON.stringify({ vigenteDesde: "2026-12-01", motivo: "", cotas: [{ propria: true, percentual: "50" }, { parceiroId: uid(2), percentual: "50" }] }) });
    expect(semMotivo.status).toBe(422);
    expect(mocks.ajustar).not.toHaveBeenCalled();
  });

  it("ajuste grava só no sítio do escopo de escrita (nunca no consolidado de leitura)", async () => {
    mocks.leitura.mockResolvedValue(null);
    mocks.escrita.mockResolvedValue(5);
    mocks.ajustar.mockResolvedValue({ id: uid(5) });
    const corpo = { propriedadeId: 5, vigenteDesde: "2026-12-01", motivo: "Acerto entre sócios", cotas: [{ propria: true, percentual: "50" }, { parceiroId: uid(2), percentual: "50" }] };
    const r = await app({ areas: ["leiloes"], flags: ["lancar", "verValores"] }).request(`/leiloes/condominios/${uid(5)}/composicoes`, { method: "POST", headers, body: JSON.stringify(corpo) });
    expect(r.status).toBe(201);
    expect(mocks.escrita).toHaveBeenCalledWith(expect.anything(), 5);
    expect(mocks.ajustar).toHaveBeenCalledWith(uid(5), expect.objectContaining({ motivo: "Acerto entre sócios" }), 7, 5);
  });
});

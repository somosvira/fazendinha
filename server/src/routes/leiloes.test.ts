import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({ registrar: vi.fn(), escrita: vi.fn(), leitura: vi.fn(), opcoes: vi.fn(), criarParceiro: vi.fn(), listarCond: vi.fn(), detalhe: vi.fn(), ajustar: vi.fn(), listarArr: vi.fn(), receber: vi.fn(), listarProp: vi.fn(), detalheProp: vi.fn(), descartar: vi.fn(), link: vi.fn(), lerConfig: vi.fn(), salvarConfig: vi.fn(), listarAtivos: vi.fn(), contagem: vi.fn(), nascimento: vi.fn(), perda: vi.fn(), resultado: vi.fn(), transferencia: vi.fn(), recebimento: vi.fn() }));
vi.mock("../services/leiloes/ativos.js", () => ({ listarAtivos: mocks.listarAtivos, contagemAtivos: mocks.contagem, registrarNascimentoPrenhez: mocks.nascimento, registrarPerdaAtivo: mocks.perda, registrarResultadoAspiracao: mocks.resultado, transferirEmbrioes: mocks.transferencia, receberLoteNoSitio: mocks.recebimento }));
vi.mock("../services/leiloes/caixa.js", () => ({ receberDocumento: mocks.receber, listarPropostas: mocks.listarProp, detalheProposta: mocks.detalheProp, descartarProposta: mocks.descartar, linkDocumento: mocks.link, lerConfiguracao: mocks.lerConfig, salvarConfiguracao: mocks.salvarConfig, MAX_DOCUMENTO_ARREMATE_BYTES: 10 * 1024 * 1024 }));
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

describe("caixa de arremates", () => {
  const form = (arquivo: Blob | null, extra: Record<string, string> = {}) => {
    const f = new FormData();
    if (arquivo) f.set("arquivo", arquivo, "nota.pdf");
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  };
  const pdf = new Blob(["%PDF-1.7 nota"], { type: "application/pdf" });

  it("enviar documento exige lançar", async () => {
    const r = await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/documentos", { method: "POST", body: form(pdf) });
    expect(r.status).toBe(403);
    expect(mocks.receber).not.toHaveBeenCalled();
  });

  it("enviar documento grava no sítio de escrita com o autor e responde 201", async () => {
    mocks.receber.mockResolvedValue({ propostaId: uid(5), situacao: "PARA_CONFERIR", duplicado: false });
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request("/leiloes/documentos", { method: "POST", body: form(pdf, { propriedadeId: "3" }) });
    expect(r.status).toBe(201);
    expect(mocks.escrita).toHaveBeenCalledWith(expect.anything(), 3);
    const [entrada] = mocks.receber.mock.calls[0];
    expect(entrada).toMatchObject({ propriedadeId: 3, usuarioId: 7, nome: "nota.pdf", origem: "UPLOAD" });
    expect(Buffer.isBuffer(entrada.buffer)).toBe(true);
  });

  it("o mesmo arquivo de novo responde 200 com a proposta existente", async () => {
    mocks.receber.mockResolvedValue({ propostaId: uid(5), situacao: "PARA_CONFERIR", duplicado: true });
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request("/leiloes/documentos", { method: "POST", body: form(pdf) });
    expect(r.status).toBe(200);
  });

  it("sem arquivo responde 422 em português", async () => {
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request("/leiloes/documentos", { method: "POST", body: form(null) });
    expect(r.status).toBe(422);
    expect((await r.json()).error).toBe("Envie o PDF ou a foto do documento");
  });

  it("lista e detalha propostas com valores só para verValores", async () => {
    mocks.listarProp.mockResolvedValue([]); mocks.detalheProp.mockResolvedValue({ id: uid(5) });
    await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/propostas?situacao=todas");
    expect(mocks.listarProp).toHaveBeenCalledWith(3, "todas", false);
    await app({ areas: ["leiloes"], flags: ["verValores"] }).request(`/leiloes/propostas/${uid(5)}`);
    expect(mocks.detalheProp).toHaveBeenCalledWith(uid(5), 3, true);
  });

  it("descartar exige lançar e grava no sítio de escrita", async () => {
    const negado = await app({ areas: ["leiloes"], flags: [] }).request(`/leiloes/propostas/${uid(5)}/descartar`, { method: "POST", headers, body: JSON.stringify({ motivo: "Lote repetido" }) });
    expect(negado.status).toBe(403);
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request(`/leiloes/propostas/${uid(5)}/descartar`, { method: "POST", headers, body: JSON.stringify({ motivo: "Lote repetido" }) });
    expect(r.status).toBe(200);
    expect(mocks.descartar).toHaveBeenCalledWith(uid(5), 3, "Lote repetido", 7);
  });

  it("o arquivo do documento exige verValores (a nota mostra valores)", async () => {
    mocks.link.mockResolvedValue({ url: "https://r2/x", mimeType: "application/pdf", nome: "nota.pdf" });
    expect((await app({ areas: ["leiloes"], flags: [] }).request(`/leiloes/documentos/${uid(4)}/arquivo`)).status).toBe(403);
    const r = await app({ areas: ["leiloes"], flags: ["verValores"] }).request(`/leiloes/documentos/${uid(4)}/arquivo`);
    expect(await r.json()).toMatchObject({ url: "https://r2/x" });
  });

  it("configuração: ler para todos da área, salvar exige lançar", async () => {
    mocks.lerConfig.mockResolvedValue({ documentosComprador: [] });
    mocks.salvarConfig.mockResolvedValue({ documentosComprador: ["12345678909"] });
    expect((await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/configuracao")).status).toBe(200);
    const body = JSON.stringify({ documentosComprador: ["123.456.789-09"] });
    expect((await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/configuracao", { method: "PUT", headers, body })).status).toBe(403);
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request("/leiloes/configuracao", { method: "PUT", headers, body });
    expect(r.status).toBe(200);
    expect(mocks.salvarConfig).toHaveBeenCalledWith({ documentosComprador: ["123.456.789-09"] }, 7);
  });
});

describe("ativos de genética", () => {
  it("lista com a contagem das abas, valores só com verValores", async () => {
    mocks.listarAtivos.mockResolvedValue([]); mocks.contagem.mockResolvedValue({ PRENHEZ: { total: 0, atrasadas: 0 } });
    const r = await app({ areas: ["leiloes"], flags: [] }).request("/leiloes/ativos?tipo=PRENHEZ&situacao=todos");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ itens: [], contagem: { PRENHEZ: { total: 0 } } });
    expect(mocks.listarAtivos).toHaveBeenCalledWith(3, { tipo: "PRENHEZ", situacao: "todos" }, false, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it("nascimento e perda exigem lançar e gravam no sítio de escrita", async () => {
    const corpo = JSON.stringify({ data: "2026-11-28", sexo: "F", destino: { onde: "FORA", custodianteId: uid(2) } });
    expect((await app({ areas: ["leiloes"], flags: [] }).request(`/leiloes/ativos/${uid(5)}/nascimento`, { method: "POST", headers, body: corpo })).status).toBe(403);
    mocks.nascimento.mockResolvedValue({ criaAnimalId: null, criaGenitorExternoId: "g", condominioId: "c" });
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request(`/leiloes/ativos/${uid(5)}/nascimento`, { method: "POST", headers, body: corpo });
    expect(r.status).toBe(201);
    expect(mocks.nascimento).toHaveBeenCalledWith(uid(5), expect.objectContaining({ sexo: "F" }), 3, 7);
    mocks.perda.mockResolvedValue(undefined);
    const p = await app({ areas: ["leiloes"], flags: ["lancar"] }).request(`/leiloes/ativos/${uid(5)}/perda`, { method: "POST", headers, body: JSON.stringify({ data: "2026-11-28", motivo: "Aborto" }) });
    expect(p.status).toBe(200);
    expect(mocks.perda).toHaveBeenCalledWith(uid(5), expect.objectContaining({ motivo: "Aborto" }), 3, 7);
  });
});

describe("aspiração e embriões", () => {
  it("resultado e transferência exigem lançar e gravam no sítio de escrita", async () => {
    const corpo = JSON.stringify({ data: "2026-12-18", viaveis: 0 });
    expect((await app({ areas: ["leiloes"], flags: [] }).request(`/leiloes/ativos/${uid(5)}/resultado`, { method: "POST", headers, body: corpo })).status).toBe(403);
    mocks.resultado.mockResolvedValue({ prenhezes: [], loteId: null });
    expect((await app({ areas: ["leiloes"], flags: ["lancar"] }).request(`/leiloes/ativos/${uid(5)}/resultado`, { method: "POST", headers, body: corpo })).status).toBe(201);
    expect(mocks.resultado).toHaveBeenCalledWith(uid(5), expect.objectContaining({ viaveis: 0 }), 3, 7);
    mocks.transferencia.mockResolvedValue({ prenhezes: ["p"], disponivel: 1 });
    const t = await app({ areas: ["leiloes"], flags: ["lancar"] }).request(`/leiloes/ativos/${uid(5)}/transferencia`, { method: "POST", headers, body: JSON.stringify({ data: "2026-12-01", quantidade: 1, custodianteId: uid(2) }) });
    expect(t.status).toBe(201);
    expect(mocks.transferencia).toHaveBeenCalledWith(uid(5), expect.objectContaining({ quantidade: 1 }), 3, 7);
  });

  it("receber o lote no sítio exige lançar e grava no sítio de escrita", async () => {
    const corpo = JSON.stringify({ data: "2026-12-01", categoriaId: uid(8) });
    expect((await app({ areas: ["leiloes"], flags: [] }).request(`/leiloes/ativos/${uid(5)}/recebimento`, { method: "POST", headers, body: corpo })).status).toBe(403);
    mocks.recebimento.mockResolvedValue({ materialId: "m", produtoId: "p", quantidade: 9 });
    const r = await app({ areas: ["leiloes"], flags: ["lancar"] }).request(`/leiloes/ativos/${uid(5)}/recebimento`, { method: "POST", headers, body: corpo });
    expect(r.status).toBe(201);
    expect(mocks.recebimento).toHaveBeenCalledWith(uid(5), expect.objectContaining({ categoriaId: uid(8) }), 3, 7);
  });
});

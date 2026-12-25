import { describe, expect, it, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import { Prisma } from "@prisma/client";
import type { UsuarioContexto } from "../../services/auth/sessao.js";

// Só o gate de permissão (achado 2) é exercitado aqui — os services reais ficam
// mockados para o teste não depender de banco.
const mocks = vi.hoisted(() => ({
  listar: vi.fn(),
  desfazerLocalizacao: vi.fn(),
  desfazerMovimentacao: vi.fn(),
  movimentacoesDoLote: vi.fn(),
  listarMovimentacoes: vi.fn(),
  buscarMovimentacao: vi.fn(),
  leitura: vi.fn(),
  darBaixa: vi.fn(),
  regularizarBaixaHistorica: vi.fn(),
  revisarClassificacaoBaixa: vi.fn(),
  estornarBaixa: vi.fn(),
  buscarFicha: vi.fn(),
  buscarAuditoriaAnimal: vi.fn(),
  buscarAuditoriaCadastro: vi.fn(),
  buscarResumoLote: vi.fn(),
  buscarPainelGeral: vi.fn(),
  definirFiliacao: vi.fn(),
  listarFilhos: vi.fn(),
  composicaoSugerida: vi.fn(),
  preverComposicao: vi.fn(),
  substituirComposicao: vi.fn(),
  listarGenitores: vi.fn(),
  listarMaterialGenetico: vi.fn(),
  criarMaterialGenetico: vi.fn(),
  editarMaterialGenetico: vi.fn(),
  criarGenitor: vi.fn(),
  editarGenitor: vi.fn(),
  substituirComposicaoGenitor: vi.fn(),
}));

vi.mock("../../services/propriedade.js", () => {
  class PropriedadeError extends Error {
    constructor(public code: "NAO_ENCONTRADO" | "NOME_DUPLICADO" | "ESCOPO_INVALIDO", message: string) { super(message); }
  }
  return { PropriedadeError, resolverEscopoLeitura: mocks.leitura, resolverEscopoEscrita: vi.fn() };
});
vi.mock("../../services/pecuaria/rebanho/animais.js", () => ({
  listar: mocks.listar,
  desfazerLocalizacao: mocks.desfazerLocalizacao,
  desfazerMovimentacao: mocks.desfazerMovimentacao,
  darBaixa: mocks.darBaixa,
  estornarBaixa: mocks.estornarBaixa,
  buscarFicha: mocks.buscarFicha,
  buscarAuditoriaAnimal: mocks.buscarAuditoriaAnimal,
  buscarAuditoriaCadastro: mocks.buscarAuditoriaCadastro,
  definirFiliacao: mocks.definirFiliacao,
  listarFilhos: mocks.listarFilhos,
  composicaoSugerida: mocks.composicaoSugerida,
  preverComposicao: mocks.preverComposicao,
  substituirComposicao: mocks.substituirComposicao,
}));
vi.mock("../../services/pecuaria/rebanho/baixas-historicas.js", () => ({
  regularizarBaixaHistorica: mocks.regularizarBaixaHistorica,
  revisarClassificacaoBaixa: mocks.revisarClassificacaoBaixa,
}));
vi.mock("../../services/pecuaria/rebanho/genitores.js", () => ({
  listarGenitores: mocks.listarGenitores,
  criarGenitor: mocks.criarGenitor,
  editarGenitor: mocks.editarGenitor,
  substituirComposicaoGenitor: mocks.substituirComposicaoGenitor,
}));
vi.mock("../../services/pecuaria/rebanho/materialGenetico.js", () => ({
  listarMaterialGenetico: mocks.listarMaterialGenetico,
  criarMaterialGenetico: mocks.criarMaterialGenetico,
  editarMaterialGenetico: mocks.editarMaterialGenetico,
}));
vi.mock("../../services/pecuaria/rebanho/categorias.js", () => ({
  listarCategorias: vi.fn(),
  criarCategoria: vi.fn(),
  editarCategoria: vi.fn(),
  simularCategorias: vi.fn(),
  reordenarCategorias: vi.fn(),
  restaurarPadroes: vi.fn(),
}));
vi.mock("../../services/pecuaria/rebanho/movimentacoes.js", () => ({
  listarMovimentacoesDoLote: mocks.movimentacoesDoLote,
  listarMovimentacoes: mocks.listarMovimentacoes,
  buscarMovimentacao: mocks.buscarMovimentacao,
}));
vi.mock("../../services/pecuaria/rebanho/lotes.js", () => ({
  listarLotes: vi.fn(),
  criarLote: vi.fn(),
  editarLote: vi.fn(),
  buscarResumoLote: mocks.buscarResumoLote,
}));
vi.mock("../../services/pecuaria/rebanho/racas.js", () => ({
  listarRacas: vi.fn(),
  criarRaca: vi.fn(),
  editarRaca: vi.fn(),
}));
vi.mock("../../services/pecuaria/rebanho/motivos.js", () => ({
  listarMotivosBaixa: vi.fn(),
  criarMotivoBaixa: vi.fn(),
  editarMotivoBaixa: vi.fn(),
}));
vi.mock("../../services/pecuaria/rebanho/painel.js", () => ({
  buscarPainelGeral: mocks.buscarPainelGeral,
}));

import { rebanhoRouter } from "./rebanho.js";
import { RebanhoError } from "../../services/pecuaria/rebanho/regras.js";
import { PropriedadeError } from "../../services/propriedade.js";

const ID = "11111111-1111-1111-1111-111111111111";

const usuario = (p: Partial<UsuarioContexto>): UsuarioContexto => ({
  id: 1, nome: "x", email: "x@x", papel: "consulta", abas: [], areas: [], flags: [], status: "ATIVO", dono: false, ...p,
});

function app(u: UsuarioContexto | null) {
  return new Hono()
    .use("*", async (c, next) => { if (u) c.set("usuario" as never, u as never); await next(); })
    .route("/", rebanhoRouter);
}

const jsonBody = (body: unknown) => ({
  method: "POST" as const,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.leitura.mockResolvedValue(1);
  mocks.listar.mockResolvedValue({ itens: [], total: 0 });
  mocks.desfazerLocalizacao.mockResolvedValue({ ok: true });
  mocks.buscarAuditoriaAnimal.mockResolvedValue({ itens: [], total: 0 });
  mocks.buscarAuditoriaCadastro.mockResolvedValue({ itens: [], total: 0 });
  mocks.buscarResumoLote.mockResolvedValue({ ativos: 0 });
  mocks.buscarPainelGeral.mockResolvedValue({ ativos: 0 });
});

describe("rebanhoRouter — gate de permissão `lancar` (achado 2)", () => {
  it("usuário sem `lancar`: leitura (GET) é permitida", async () => {
    const res = await app(usuario({ flags: [] })).request("/animais");
    expect(res.status).toBe(200);
    expect(mocks.listar).toHaveBeenCalledTimes(1);
  });

  it("usuário sem `lancar`: escrita é bloqueada com 403 e o service não é chamado", async () => {
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/localizacao/desfazer`, jsonBody({ linhaId: ID }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "sem permissão" });
    expect(mocks.desfazerLocalizacao).not.toHaveBeenCalled();
  });

  it.each(["localizacao", "destino"])("recusa desfazer %s sem a linha revisada", async campo => {
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/${campo}/desfazer`, jsonBody({}));
    expect(res.status).toBe(422);
    expect(mocks.desfazerLocalizacao).not.toHaveBeenCalled();
  });

  it("usuário com `lancar`: escrita é permitida", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/localizacao/desfazer`, jsonBody({ linhaId: ID }));
    expect(res.status).toBe(200);
    expect(mocks.desfazerLocalizacao).toHaveBeenCalledTimes(1);
  });

  it("dono: escrita é permitida mesmo sem a flag `lancar`", async () => {
    const res = await app(usuario({ dono: true, flags: [] })).request(`/animais/${ID}/localizacao/desfazer`, jsonBody({ linhaId: ID }));
    expect(res.status).toBe(200);
    expect(mocks.desfazerLocalizacao).toHaveBeenCalledTimes(1);
  });

  it("sem usuário autenticado: escrita responde 401 (antes do gate de permissão)", async () => {
    const res = await app(null).request(`/animais/${ID}/localizacao/desfazer`, jsonBody({ linhaId: ID }));
    expect(res.status).toBe(401);
  });

  it.each([
    ["lotes", () => app(usuario({ flags: [] })).request(`/lotes/${ID}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" })],
    ["raças", () => app(usuario({ flags: [] })).request("/racas", jsonBody({}))],
    ["motivos de baixa", () => app(usuario({ flags: [] })).request("/motivos-baixa", jsonBody({}))],
    ["categorias", () => app(usuario({ flags: [] })).request("/categorias", jsonBody({ nome: "Boi", sexo: "M" }))],
    ["restaurar padrões", () => app(usuario({ flags: [] })).request("/categorias/restaurar-padroes", jsonBody({}))],
    ["categoria manual", () => app(usuario({ flags: [] })).request(`/animais/${ID}/categoria`, jsonBody({ categoriaId: ID, data: "2026-09-01", motivo: "x" }))],
    ["desfazer movimentação", () => app(usuario({ flags: [] })).request(`/movimentacoes/${ID}/desfazer`, jsonBody({ motivo: "engano" }))],
    ["baixa de animal", () => app(usuario({ flags: [] })).request(`/animais/${ID}/baixa`, jsonBody({ data: "2026-09-01", tipo: "VENDA" }))],
    ["estorno de baixa", () => app(usuario({ flags: [] })).request(`/animais/${ID}/baixa/estorno`, jsonBody({ motivo: "engano" }))],
    ["genitores externos", () => app(usuario({ flags: [] })).request("/genitores", jsonBody({ sexo: "M", nome: "Zeus" }))],
    ["material genético", () => app(usuario({ flags: [] })).request("/material-genetico", jsonBody({ tipo: "SEMEN", touro: { tipo: "EXTERNO", id: ID }, produto: { categoriaId: ID } }))],
    ["filiação", () => app(usuario({ flags: [] })).request(`/animais/${ID}/filiacao`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" })],
  ])("também bloqueia escrita em %s sem `lancar`", async (_nome, fazerRequisicao) => {
    const res = await fazerRequisicao();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "sem permissão" });
  });
});

describe("rebanhoRouter — baixa de animal", () => {
  it("com `lancar`, registra a baixa e devolve a ficha", async () => {
    mocks.darBaixa.mockResolvedValue({ id: ID, situacao: "BAIXADO" });
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request(`/animais/${ID}/baixa`, jsonBody({ data: "2026-09-01", tipo: "VENDA" }));
    expect(res.status).toBe(200);
    expect(mocks.darBaixa).toHaveBeenCalledWith({ data: "2026-09-01", tipo: "VENDA", animalId: ID }, 7, 1);
  });

  it("estornar baixa exige motivo", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixa/estorno`, jsonBody({}));
    expect(res.status).toBe(422);
    expect(mocks.estornarBaixa).not.toHaveBeenCalled();
  });
});

describe("rebanhoRouter — movimentações do lote", () => {
  it("histórico do lote é leitura: não exige `lancar` e repassa a página", async () => {
    mocks.movimentacoesDoLote.mockResolvedValue({ itens: [], total: 0 });
    const res = await app(usuario({ flags: [] })).request(`/lotes/${ID}/movimentacoes?page=2`);
    expect(res.status).toBe(200);
    expect(mocks.movimentacoesDoLote).toHaveBeenCalledWith(ID, 1, 2);
  });

  it("desfazer movimentação exige motivo", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request(`/movimentacoes/${ID}/desfazer`, jsonBody({}));
    expect(res.status).toBe(422);
    expect(mocks.desfazerMovimentacao).not.toHaveBeenCalled();
  });

  it("desfazer movimentação com `lancar` chama o service com o motivo", async () => {
    mocks.desfazerMovimentacao.mockResolvedValue({ desfeitos: 2 });
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request(`/movimentacoes/${ID}/desfazer`, jsonBody({ motivo: "engano" }));
    expect(res.status).toBe(200);
    expect(mocks.desfazerMovimentacao).toHaveBeenCalledWith(ID, "engano", 7, 1);
  });
});

describe("rebanhoRouter — histórico geral de movimentações", () => {
  it("lista com filtros convertidos e sem exigir `lancar`", async () => {
    mocks.listarMovimentacoes.mockResolvedValue({ itens: [], total: 0 });
    const res = await app(usuario({ flags: [] })).request(`/movimentacoes?loteId=${ID}&dataDe=2026-01-01&incluirDesfeitas=false&page=2`);
    expect(res.status).toBe(200);
    expect(mocks.listarMovimentacoes).toHaveBeenCalledWith(
      { loteId: ID, dataDe: "2026-01-01", incluirDesfeitas: false, page: 2, pageSize: 20 }, 1,
    );
  });

  it("data inválida é 422", async () => {
    const res = await app(usuario({ flags: [] })).request("/movimentacoes?dataDe=ontem");
    expect(res.status).toBe(422);
  });

  it("detalhe da movimentação repassa id e escopo", async () => {
    mocks.buscarMovimentacao.mockResolvedValue({ id: ID, animais: [] });
    const res = await app(usuario({ flags: [] })).request(`/movimentacoes/${ID}`);
    expect(res.status).toBe(200);
    expect(mocks.buscarMovimentacao).toHaveBeenCalledWith(ID, 1);
  });
});

describe("rebanhoRouter — escritas simultâneas viram 409, não 500 (A2)", () => {
  const erroPrisma = (code: string) => new Prisma.PrismaClientKnownRequestError("corrida", { code, clientVersion: "6", meta: {} });

  it("P2002 (índice parcial de linha aberta, duplo clique) vira 409 CONFLITO", async () => {
    mocks.darBaixa.mockRejectedValue(erroPrisma("P2002"));
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixa`, jsonBody({ data: "2026-09-01", tipo: "VENDA" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Registro alterado ao mesmo tempo por outra pessoa. Recarregue e tente de novo.", code: "CONFLITO" });
  });

  it("P2025 (registro sumiu entre a leitura e a escrita) vira 409 CONFLITO", async () => {
    mocks.desfazerMovimentacao.mockRejectedValue(erroPrisma("P2025"));
    const res = await app(usuario({ flags: ["lancar"] })).request(`/movimentacoes/${ID}/desfazer`, jsonBody({ motivo: "engano" }));
    expect(res.status).toBe(409);
    const corpo = await res.json();
    expect(corpo.code).toBe("CONFLITO");
    expect(corpo.error).toMatch(/Recarregue/);
  });

  it("P2034 (deadlock/conflito de escrita) vira 409 CONFLITO", async () => {
    mocks.estornarBaixa.mockRejectedValue(erroPrisma("P2034"));
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixa/estorno`, jsonBody({ motivo: "engano" }));
    expect(res.status).toBe(409);
  });

  it("linha fechada por outra transação (exigirAfetadas) sai como 409 com a mensagem do service", async () => {
    mocks.desfazerLocalizacao.mockRejectedValue(new RebanhoError("CONFLITO", "O animal foi alterado enquanto você salvava. Recarregue e tente de novo."));
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/localizacao/desfazer`, jsonBody({ linhaId: ID }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "O animal foi alterado enquanto você salvava. Recarregue e tente de novo.", code: "CONFLITO" });
  });

  it("outro erro do Prisma continua 500", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.darBaixa.mockRejectedValue(erroPrisma("P2003"));
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixa`, jsonBody({ data: "2026-09-01", tipo: "VENDA" }));
    expect(res.status).toBe(500);
    erro.mockRestore();
  });
});

describe("rebanhoRouter — X-Propriedade-Id inválido vira 400, não 500 (S2)", () => {
  it("resolverEscopoLeitura rejeitando com ESCOPO_INVALIDO vira 400 numa leitura", async () => {
    mocks.leitura.mockRejectedValue(new PropriedadeError("ESCOPO_INVALIDO", "X-Propriedade-Id inválido: informe um número inteiro positivo"));
    const res = await app(usuario({ flags: [] })).request("/animais");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "X-Propriedade-Id inválido: informe um número inteiro positivo", code: "ESCOPO_INVALIDO" });
  });

  it("resolverEscopoLeitura rejeitando com ESCOPO_INVALIDO vira 400 numa escrita", async () => {
    mocks.leitura.mockRejectedValue(new PropriedadeError("ESCOPO_INVALIDO", "X-Propriedade-Id inválido: informe um número inteiro positivo"));
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixa/estorno`, jsonBody({ motivo: "engano" }));
    expect(res.status).toBe(400);
    expect(mocks.estornarBaixa).not.toHaveBeenCalled();
  });
});

describe("rebanhoRouter — ficha do animal: `periodoDias` do GMD", () => {
  it("sem query: usa o default 90", async () => {
    mocks.buscarFicha.mockResolvedValue({ id: ID });
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}`);
    expect(res.status).toBe(200);
    expect(mocks.buscarFicha).toHaveBeenCalledWith(ID, 1, 90);
  });

  it.each([["30", 30], ["90", 90], ["180", 180], ["365", 365]])("periodoDias=%s vira o número %i", async (query, esperado) => {
    mocks.buscarFicha.mockResolvedValue({ id: ID });
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}?periodoDias=${query}`);
    expect(res.status).toBe(200);
    expect(mocks.buscarFicha).toHaveBeenCalledWith(ID, 1, esperado);
  });

  it("periodoDias=entrada vira null (sem limite inferior — desde a entrada)", async () => {
    mocks.buscarFicha.mockResolvedValue({ id: ID });
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}?periodoDias=entrada`);
    expect(res.status).toBe(200);
    expect(mocks.buscarFicha).toHaveBeenCalledWith(ID, 1, null);
  });

  it("periodoDias fora do conjunto aceito é 422", async () => {
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}?periodoDias=45`);
    expect(res.status).toBe(422);
    expect(mocks.buscarFicha).not.toHaveBeenCalled();
  });
});

describe("rebanhoRouter — auditoria do animal: paginação", () => {
  it("repassa identidade do fato sem alterar o escopo autorizado", async () => {
    const params = new URLSearchParams({ entidade: "FinalidadeAnimal", entidadeId: ID, page: "2" });
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/auditoria?${params}`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaAnimal).toHaveBeenCalledWith(ID, 1, 2, 20, { entidade: "FinalidadeAnimal", entidadeId: ID }, false);
  });
  it.each(["entidade=Pesagem", `entidadeId=${ID}`, "entidade=Pesagem&entidadeId=invalido"])("recusa identidade incompleta/inválida sem consultar: %s", async query => {
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/auditoria?${query}`);
    expect(res.status).toBe(422);
    expect(mocks.buscarAuditoriaAnimal).not.toHaveBeenCalled();
  });

  it("sem query: usa os defaults (page 1, pageSize 20)", async () => {
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/auditoria`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaAnimal).toHaveBeenCalledWith(ID, 1, 1, 20, {}, false);
  });

  it("repassa page/pageSize da query", async () => {
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/auditoria?page=3&pageSize=5`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaAnimal).toHaveBeenCalledWith(ID, 1, 3, 5, {}, false);
  });

  it("pageSize acima do limite é 422", async () => {
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/auditoria?pageSize=999`);
    expect(res.status).toBe(422);
  });

  it("valida e repassa filtros completos e escopo ao serviço", async () => {
    const params = new URLSearchParams({ inicio: "2026-09-19T03:00:00Z", fim: "2026-10-19T02:59:59Z", eixo: "NUTRICAO", acao: "CONFIRMACAO", responsavel: "7", busca: "Consumo", page: "2" });
    const res = await app(usuario({ areas: ["pecuaria"], flags: [] })).request(`/animais/${ID}/auditoria?${params}`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaAnimal).toHaveBeenCalledWith(ID, 1, 2, 20, {
      inicio: "2026-09-19T03:00:00Z", fim: "2026-10-19T02:59:59Z", eixo: "NUTRICAO", acao: "CONFIRMACAO", responsavel: 7, busca: "Consumo",
    }, true);
  });

  it("aceita filtro explícito dos registros sem eixo classificado", async () => {
    const res = await app(usuario({})).request(`/animais/${ID}/auditoria?eixo=NAO_CLASSIFICADO`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaAnimal).toHaveBeenCalledWith(ID, 1, 1, 20, { eixo: "NAO_CLASSIFICADO" }, false);
  });

  it.each([
    "eixo=INEXISTENTE", "responsavel=-1", "responsavel=Ana", "inicio=2026-10-18",
    "inicio=2026-10-20T00:00:00Z&fim=2026-10-19T00:00:00Z", "page=0",
  ])("recusa filtro inválido sem consultar: %s", async (query) => {
    const res = await app(usuario({})).request(`/animais/${ID}/auditoria?${query}`);
    expect(res.status).toBe(422);
    expect(mocks.buscarAuditoriaAnimal).not.toHaveBeenCalled();
  });

  it.each([{ areas: [], flags: ["verValores"] }, { areas: ["financeiro"], flags: [] }])("não expõe custos a perfis sem Pecuária: %j", async (permissoes) => {
    const res = await app(usuario(permissoes)).request(`/animais/${ID}/auditoria?responsavel=sem`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaAnimal).toHaveBeenCalledWith(ID, 1, 1, 20, { responsavel: "sem" }, false);
  });
});

describe("rebanhoRouter — GET /auditoria (cadastros)", () => {
  it("entidade obrigatória: sem ela é 422", async () => {
    const res = await app(usuario({ flags: [] })).request("/auditoria");
    expect(res.status).toBe(422);
    expect(mocks.buscarAuditoriaCadastro).not.toHaveBeenCalled();
  });

  it("entidade fora da lista permitida é 422", async () => {
    const res = await app(usuario({ flags: [] })).request("/auditoria?entidade=Animal");
    expect(res.status).toBe(422);
  });

  it("com entidade válida: repassa entidade, entidadeId e paginação; não é escopado por sítio", async () => {
    const res = await app(usuario({ flags: [] })).request(`/auditoria?entidade=Lote&entidadeId=${ID}&page=2&pageSize=10`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaCadastro).toHaveBeenCalledWith("Lote", ID, 2, 10);
    expect(mocks.leitura).not.toHaveBeenCalled();
  });

  it.each(["Lote", "Raca", "MotivoBaixa", "CategoriaAnimal"])("aceita a entidade de cadastro %s", async (entidade) => {
    const res = await app(usuario({ flags: [] })).request(`/auditoria?entidade=${entidade}`);
    expect(res.status).toBe(200);
    expect(mocks.buscarAuditoriaCadastro).toHaveBeenCalledWith(entidade, undefined, 1, 20);
  });

  it("é leitura: não exige `lancar`", async () => {
    const res = await app(usuario({ flags: [] })).request("/auditoria?entidade=Raca");
    expect(res.status).toBe(200);
  });
});

describe("rebanhoRouter — resumo do lote (GMD/peso/categorias)", () => {
  it("sem query: periodoDias default 90, escopado por sítio", async () => {
    const res = await app(usuario({ flags: [] })).request(`/lotes/${ID}/resumo`);
    expect(res.status).toBe(200);
    expect(mocks.buscarResumoLote).toHaveBeenCalledWith(ID, 90, 1);
  });

  it("periodoDias=entrada vira null", async () => {
    const res = await app(usuario({ flags: [] })).request(`/lotes/${ID}/resumo?periodoDias=entrada`);
    expect(res.status).toBe(200);
    expect(mocks.buscarResumoLote).toHaveBeenCalledWith(ID, null, 1);
  });

  it("lote não encontrado no escopo vira 404", async () => {
    mocks.buscarResumoLote.mockRejectedValue(new RebanhoError("NAO_ENCONTRADO", "Lote não encontrado"));
    const res = await app(usuario({ flags: [] })).request(`/lotes/${ID}/resumo`);
    expect(res.status).toBe(404);
  });
});

describe("rebanhoRouter — painel: `periodoDias` das baixas", () => {
  it("sem query: usa o default 30", async () => {
    const res = await app(usuario({ flags: [] })).request("/painel");
    expect(res.status).toBe(200);
    expect(mocks.buscarPainelGeral).toHaveBeenCalledWith(1, 30);
  });

  it("periodoDias=365 é aceito", async () => {
    const res = await app(usuario({ flags: [] })).request("/painel?periodoDias=365");
    expect(res.status).toBe(200);
    expect(mocks.buscarPainelGeral).toHaveBeenCalledWith(1, 365);
  });

  it("painel não aceita periodoDias=entrada (não é uma janela de GMD)", async () => {
    const res = await app(usuario({ flags: [] })).request("/painel?periodoDias=entrada");
    expect(res.status).toBe(422);
  });
});

describe("rebanhoRouter — GET /movimentacoes?animalId=", () => {
  it("repassa animalId no filtro", async () => {
    mocks.listarMovimentacoes.mockResolvedValue({ itens: [], total: 0 });
    const res = await app(usuario({ flags: [] })).request(`/movimentacoes?animalId=${ID}`);
    expect(res.status).toBe(200);
    expect(mocks.listarMovimentacoes).toHaveBeenCalledWith(
      { animalId: ID, incluirDesfeitas: true, page: 1, pageSize: 20 }, 1,
    );
  });
});

describe("rebanhoRouter — filtros novos de GET /animais", () => {
  it("a query string chega convertida ao service", async () => {
    const res = await app(usuario({ flags: [] })).request(
      "/animais?sexo=F&origem=NASCIDO&idadeMinMeses=11&idadeMaxMeses=13&semCategoria=true&situacao=TODOS&tipoBaixa=MORTE&baixaDe=2026-01-01&ordenar=entrada&direcao=desc",
    );
    expect(res.status).toBe(200);
    expect(mocks.listar).toHaveBeenCalledWith(expect.objectContaining({
      sexo: "F", origem: "NASCIDO", idadeMinMeses: 11, idadeMaxMeses: 13, semCategoria: true, situacao: "TODOS",
      tipoBaixa: "MORTE", baixaDe: "2026-01-01", ordenar: "entrada", direcao: "desc",
    }), 1);
  });

  it("'sem categoria' com categoria escolhida é 422, apontando o campo", async () => {
    const res = await app(usuario({ flags: [] })).request(`/animais?semCategoria=true&categoriaId=${ID}`);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "VALIDACAO", campo: "semCategoria" });
    expect(mocks.listar).not.toHaveBeenCalled();
  });

  it("faixa de idade invertida é 422", async () => {
    const res = await app(usuario({ flags: [] })).request("/animais?idadeMinMeses=13&idadeMaxMeses=12");
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ campo: "idadeMaxMeses" });
  });
});

describe("rebanhoRouter — genitores externos", () => {
  it("POST /genitores com sexo inválido é 422", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request("/genitores", jsonBody({ sexo: "X", nome: "Zeus" }));
    expect(res.status).toBe(422);
    expect(mocks.criarGenitor).not.toHaveBeenCalled();
  });

  it("POST /genitores válido chama o service e devolve 201", async () => {
    mocks.criarGenitor.mockResolvedValue({ id: ID, nome: "Zeus HO" });
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request("/genitores", jsonBody({ sexo: "M", nome: "Zeus HO" }));
    expect(res.status).toBe(201);
    expect(mocks.criarGenitor).toHaveBeenCalledWith({ sexo: "M", nome: "Zeus HO", composicao: [] }, 7);
  });

  it("GET /genitores repassa os filtros da query", async () => {
    mocks.listarGenitores.mockResolvedValue([]);
    const res = await app(usuario({ flags: [] })).request("/genitores?sexo=M&incluirInativos=true&q=zeus");
    expect(res.status).toBe(200);
    expect(mocks.listarGenitores).toHaveBeenCalledWith({ sexo: "M", incluirInativos: true, q: "zeus" });
  });

  it("PUT /genitores/:id/composicao com fração fora da faixa é 422", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request(`/genitores/${ID}/composicao`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itens: [{ racaId: ID, fracao64: 65 }] }),
    });
    expect(res.status).toBe(422);
    expect(mocks.substituirComposicaoGenitor).not.toHaveBeenCalled();
  });
});

describe("rebanhoRouter — filiação do animal", () => {
  it("POST /animais/composicao-prevista valida a filiação antes de calcular", async () => {
    const invalida = await app(usuario({ flags: ["lancar"] })).request("/animais/composicao-prevista", jsonBody({ dataNascimento: "2026-01-01", maeId: ID, maeExternaId: ID }));
    expect(invalida.status).toBe(422);
    expect(mocks.preverComposicao).not.toHaveBeenCalled();
    mocks.preverComposicao.mockResolvedValue({ itens: [], rotulo: "" });
    const valida = await app(usuario({ flags: ["lancar"] })).request("/animais/composicao-prevista", jsonBody({ dataNascimento: "2026-01-01", paiExternoId: ID }));
    expect(valida.status).toBe(200);
    expect(mocks.preverComposicao).toHaveBeenCalledWith({ dataNascimento: "2026-01-01", paiExternoId: ID });
  });
  it("PUT /animais/:id/filiacao com mãe animal e externa ao mesmo tempo é 422", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/filiacao`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ maeId: ID, maeExternaId: ID }) });
    expect(res.status).toBe(422);
    expect(mocks.definirFiliacao).not.toHaveBeenCalled();
  });

  it("PUT /animais/:id/filiacao válido chama o service com o escopo resolvido", async () => {
    mocks.definirFiliacao.mockResolvedValue({ id: ID, avisos: [], composicaoSugerida: null });
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request(`/animais/${ID}/filiacao`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ maeExternaId: ID }) });
    expect(res.status).toBe(200);
    expect(mocks.definirFiliacao).toHaveBeenCalledWith(ID, { maeExternaId: ID }, 7, 1);
  });

  it("GET /animais/:id/filhos chama o service com o escopo resolvido", async () => {
    mocks.listarFilhos.mockResolvedValue([]);
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/filhos`);
    expect(res.status).toBe(200);
    expect(mocks.listarFilhos).toHaveBeenCalledWith(ID, 1);
  });

  it("GET /animais/:id/composicao-sugerida chama o service com o escopo resolvido", async () => {
    mocks.composicaoSugerida.mockResolvedValue(null);
    const res = await app(usuario({ flags: [] })).request(`/animais/${ID}/composicao-sugerida`);
    expect(res.status).toBe(200);
    expect(mocks.composicaoSugerida).toHaveBeenCalledWith(ID, 1);
  });
});

describe("rebanhoRouter — material genético", () => {
  it("POST /material-genetico de sêmen com doadora é 422", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request("/material-genetico", jsonBody({
      tipo: "SEMEN", touro: { tipo: "EXTERNO", id: ID }, doadora: { tipo: "EXTERNO", id: ID }, produto: { categoriaId: ID },
    }));
    expect(res.status).toBe(422);
    expect(mocks.criarMaterialGenetico).not.toHaveBeenCalled();
  });

  it("POST /material-genetico de embrião sem doadora aceita procedência desconhecida", async () => {
    mocks.criarMaterialGenetico.mockResolvedValue({ id: ID });
    const res = await app(usuario({ flags: ["lancar"] })).request("/material-genetico", jsonBody({
      tipo: "EMBRIAO", touro: { tipo: "EXTERNO", id: ID }, produto: { categoriaId: ID },
    }));
    expect(res.status).toBe(201);
    expect(mocks.criarMaterialGenetico).toHaveBeenCalledWith(expect.objectContaining({ tipo: "EMBRIAO" }), expect.anything());
  });

  it("POST /material-genetico válido chama o service e devolve 201", async () => {
    mocks.criarMaterialGenetico.mockResolvedValue({ id: ID });
    const body = { tipo: "SEMEN", touro: { tipo: "EXTERNO", id: ID }, produto: { categoriaId: ID } };
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request("/material-genetico", jsonBody(body));
    expect(res.status).toBe(201);
    expect(mocks.criarMaterialGenetico).toHaveBeenCalledWith(body, 7);
  });

  it("GET /material-genetico lê no escopo do sítio", async () => {
    mocks.listarMaterialGenetico.mockResolvedValue([]);
    const res = await app(usuario({ flags: [] })).request("/material-genetico?tipo=EMBRIAO");
    expect(res.status).toBe(200);
    expect(mocks.listarMaterialGenetico).toHaveBeenCalledWith({ tipo: "EMBRIAO", incluirInativos: false }, expect.anything());
  });
});

describe("rebanhoRouter — composição do animal", () => {
  it("PUT /animais/:id/composicao repassa a origem CALCULADA ao aplicar a sugestão", async () => {
    mocks.substituirComposicao.mockResolvedValue([]);
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request(`/animais/${ID}/composicao`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itens: [{ racaId: ID, fracao64: 56 }], origem: "CALCULADA" }),
    });
    expect(res.status).toBe(200);
    expect(mocks.substituirComposicao).toHaveBeenCalledWith(ID, { itens: [{ racaId: ID, fracao64: 56 }] }, 7, expect.anything(), "CALCULADA");
  });
});


describe("rebanhoRouter — regularização histórica isolada", () => {
  const entrada = { data: "2024-08-12", bancoOrigem: "IDEAGRI", chaveOrigem: "BAIXA:1", evidencia: "Extrato de saída comprovada", motivo: "Tipo ausente na origem" };
  it("rota comum recusa desconhecido mesmo com flag de regularização no corpo", async () => {
    const res = await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixa`, jsonBody({ data: entrada.data, tipo: "NAO_DETERMINADO", regularizacaoHistorica: entrada }));
    expect(res.status).toBe(422);
  });
  it("histórico exige lançamento e usuário real; referência sem evidência é rejeitada", async () => {
    expect((await app(usuario({ flags: [] })).request(`/animais/${ID}/baixa/regularizacao-historica`, jsonBody(entrada))).status).toBe(403);
    expect((await app(usuario({ id: -1, flags: ["lancar"] })).request(`/animais/${ID}/baixa/regularizacao-historica`, jsonBody(entrada))).status).toBe(403);
    expect((await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixa/regularizacao-historica`, jsonBody({ ...entrada, evidencia: "" }))).status).toBe(422);
  });
  it("rota histórica delega com sítio e autoria, sem escolher tipo", async () => {
    mocks.leitura.mockResolvedValueOnce(3);
    mocks.regularizarBaixaHistorica.mockResolvedValueOnce({ id: ID, tipo: "NAO_DETERMINADO" });
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request(`/animais/${ID}/baixa/regularizacao-historica`, jsonBody(entrada));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ tipo: "NAO_DETERMINADO" });
    expect(mocks.regularizarBaixaHistorica).toHaveBeenCalledWith(ID, entrada, 7, 3);
  });
  it("revisão exige lançamento e valida a identidade da baixa", async () => {
    const corpo = { chave: ID, tipo: "VENDA", evidencia: "Documento localizado", motivo: "Revisão da origem" };
    expect((await app(usuario({ flags: [] })).request(`/animais/${ID}/baixas/${ID}/classificacao`, jsonBody(corpo))).status).toBe(403);
    expect((await app(usuario({ flags: ["lancar"] })).request(`/animais/${ID}/baixas/invalido/classificacao`, jsonBody(corpo))).status).toBe(404);
    mocks.leitura.mockResolvedValueOnce(3);
    mocks.revisarClassificacaoBaixa.mockResolvedValueOnce({ id: ID, tipo: "VENDA" });
    const res = await app(usuario({ id: 7, flags: ["lancar"] })).request(`/animais/${ID}/baixas/${ID}/classificacao`, jsonBody(corpo));
    expect(res.status).toBe(200);
    expect(mocks.revisarClassificacaoBaixa).toHaveBeenCalledWith(ID, ID, corpo, 7, 3);
  });
});

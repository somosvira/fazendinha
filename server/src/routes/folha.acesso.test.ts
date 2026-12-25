import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";
import { folhaRoutes } from "./folha.js";
import { dinheiro } from "../services/financeiro/regras.js";

const consultar = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({
  folhaSalarial: { findUnique: vi.fn() },
  itemFolhaSalarial: { findMany: vi.fn(), count: vi.fn() },
}));
vi.mock("../db.js", () => ({ prisma: { $transaction: (ler: (tx: typeof db) => unknown) => ler(db) } }));
vi.mock("../services/financeiro/folha.js", async original => ({
  ...await original<typeof import("../services/financeiro/folha.js")>(), consultarFolha: consultar,
}));
vi.mock("../services/propriedade.js", async original => ({
  ...await original<typeof import("../services/propriedade.js")>(), resolverEscopoLeitura: async () => 7,
}));

const base = "/financeiro/folha";
const caminho = base + "?competencia=2026-11";
const item = { id: "1", nome: "Ana", funcao: "Ordenha", vencimento: "2026-12-05", situacao: "PENDENTE" };
const paginacao = { pagina: 1, porPagina: 15, total: 1 };
const compromisso = { dataVencimento: new Date("2026-12-05"), status: "PENDENTE", liquidacoes: [] };
const emAberto = { ...item, valorDevido: dinheiro(1500), compromisso, liquidacoes: [] };
function app(perfil: Record<string, unknown> = {}) {
  return new Hono().use("*", async (c, next) => {
    c.set("usuario" as never, { id: 4, status: "ATIVO", dono: false, areas: ["financeiro"], abas: [], flags: [], ...perfil } as never);
    return next();
  }).route("/", folhaRoutes);
}

beforeEach(() => {
  vi.clearAllMocks();
  db.folhaSalarial.findUnique.mockResolvedValue({ id: "folha" });
  db.itemFolhaSalarial.count.mockResolvedValue(1);
  db.itemFolhaSalarial.findMany.mockResolvedValue([emAberto]);
  consultar.mockResolvedValue({
    folha: { ...paginacao, resumo: { devido: "1500" }, parcelas: [{ valor: "1500" }],
      itens: [{ ...item, devido: "1500", operacoes: [{ valor: "1500" }] }] },
    candidatos: [{ remuneracaoBase: "1500" }],
  });
});

it("abre a competência com Financeiro e protege os dados monetários inclusive nas rotas de detalhe", async () => {
  const api = app({ flags: ["lancar", "verSalarios"] });
  const resposta = await api.request(caminho);
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await resposta.json()).toEqual({ folha: null, candidatos: [], situacoes: { ...paginacao, itens: [item] } });
  expect(consultar).not.toHaveBeenCalled();
  expect(db.folhaSalarial.findUnique).toHaveBeenCalledWith({
    where: { propriedadeId_competencia: { propriedadeId: 7, competencia: new Date("2026-11-01") } },
    select: { id: true },
  });
  const [consulta] = db.itemFolhaSalarial.findMany.mock.calls[0];
  expect(consulta).toMatchObject({ where: { folhaId: "folha", retiradoEm: null }, skip: 0, take: 15 });
  expect(consulta.select.compromisso.select.liquidacoes.where).toEqual({ itemFolhaId: null });
  expect(consulta.select.liquidacoes.select.transacao.select).toEqual({ status: true });
  for (const sub of ["/vinculos/1/historico", "/1/compromissos/1", "/1/operacoes", "/debitos"]) {
    expect((await api.request(base + sub)).status).toBe(403);
  }
  expect((await api.request(base + "/1/pagamentos", { method: "POST" })).status).toBe(403);
});

it("não consulta itens, salários ou parcelas em mês sem folha para leitor sem valores", async () => {
  db.folhaSalarial.findUnique.mockResolvedValue(null);
  expect(await (await app().request(caminho)).json()).toEqual({ folha: null, candidatos: [], situacoes: null });
  expect(consultar).not.toHaveBeenCalled();
  expect(db.itemFolhaSalarial.findMany).not.toHaveBeenCalled();
  expect(db.itemFolhaSalarial.count).not.toHaveBeenCalled();
});

it("mostra a situação individual e inclui baixas adotadas sem contar revogação ou estorno", async () => {
  const baixa = { valor: dinheiro(500), transacao: { status: "CONFIRMADA" }, revogadoEm: null };
  db.itemFolhaSalarial.count.mockResolvedValue(19);
  db.itemFolhaSalarial.findMany.mockResolvedValue([
    { ...emAberto, liquidacoes: [baixa] },
    { ...emAberto, id: "2", liquidacoes: [baixa], compromisso: { ...compromisso, liquidacoes: [{ ...baixa, valor: dinheiro(1000) }] } },
    { ...emAberto, id: "3", liquidacoes: [{ ...baixa, revogadoEm: new Date() }, { ...baixa, transacao: { status: "REVERTIDA" } }] },
    { ...emAberto, id: "4", compromisso: { ...compromisso, status: "CANCELADO" } },
  ]);
  const resposta = await app().request(caminho + "&pagina=2");
  expect(await resposta.json()).toEqual({ folha: null, candidatos: [], situacoes: {
    pagina: 2, porPagina: 15, total: 19,
    itens: ["PARCIAL", "LIQUIDADO", "PENDENTE", "CANCELADO"].map((situacao, indice) => ({ ...item, id: String(indice + 1), situacao })),
  } });
  expect(db.itemFolhaSalarial.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 15, take: 15 }));
});

it("consulta valores sem abas ou permissão salarial extra e não autoriza pagamento", async () => {
  const api = app({ flags: ["verValores"] });
  expect(await (await api.request(caminho)).json()).toMatchObject({ folha: { resumo: { devido: "1500" } } });
  expect(consultar).toHaveBeenCalledWith(7, "2026-11", 1);
  expect(db.folhaSalarial.findUnique).not.toHaveBeenCalled();
  expect((await api.request(base + "/1/pagamentos", { method: "POST" })).status).toBe(403);
});

it("recusa ponte, conta inativa e perfil sem Financeiro antes de consultar", async () => {
  expect((await app({ id: 0, dono: true }).request(caminho)).status).toBe(401);
  expect((await app({ status: "INATIVO" }).request(caminho)).status).toBe(401);
  expect((await app({ areas: ["pecuaria"], abas: ["pessoas", "gastos"] }).request(caminho)).status).toBe(403);
  expect(consultar).not.toHaveBeenCalled();
  expect(db.folhaSalarial.findUnique).not.toHaveBeenCalled();
});

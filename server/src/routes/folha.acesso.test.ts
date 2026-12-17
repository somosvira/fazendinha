import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";
import { folhaRoutes } from "./folha.js";

const consultar = vi.hoisted(() => vi.fn());
vi.mock("../services/financeiro/folha.js", async original => ({
  ...await original<typeof import("../services/financeiro/folha.js")>(), consultarFolha: consultar,
}));
vi.mock("../services/propriedade.js", async original => ({
  ...await original<typeof import("../services/propriedade.js")>(), resolverEscopoLeitura: async () => 7,
}));

const base = "/financeiro/folha";
const caminho = base + "?competencia=2026-11";
const item = { id: "1", nome: "Ana", funcao: "Ordenha", vencimento: "2026-12-05", situacao: "PENDENTE" };
const paginacao = { pagina: 1, porPagina: 20, total: 1 };
function app(perfil: Record<string, unknown> = {}) {
  return new Hono().use("*", async (c, next) => {
    c.set("usuario" as never, { id: 4, status: "ATIVO", dono: false, areas: ["financeiro"], abas: [], flags: [], ...perfil } as never);
    return next();
  }).route("/", folhaRoutes);
}

beforeEach(() => {
  consultar.mockClear().mockResolvedValue({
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
  expect(consultar).toHaveBeenCalledWith(7, "2026-11", 1);
  for (const sub of ["/vinculos/1/historico", "/1/compromissos/1", "/1/operacoes", "/debitos"]) {
    expect((await api.request(base + sub)).status).toBe(403);
  }
  expect((await api.request(base + "/1/pagamentos", { method: "POST" })).status).toBe(403);
});

it("consulta valores sem abas ou permissão salarial extra e não autoriza pagamento", async () => {
  const api = app({ flags: ["verValores"] });
  expect(await (await api.request(caminho)).json()).toMatchObject({ folha: { resumo: { devido: "1500" } } });
  expect((await api.request(base + "/1/pagamentos", { method: "POST" })).status).toBe(403);
});

it("recusa ponte, conta inativa e perfil sem Financeiro antes de consultar", async () => {
  expect((await app({ id: 0, dono: true }).request(caminho)).status).toBe(401);
  expect((await app({ status: "INATIVO" }).request(caminho)).status).toBe(401);
  expect((await app({ areas: ["pecuaria"], abas: ["pessoas", "gastos"] }).request(caminho)).status).toBe(403);
  expect(consultar).not.toHaveBeenCalled();
});

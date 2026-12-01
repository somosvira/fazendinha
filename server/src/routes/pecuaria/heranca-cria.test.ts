import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { exigeArea } from "../../middleware/permissao.js";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({ previa: vi.fn(), criarParto: vi.fn(), leitura: vi.fn(), escrita: vi.fn() }));
vi.mock("../../services/leiloes/heranca.js", async (orig) => ({ ...(await orig<typeof import("../../services/leiloes/heranca.js")>()), previaHerancaCria: mocks.previa }));
vi.mock("../../services/pecuaria/reproducao/registros.js", async (orig) => ({ ...(await orig<typeof import("../../services/pecuaria/reproducao/registros.js")>()), criarParto: mocks.criarParto }));
vi.mock("../../services/propriedade.js", async (orig) => ({ ...(await orig<typeof import("../../services/propriedade.js")>()), resolverEscopoLeitura: mocks.leitura, resolverEscopoEscrita: mocks.escrita }));
import { rebanhoRouter } from "./rebanho.js";

type U = { id: number; dono: boolean; areas: string[]; flags: string[]; abas: string[] };
const pecuaria: U = { id: 7, dono: false, areas: ["pecuaria"], flags: ["lancar"], abas: [] };
const comLeiloes: U = { ...pecuaria, areas: ["pecuaria", "leiloes"] };
const app = (u: U) => new Hono().use("*", async (c, next) => { c.set("usuario" as never, u as never); await next(); }).use("*", exigeArea("pecuaria")).route("/", rebanhoRouter);
const origem = { tipo: "MAE", descricao: "Condomínio da mãe", cotas: [{ propria: true, parceiroId: null, percentual: "50", nome: "Nós" }, { propria: false, parceiroId: uid(9), percentual: "50", nome: "João" }] };
const parto = (donoCria?: unknown) => JSON.stringify({ chave: uid(1), animalId: uid(2), propriedadeId: 2, data: "2026-10-01", tipo: "NORMAL", desfecho: "NASCIMENTO", crias: [{ viva: true, sexo: "F", aptidao: "REPRODUCAO" }], ...(donoCria ? { donoCria } : {}) });

beforeEach(() => { vi.resetAllMocks(); mocks.leitura.mockResolvedValue(2); mocks.escrita.mockResolvedValue(2); mocks.previa.mockResolvedValue({ origem }); mocks.criarParto.mockResolvedValue({ id: "p" }); });

describe("herança da cria no parto (Pecuária) e o acesso a Leilões", () => {
  it("sem a área Leilões, a prévia não revela sócios nem percentuais", async () => {
    const r = await app(pecuaria).request(`/reproducao/heranca-cria?animalId=${uid(2)}&data=2026-10-01`);
    expect(await r.json()).toEqual({ origem: null, herdaSocios: true });
  });

  it("com a área Leilões, a prévia traz a composição", async () => {
    const r = await app(comLeiloes).request(`/reproducao/heranca-cria?animalId=${uid(2)}&data=2026-10-01`);
    expect(await r.json()).toMatchObject({ origem: { tipo: "MAE", cotas: [{ nome: "Nós" }, { nome: "João" }] } });
  });

  it("mudar os donos da cria exige a área Leilões; herdar não", async () => {
    const h = { "content-type": "application/json" };
    expect((await app(pecuaria).request("/reproducao/partos", { method: "POST", headers: h, body: parto({ modo: "NOS" }) })).status).toBe(403);
    expect(mocks.criarParto).not.toHaveBeenCalled();
    expect((await app(pecuaria).request("/reproducao/partos", { method: "POST", headers: h, body: parto({ modo: "HERDAR" }) })).status).toBe(201);
    expect((await app(comLeiloes).request("/reproducao/partos", { method: "POST", headers: h, body: parto({ modo: "NOS" }) })).status).toBe(201);
  });
});

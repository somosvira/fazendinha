import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../lib/uid.fixture.js";
import { exigeQualquerArea } from "../middleware/permissao.js";
import { FinanceiroError } from "../services/financeiro/regras.js";
import { hojeFazenda } from "../services/pecuaria/rebanho/regras.js";

const mocks = vi.hoisted(() => ({ baixa: vi.fn(), estorno: vi.fn() }));
vi.mock("../services/estoque/baixas.js", () => ({ registrarBaixaManual: mocks.baixa, estornarBaixaManual: mocks.estorno }));
import { estoqueRouter } from "./estoque.js";

const usuario = { id: 7, nome: "Operador estoque", dono: false, areas: ["pecuaria"], flags: ["lancar"], abas: [], status: "ATIVO" };
const consumo = {
  chave: uid(1), produtoId: uid(2), modo: "UNICO", tipo: "CONSUMO_INTERNO", data: hojeFazenda(),
  quantidade: "2", unidadeInformada: "BASE", justificativa: "Consumo da equipe", centroCustoId: uid(3),
};
const perda = { ...consumo, tipo: "PERDA", centroCustoId: undefined, motivoPerda: "AVARIA" };

function post(url: string, dados: unknown, u = usuario, sitio?: number) {
  const app = new Hono()
    .use("*", async (c, next) => { c.set("usuario" as never, u as never); await next(); })
    .use("/estoque/*", exigeQualquerArea(["pecuaria", "financeiro"]))
    .route("/", estoqueRouter);
  return app.request(url, {
    method: "POST", headers: { "content-type": "application/json", ...(sitio == null ? {} : { "X-Propriedade-Id": String(sitio) }) },
    body: JSON.stringify(dados),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.baixa.mockResolvedValue({ id: uid(10), quantidade: "2", saldoApos: "8" });
  mocks.estorno.mockResolvedValue({ id: uid(11) });
});

describe("baixa manual de estoque", () => {
  it("normaliza a justificativa e a pessoa, e usa a autoria da sessão no estoque único", async () => {
    const resposta = await post("/estoque/baixas", { ...consumo, justificativa: "  Uso da equipe  ", pessoaVinculada: "  Paula  " }, usuario, 3);
    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({ id: uid(10), quantidade: "2", saldoApos: "8" });
    expect(mocks.baixa).toHaveBeenCalledWith({ ...consumo, justificativa: "Uso da equipe", pessoaVinculada: "Paula" }, { id: 7, nome: usuario.nome });
  });

  it("aceita perda categorizada com sítio de origem explícito", async () => {
    const entrada = { ...perda, modo: "POR_SITIO", origemId: 8, pessoaVinculada: "Paula" };
    expect((await post("/estoque/baixas", entrada)).status).toBe(201);
    expect(mocks.baixa).toHaveBeenCalledWith(entrada, { id: 7, nome: usuario.nome });
  });

  it.each([
    [{ ...consumo, origemId: 3 }, "origemId"],
    [{ ...consumo, modo: "POR_SITIO" }, "origemId"],
    [{ ...consumo, data: "2026-02-30" }, "data"],
    [{ ...consumo, data: "9999-12-31" }, "data"],
    [{ ...consumo, justificativa: "    " }, "justificativa"],
    [{ ...consumo, centroCustoId: undefined }, "centroCustoId"],
    [{ ...perda, motivoPerda: undefined }, "motivoPerda"],
    [{ ...perda, motivoPerda: "DANIFICADO" }, "motivoPerda"],
    [{ ...consumo, unidadeInformada: "EMBALAGEM" }, "embalagemConferida"],
    [{ ...consumo, quantidade: "2.0009" }, "quantidade"],
    [{ ...consumo, quantidade: "0" }, "quantidade"],
  ])("recusa payload inválido no campo %j", async (dados, campo) => {
    const resposta = await post("/estoque/baixas", dados, usuario, 8);
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ code: "VALIDACAO", campo });
    expect(mocks.baixa).not.toHaveBeenCalled();
  });

  it("impede o lançamento sem permissão de estoque ou sem conta real", async () => {
    const negados: Array<[typeof usuario, number]> = [
      [{ ...usuario, flags: [] }, 403],
      [{ ...usuario, areas: [] }, 403],
      [{ ...usuario, id: 0, dono: true }, 401],
    ];
    for (const [u, status] of negados) {
      expect((await post("/estoque/baixas", consumo, u)).status).toBe(status);
      expect((await post(`/estoque/baixas/${uid(10)}/estornos`, { motivo: "Erro no lançamento" }, u)).status).toBe(status);
    }
    expect(mocks.baixa).not.toHaveBeenCalled();
    expect(mocks.estorno).not.toHaveBeenCalled();
  });

  it("responde conflito de período fechado sem indicar sucesso", async () => {
    mocks.baixa.mockRejectedValue(new FinanceiroError("PERIODO_FECHADO", "Período financeiro fechado"));
    const resposta = await post("/estoque/baixas", consumo);
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toMatchObject({ code: "PERIODO_FECHADO" });
  });

  it("valida estorno e encaminha o sítio selecionado e o autor ao serviço", async () => {
    const url = `/estoque/baixas/${uid(10)}/estornos`;
    expect((await post(url, { motivo: " xx " })).status).toBe(422);
    expect(mocks.estorno).not.toHaveBeenCalled();
    const resposta = await post(url, { motivo: "  Erro no registro  " }, usuario, 5);
    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({ id: uid(11) });
    expect(mocks.estorno).toHaveBeenCalledWith(uid(10), "Erro no registro", 5, 7);
  });
});

import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";
import { exigeArea } from "../middleware/permissao.js";
import type { UsuarioContexto } from "../services/auth/sessao.js";

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), auditar: vi.fn(), executarSql: vi.fn(), consultarSql: vi.fn() }));
vi.mock("../db.js", () => {
  const tx = {
    propriedade: { findUnique: mocks.findUnique, findMany: mocks.findMany, update: mocks.update },
    auditoriaFinanceira: { create: mocks.auditar },
    $executeRaw: mocks.executarSql,
    $queryRaw: mocks.consultarSql,
  };
  return { prisma: { ...tx, $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx) } };
});

import { financeiroRouter } from "./financeiro.js";

const caminho = "/financeiro/configuracao-gastos";
const operador: UsuarioContexto = {
  id: 7, nome: "Operador", email: "operador@example.test", papel: "secretaria", dono: false,
  areas: ["financeiro"], flags: ["lancar"], abas: [], status: "ATIVO",
};

function app(usuario: UsuarioContexto | null) {
  return new Hono<{ Variables: { usuario: UsuarioContexto } }>()
    .use("*", async (c, next) => {
      if (usuario) c.set("usuario", usuario);
      await next();
    }).use("/financeiro/*", exigeArea("financeiro")).route("/", financeiroRouter);
}

function patch(body: unknown, sitio?: number) {
  return { method: "PATCH", headers: { "content-type": "application/json", ...(sitio ? { "X-Propriedade-Id": String(sitio) } : {}) }, body: JSON.stringify(body) };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findMany.mockResolvedValue([{ id: 2 }, { id: 3 }]);
  mocks.findUnique.mockResolvedValue({ modoFinanceiro: "CONTAS", bancosReferencia: ["Banco Minas"] });
  mocks.consultarSql.mockResolvedValue([{ modo: "POR_SITIO" }]);
});

it("leu o modo e os rótulos somente do sítio ativo escolhido", async () => {
  const api = app(operador);
  const resposta = await api.request(`${caminho}?propriedadeId=3`);
  expect(await resposta.json()).toEqual({ modo: "CONTAS", bancos: ["Banco Minas"], versao: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: 3, ativo: true }, select: { modoFinanceiro: true, bancosReferencia: true } });
  const semSelecao = await api.request(caminho);
  expect(semSelecao.status).toBe(422);
  expect(mocks.findUnique).toHaveBeenCalledOnce();
  mocks.findUnique.mockResolvedValueOnce(null);
  expect((await api.request(`${caminho}?propriedadeId=9`)).status).toBe(422);
});

it("expõe somente a cobertura dos modos no consolidado", async () => {
  mocks.findMany.mockResolvedValue([{ id: 2, modoFinanceiro: "CONTAS" }, { id: 3, modoFinanceiro: "GASTOS" }]);
  const resposta = await app(operador).request(`${caminho}/cobertura`);
  expect(await resposta.json()).toEqual({ modosPorPropriedade: { 2: "CONTAS", 3: "GASTOS" } });
  expect(mocks.findMany).toHaveBeenCalledWith({ where: { ativo: true }, select: { id: true, modoFinanceiro: true } });
});

it("protege a configuração por sessão, área e permissão de editar o sítio", async () => {
  expect((await app(null).request(`${caminho}?propriedadeId=3`)).status).toBe(401);
  expect((await app({ ...operador, areas: ["pecuaria"] }).request(`${caminho}?propriedadeId=3`)).status).toBe(403);
  expect((await app(operador).request(caminho, patch({ modo: "GASTOS" }, 3))).status).toBe(403);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("edita, audita e preserva os rótulos quando o PATCH omite a lista", async () => {
  const api = app({ ...operador, flags: ["lancar", "gerenciarAcessos"] });
  const { versao: versaoEsperada } = await (await api.request(`${caminho}?propriedadeId=3`)).json() as { versao: string };
  expect((await api.request(caminho, patch({ modo: "GASTOS", versaoEsperada }))).status).toBe(422);
  expect((await api.request(caminho, patch({ modo: "GASTOS" }, 3))).status).toBe(422);
  expect((await api.request(caminho, patch({ modo: "GASTOS", versaoEsperada, bancos: ["Banco  Minas", "banco minas"] }, 3))).status).toBe(422);
  expect((await api.request(caminho, patch({ modo: "GASTOS", versaoEsperada: "0".repeat(64) }, 3))).status).toBe(409);
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.auditar).not.toHaveBeenCalled();

  const resposta = await api.request(caminho, patch({ modo: "GASTOS", versaoEsperada }, 3));
  expect(resposta.status).toBe(200);
  const salva = await resposta.json() as { modo: string; bancos: string[]; versao: string };
  expect(salva).toEqual({ modo: "GASTOS", bancos: ["Banco Minas"], versao: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(salva.versao).not.toBe(versaoEsperada);
  expect(mocks.update).toHaveBeenCalledWith({ where: { id: 3, ativo: true }, data: { modoFinanceiro: "GASTOS", bancosReferencia: ["Banco Minas"] } });
  expect(mocks.auditar).toHaveBeenCalledWith({ data: expect.objectContaining({ entidadeId: "3", usuarioId: 7, estadoPosterior: { modo: "GASTOS", bancos: ["Banco Minas"] } }) });
});

it("com o estoque único recusa voltar um sítio para Contas", async () => {
  mocks.findUnique.mockResolvedValue({ modoFinanceiro: "GASTOS", bancosReferencia: [] });
  mocks.consultarSql.mockResolvedValue([{ modo: "UNICO" }]);
  const api = app({ ...operador, flags: ["lancar", "gerenciarAcessos"] });
  const { versao: versaoEsperada } = await (await api.request(`${caminho}?propriedadeId=3`)).json() as { versao: string };
  const resposta = await api.request(caminho, patch({ modo: "CONTAS", versaoEsperada }, 3));
  expect(resposta.status).toBe(409);
  expect(await resposta.json()).toMatchObject({ error: "Com o estoque único, todos os sítios usam o modo Gastos." });
  expect(mocks.update).not.toHaveBeenCalled();
  expect((await api.request(caminho, patch({ modo: "GASTOS", versaoEsperada, bancos: ["Sicredi"] }, 3))).status).toBe(200);
});

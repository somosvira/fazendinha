import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listar: vi.fn(), salvar: vi.fn(), restaurar: vi.fn() }));
vi.mock("../services/colunas/configuracao.js", async original => ({
  ...await original<typeof import("../services/colunas/configuracao.js")>(),
  listarConfiguracoesColunas: mocks.listar,
  salvarConfiguracaoColunas: mocks.salvar,
  restaurarConfiguracaoColunas: mocks.restaurar,
}));

import { colunasRouter } from "./colunas.js";

const base = { id: 7, nome: "Marco", email: "m@x", papel: "consulta", abas: [], areas: ["pecuaria"], flags: [] as string[], status: "ATIVO", dono: false };
const vaqueiro = base;
const admin = { ...base, id: 3, nome: "Ana", flags: ["gerenciarAcessos"] };
const dono = { ...base, id: 1, nome: "Rafael", dono: true };
const json = { "content-type": "application/json" };
const dto = { tabela: "rebanho.animais", colunas: ["brinco", "lote"], alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" };

function appCom(usuario: unknown) {
  return new Hono().use("*", async (c, next) => { c.set("usuario" as never, usuario as never); await next(); }).route("/", colunasRouter);
}
const put = (usuario: unknown, tabela: string, body: unknown) => appCom(usuario).request(`/colunas/${tabela}`, { method: "PUT", headers: json, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listar.mockResolvedValue([dto]);
  mocks.salvar.mockResolvedValue(dto);
  mocks.restaurar.mockResolvedValue(undefined);
});

it("GET devolve as configurações para quem só consulta, sem cache", async () => {
  const resposta = await appCom(vaqueiro).request("/colunas");
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get("cache-control")).toBe("no-store");
  expect(await resposta.json()).toEqual([dto]);
});

it("PUT por usuário sem gerenciarAcessos é recusado e nada é gravado", async () => {
  expect((await put(vaqueiro, "rebanho.animais", { colunas: ["brinco"] })).status).toBe(403);
  expect(mocks.salvar).not.toHaveBeenCalled();
});

it("PUT por dono grava com o autor da sessão", async () => {
  const resposta = await put(dono, "rebanho.animais", { colunas: ["brinco", "lote"] });
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toEqual(dto);
  expect(mocks.salvar).toHaveBeenCalledWith("rebanho.animais", ["brinco", "lote"], { id: 1, nome: "Rafael" });
});

it("PUT recusa tabela inválida e lista vazia", async () => {
  const invalida = await put(dono, "Rebanho", { colunas: ["brinco"] });
  expect(invalida.status).toBe(400);
  expect(await invalida.json()).toEqual({ error: "Tabela inválida" });
  expect((await put(dono, "rebanho.animais", { colunas: [] })).status).toBe(400);
  expect(mocks.salvar).not.toHaveBeenCalled();
});

it("DELETE por quem gerencia acessos restaura o padrão", async () => {
  const resposta = await appCom(admin).request("/colunas/rebanho.animais", { method: "DELETE" });
  expect(resposta.status).toBe(204);
  expect(mocks.restaurar).toHaveBeenCalledWith("rebanho.animais");
});

it("DELETE por vaqueiro é recusado", async () => {
  expect((await appCom(vaqueiro).request("/colunas/rebanho.animais", { method: "DELETE" })).status).toBe(403);
  expect(mocks.restaurar).not.toHaveBeenCalled();
});

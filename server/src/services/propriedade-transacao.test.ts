import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { Hono } from "hono";
import { escopoPadraoLeitura, propriedadePrincipalId, resolverEscopoEscrita } from "./propriedade.js";
import { obterSaldo } from "./pecuaria/consumo.js";
const { ativos, propriedadePadrao } = vi.hoisted(() => ({
  ativos: vi.fn(),
  propriedadePadrao: vi.fn(async (_consulta: unknown): Promise<{ id: number } | null> => { throw new Error("Consulta fora da transação"); }),
}));
vi.mock("../db.js", () => ({ prisma: { propriedade: { findMany: ativos, findFirst: propriedadePadrao } } }));

describe("resolução do sítio principal na transação", () => {
  it.each([true, false])("enxerga cadastro transacional, principal explícita: %s", async principal => {
    const findFirst = vi.fn().mockResolvedValueOnce(principal ? { id: 7 } : null).mockResolvedValueOnce({ id: 7 });
    const tx = { propriedade: { findFirst } } as unknown as Prisma.TransactionClient;
    await expect(propriedadePrincipalId(tx)).resolves.toBe(7);
    expect(findFirst).toHaveBeenCalledTimes(principal ? 1 : 2);
  });
  it.each([7, 8])("saldo do sítio %s consulta o mesmo snapshot, incluindo legado só na principal", async propriedadeId => {
    const movimentos = vi.fn().mockResolvedValue([]), alocacoes = vi.fn().mockResolvedValue([]);
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ modo: "POR_SITIO" }]),
      propriedade: { findFirst: vi.fn().mockResolvedValue({ id: 7 }) },
      movimentoEstoque: { findMany: movimentos },
      alocacaoPartidaEstoque: { findMany: alocacoes },
      partidaProduto: { findFirst: vi.fn().mockResolvedValue({ id: "lote", lotePrincipalId: null }), findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as Prisma.TransactionClient;
    const escopo = propriedadeId === 7 ? { OR: [{ propriedadeId }, { propriedadeId: null }] } : { propriedadeId };
    expect((await obterSaldo(tx, "produto", propriedadeId)).toString()).toBe("0");
    expect(movimentos).toHaveBeenCalledWith({
      select: { tipo: true, quantidade: true },
      where: expect.objectContaining({ ...escopo, metodoValorizacao: { not: "LEITE_FIFO_V1" } }),
    });
    expect((await obterSaldo(tx, "produto", propriedadeId, "lote")).toString()).toBe("0");
    expect(alocacoes).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ movimentoEstoque: expect.objectContaining(escopo) }) }));
  });
});


it("usa o único sítio ativo na leitura mesmo quando a principal foi inativada", async () => {
  ativos.mockResolvedValueOnce([{ id: 27 }]).mockResolvedValueOnce([{ id: 27 }, { id: 28 }]);
  await expect(escopoPadraoLeitura()).resolves.toBe(27);
  expect(ativos).toHaveBeenCalledWith({ where: { ativo: true }, select: { id: true }, take: 2 });
  await expect(escopoPadraoLeitura()).resolves.toBeNull();
});

it("usa um sítio ativo para novas operações e preserva a principal histórica", async () => {
  propriedadePadrao.mockResolvedValueOnce({ id: 27 }).mockResolvedValueOnce({ id: 1 }).mockResolvedValueOnce({ id: 31 });
  // Leituras sem sítio, com dois sítios ativos, continuam caindo no padrão.
  ativos.mockResolvedValueOnce([{ id: 27 }, { id: 28 }]).mockResolvedValueOnce([{ id: 27 }, { id: 28 }]);
  const app = new Hono()
    .get("/operacao", async c => c.json(await resolverEscopoEscrita(c, undefined, "ATIVO")))
    .get("/historico", async c => c.json(await resolverEscopoEscrita(c)));

  expect(await (await app.request("/operacao")).json()).toBe(27);
  expect(propriedadePadrao).toHaveBeenCalledWith({ where: { ativo: true }, orderBy: [{ principal: "desc" }, { id: "asc" }], select: { id: true } });
  expect(await (await app.request("/historico")).json()).toBe(1);
  expect(await (await app.request("/operacao", { headers: { "X-Propriedade-Id": "31" } })).json()).toBe(31);
});

it("recusa continuar uma nova gravação quando o sítio fixado foi inativado ou não há sítio ativo", async () => {
  propriedadePadrao.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
  ativos.mockResolvedValueOnce([]);
  const erros: unknown[] = [];
  const app = new Hono()
    .get("/operacao", async c => c.json(await resolverEscopoEscrita(c, undefined, "ATIVO")))
    .onError((erro, c) => { erros.push(erro); return c.body(null, 422); });
  expect((await app.request("/operacao", { headers: { "X-Propriedade-Id": "27" } })).status).toBe(422);
  expect(propriedadePadrao).toHaveBeenCalledWith({ where: { id: 27, ativo: true }, select: { id: true } });
  expect((await app.request("/operacao")).status).toBe(422);
  expect(erros).toEqual(Array.from({ length: 2 }, () => expect.objectContaining({ code: "ESCOPO_INVALIDO", message: "Selecione um sítio ativo para continuar" })));
});

describe("gravação sem sítio informado", () => {
  const app = () => new Hono()
    .post("/operacao", async c => c.json(await resolverEscopoEscrita(c, undefined, "ATIVO")))
    .post("/registro", async c => c.json(await resolverEscopoEscrita(c)))
    .put("/rascunho", async c => c.json(await resolverEscopoEscrita(c, undefined, "PREFERIR_ATIVO")))
    .onError((erro, c) => c.json({ code: (erro as { code?: string }).code, error: erro.message }, 422));

  it.each(["/operacao", "/registro"])("com dois sítios ativos recusa %s em vez de cair na principal", async (rota) => {
    ativos.mockResolvedValueOnce([{ id: 27 }, { id: 28 }]);
    const resposta = await app().request(rota, { method: "POST" });
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toEqual({ code: "ESCOPO_INVALIDO", error: "Escolha um sítio no seletor de sítio antes de registrar." });
  });

  it.each(["/operacao", "/registro"])("com um único sítio ativo grava nele em %s", async (rota) => {
    ativos.mockResolvedValueOnce([{ id: 28 }]);
    expect(await (await app().request(rota, { method: "POST" })).json()).toBe(28);
  });

  it("com o sítio no cabeçalho grava nele sem consultar os demais", async () => {
    ativos.mockClear();
    expect(await (await app().request("/registro", { method: "POST", headers: { "X-Propriedade-Id": "28" } })).json()).toBe(28);
    expect(ativos).not.toHaveBeenCalled();
  });

  it("o rascunho pessoal continua no sítio padrão", async () => {
    propriedadePadrao.mockResolvedValueOnce({ id: 27 });
    expect(await (await app().request("/rascunho", { method: "PUT" })).json()).toBe(27);
  });
});

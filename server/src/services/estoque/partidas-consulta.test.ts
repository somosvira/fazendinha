import { Prisma } from "@prisma/client";
import { beforeEach, expect, it, vi } from "vitest";
import { listarPartidas, listarPartidasPorProduto } from "./partidas.js";

const mocks = vi.hoisted(() => ({ escopo: vi.fn(), partidas: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: { partidaProduto: { findMany: mocks.partidas } } }));
vi.mock("./escopo.js", async original => ({
  ...await original<typeof import("./escopo.js")>(), filtroMovimentoEstoque: mocks.escopo,
}));

const validade = new Date("2026-10-15");
const alocacao = (tipo: string, quantidade: string) => ({
  quantidade: new Prisma.Decimal(quantidade), movimentoEstoque: { tipo },
});
const partida = (id: string, produtoId: string, lotePrincipalId: string | null, ...alocacoes: ReturnType<typeof alocacao>[]) => ({
  id, produtoId, lotePrincipalId, produto: { nome: "Produto " + produtoId }, fabricante: null,
  validade, codigo: id, nome: null, origemRastreio: "INFORMADA", alocacoes,
});

beforeEach(() => { vi.resetAllMocks(); });

it("carrega 50 produtos em lote, preservando aliases, saldo zero, ordem e produtos sem movimento", async () => {
  const produtos = Array.from({ length: 50 }, (_, i) => "p" + (i + 1));
  mocks.escopo.mockResolvedValue({ estoqueUnico: true });
  mocks.partidas.mockResolvedValue([
    partida("A", "p1", "C", alocacao("ENTRADA", "1.115")),
    partida("B", "p2", null, alocacao("ENTRADA", "1"), alocacao("SAIDA", "1")),
    partida("C", "p1", null, alocacao("SAIDA", "0.110")),
    partida("D", "p1", "C"),
    { ...partida("E", "p1", null, alocacao("SAIDA", "0.005")), validade: null, nome: "Legado" },
    partida("F", "p3", null),
  ]);

  const resposta = await listarPartidasPorProduto(produtos, 4);

  expect(mocks.escopo).toHaveBeenCalledTimes(1);
  expect(mocks.escopo).toHaveBeenCalledWith(expect.anything(), 4);
  expect(mocks.partidas).toHaveBeenCalledTimes(1);
  expect(mocks.partidas).toHaveBeenCalledWith(expect.objectContaining({
    where: { produtoId: { in: produtos } },
    orderBy: [{ validade: "asc" }, { codigo: "asc" }],
    select: expect.objectContaining({ alocacoes: expect.objectContaining({
      where: { movimentoEstoque: { estoqueUnico: true, status: { in: ["CONFIRMADO", "REVERTIDO"] } } },
    }) }),
  }));
  expect(Object.keys(resposta)).toEqual(produtos);
  expect(resposta.p1).toEqual([
    { id: "C", codigo: "C", fabricante: null, lotePrincipalId: null, validade, nome: "Produto p1 — validade 15/10/2026",
      origemRastreio: "INFORMADA", saldo: "1.005", aliases: [{ id: "A", codigo: "A" }, { id: "D", codigo: "D" }] },
    { id: "E", codigo: "E", fabricante: null, lotePrincipalId: null, validade: null, nome: "Legado",
      origemRastreio: "INFORMADA", saldo: "-0.005", aliases: [] },
  ]);
  expect(resposta.p2).toMatchObject([{ id: "B", saldo: "0" }]);
  expect(resposta.p3).toEqual([]);
  expect(resposta.p50).toEqual([]);
});

it("aplica a data inclusive e o sítio principal às alocações, mesmo quando só o alias tem movimento", async () => {
  const escopo = { OR: [{ propriedadeId: 4 }, { propriedadeId: null }] };
  mocks.escopo.mockResolvedValue(escopo);
  mocks.partidas.mockResolvedValue([
    partida("A", "p", null), partida("B", "p", "A", alocacao("ENTRADA", "5")),
  ]);
  const data = new Date("2026-10-14");
  const resposta = await listarPartidas("p", 4, data);
  expect(mocks.partidas.mock.calls[0][0].select.alocacoes.where.movimentoEstoque).toEqual({
    ...escopo, data: { lte: data }, status: { in: ["CONFIRMADO", "REVERTIDO"] },
  });
  expect(resposta).toMatchObject([{ id: "A", saldo: "5", aliases: [{ id: "B", codigo: "B" }] }]);
});

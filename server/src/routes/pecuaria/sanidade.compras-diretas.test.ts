import { Prisma } from "@prisma/client";
import { beforeEach, expect, it, vi } from "vitest";
import { sanidadeRouter } from "./sanidade.js";

const mocks = vi.hoisted(() => ({ leitura: vi.fn(), escrita: vi.fn(), consultar: vi.fn() }));
vi.mock("../../services/propriedade.js", () => ({
  resolverEscopoLeitura: mocks.leitura, resolverEscopoEscrita: mocks.escrita,
}));
vi.mock("../../db.js", () => ({ prisma: { $queryRaw: mocks.consultar } }));

beforeEach(() => { vi.resetAllMocks(); });

it("obtém as compras diretas do sítio explícito em uma única consulta preservando os campos da seleção", async () => {
  mocks.escrita.mockResolvedValue(7);
  mocks.consultar.mockResolvedValue([{
    id: "item", produtoId: "p", quantidade: new Prisma.Decimal("1.050"), unidade: "ML",
    nome: "Produto", numero: 17, data: new Date("2026-10-18"), disponivel: new Prisma.Decimal("0.005"),
  }]);
  const res = await sanidadeRouter.request("/compras-diretas?propriedadeId=7");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual([{
    id: "item", produtoId: "p", quantidade: "1.05", unidade: "ML", disponivel: "0.005",
    produto: { nome: "Produto" }, operacao: { numero: 17, data: "2026-10-18T00:00:00.000Z" },
  }]);
  expect(mocks.escrita).toHaveBeenCalledWith(expect.anything(), 7);
  expect(mocks.leitura).not.toHaveBeenCalled();
  expect(mocks.consultar).toHaveBeenCalledTimes(1);
  expect(mocks.consultar.mock.calls[0][0].values).toContain(7);
});

it("usa o escopo de leitura no consolidado e recusa sítio inválido antes da consulta", async () => {
  mocks.leitura.mockResolvedValue(null);
  mocks.consultar.mockResolvedValue([]);
  const res = await sanidadeRouter.request("/compras-diretas");
  expect(await res.json()).toEqual([]);
  expect(mocks.leitura).toHaveBeenCalledTimes(1);
  expect(mocks.consultar.mock.calls[0][0].sql).not.toContain('o."propriedadeId" =');
  expect((await sanidadeRouter.request("/compras-diretas?propriedadeId=0")).status).toBe(422);
  expect(mocks.escrita).not.toHaveBeenCalled();
  expect(mocks.consultar).toHaveBeenCalledTimes(1);
});

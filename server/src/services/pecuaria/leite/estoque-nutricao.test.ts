import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { consultarEstoqueLeiteNutricaoTx } from "./estoque-nutricao.js";

const dia = new Date("2026-10-20");
const D = (valor: number) => new Prisma.Decimal(valor);
const leite = "leite-v5";
const fisico = (propriedadeId: number, tipo: string, quantidade: number) => ({
  produtoId: leite, propriedadeId, tipo, metodoValorizacao: "LEITE_FIFO_V1", _sum: { quantidade: D(quantidade) },
});
function origem(propriedadeId: number, quantidade: number, natureza: string, valor: number | null) {
  return {
    movimento: { produtoId: leite, propriedadeId, quantidade: D(quantidade) },
    classificacoes: [{ natureza }], lotesColostro: [],
    alocacoes: [{ id: "baixa", quantidade: D(2), valorTotal: null }],
    apuracoes: valor == null ? [] : [{ valorTotal: D(valor), apropriacoes: [{ alocacaoId: "baixa", valorTotal: D(4) }] }],
  };
}
function preparar() {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ modo: "UNICO" }]),
    produto: { findMany: vi.fn().mockResolvedValue([{ id: leite }]) },
    movimentoEstoque: { groupBy: vi.fn().mockResolvedValue([
      fisico(1, "ENTRADA", 15), fisico(1, "SAIDA", 4),
      fisico(3, "ENTRADA", 5), fisico(3, "SAIDA", 2),
    ]) },
    entradaProducaoLeite: { findMany: vi.fn().mockResolvedValue([
      origem(1, 10, "COMERCIAL", 20), origem(1, 5, "COLOSTRO", 100), origem(3, 5, "NAO_COMERCIAL", null),
    ]) },
  };
  return { tx, banco: tx as unknown as Prisma.TransactionClient };
}
describe("leite disponível para cobertura nutricional do estoque único", () => {
  it("agrupa em uma consulta por fonte e mantém quantidade e valor elegíveis separados por sítio", async () => {
    const { tx, banco } = preparar();

    const resultado = await consultarEstoqueLeiteNutricaoTx(banco, null, true, dia);

    expect(resultado).toEqual({ produtoIds: [leite], itens: [
      { produtoId: leite, propriedadeId: 1, saldo: 8, valor: 16 },
      { produtoId: leite, propriedadeId: 3, saldo: 3, valor: null },
    ] });
    expect(tx.produto.findMany).toHaveBeenCalledOnce();
    expect(tx.movimentoEstoque.groupBy).toHaveBeenCalledOnce();
    expect(tx.entradaProducaoLeite.findMany).toHaveBeenCalledOnce();
    expect(tx.movimentoEstoque.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ propriedade: { ativo: true }, estoqueUnico: true }),
    }));
  });

  it("reconhece o produto, mas mantém vazio o sítio sem origem, mesmo com produção em outro sítio", async () => {
    const { tx, banco } = preparar();
    tx.movimentoEstoque.groupBy.mockResolvedValue([]);
    tx.entradaProducaoLeite.findMany.mockResolvedValue([]);

    expect(await consultarEstoqueLeiteNutricaoTx(banco, 2, true, dia)).toEqual({ produtoIds: [leite], itens: [] });
    expect(tx.entradaProducaoLeite.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ movimento: expect.objectContaining({ propriedadeId: 2, metodoValorizacao: "LEITE_FIFO_V1" }) }),
    }));
  });

  it("oculta valor sem a permissão, sinaliza saldo não conciliado e deixa produtos gerais no estoque por sítio", async () => {
    const { tx, banco } = preparar();
    expect((await consultarEstoqueLeiteNutricaoTx(banco, null, false, dia)).itens[0]).toMatchObject({ saldo: 8, valor: null });

    tx.movimentoEstoque.groupBy.mockResolvedValue([fisico(1, "ENTRADA", 16)]);
    tx.entradaProducaoLeite.findMany.mockResolvedValue([origem(1, 10, "COMERCIAL", 20)]);
    expect((await consultarEstoqueLeiteNutricaoTx(banco, 1, true, dia)).itens[0]).toMatchObject({ saldo: null, valor: null });

    tx.$queryRaw.mockResolvedValue([{ modo: "POR_SITIO" }]);
    expect(await consultarEstoqueLeiteNutricaoTx(banco, 1, true, dia)).toEqual({ produtoIds: [], itens: [] });
  });
});

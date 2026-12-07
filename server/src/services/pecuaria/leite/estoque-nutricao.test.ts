import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { consultarEstoqueLeiteNutricaoTx } from "./estoque-nutricao.js";

const dia = new Date("2026-10-20");
const D = (valor: number) => new Prisma.Decimal(valor);
const leite = "leite-v5";
const alternativo = "outro-leite-v5";
const fisico = (propriedadeId: number, tipo: string, quantidade: number, produtoId = leite) => ({
  produtoId, propriedadeId, tipo, metodoValorizacao: "LEITE_FIFO_V1", _sum: { quantidade: D(quantidade) },
});
function origem(propriedadeId: number, quantidade: number, natureza: string, valor: number | null, produtoId = leite, consumo = 2) {
  return {
    movimento: { produtoId, propriedadeId, quantidade: D(quantidade) },
    classificacoes: [{ natureza }], lotesColostro: [],
    alocacoes: [{ id: "baixa", quantidade: D(consumo), valorTotal: null }],
    apuracoes: valor == null ? [] : [{ valorTotal: D(valor), apropriacoes: [{ alocacaoId: "baixa", valorTotal: D(4) }] }],
  };
}
function preparar() {
  const presenca = vi.fn().mockResolvedValue([{ produtoId: leite, propriedadeId: 1 }, { produtoId: leite, propriedadeId: 3 }]);
  const razao = vi.fn().mockResolvedValue([
    fisico(1, "ENTRADA", 15), fisico(1, "SAIDA", 4),
    fisico(3, "ENTRADA", 5), fisico(3, "SAIDA", 2),
  ]);
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ modo: "UNICO" }]),
    propriedade: { findMany: vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]) },
    movimentoEstoque: { groupBy: vi.fn((arg: { by: string[] }) => arg.by.length === 2 ? presenca(arg) : razao(arg)) },
    entradaProducaoLeite: { findMany: vi.fn().mockResolvedValue([
      origem(1, 10, "COMERCIAL", 20), origem(1, 5, "COLOSTRO", 100), origem(3, 5, "NAO_COMERCIAL", null),
    ]) },
  };
  return { tx, presenca, razao, banco: tx as unknown as Prisma.TransactionClient };
}
describe("leite disponível para cobertura nutricional do estoque único", () => {
  it("agrupa em uma consulta por fonte e mantém quantidade e valor elegíveis separados por sítio", async () => {
    const { tx, banco } = preparar();

    const resultado = await consultarEstoqueLeiteNutricaoTx(banco, null, true, dia);

    expect(resultado).toEqual({ produtoIds: [leite], itens: [
      { produtoId: leite, propriedadeId: 1, saldo: 8, valor: 16 },
      { produtoId: leite, propriedadeId: 3, saldo: 3, valor: null },
    ], produtosPorSitio: [{ propriedadeId: 1, produtoIds: [leite] }, { propriedadeId: 3, produtoIds: [leite] }],
    saldosPorSitio: [{ propriedadeId: 1, saldo: 8, valor: 16 }, { propriedadeId: 3, saldo: 3, valor: null }] });
    expect(tx.propriedade.findMany).toHaveBeenCalledOnce();
    expect(tx.movimentoEstoque.groupBy).toHaveBeenCalledTimes(2);
    expect(tx.entradaProducaoLeite.findMany).toHaveBeenCalledOnce();
    expect(tx.movimentoEstoque.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ propriedade: { ativo: true }, estoqueUnico: true }),
    }));
  });

  it("reconhece o produto, mas mantém vazio o sítio sem origem, mesmo com produção em outro sítio", async () => {
    const { tx, banco, razao } = preparar();
    razao.mockResolvedValue([]);
    tx.entradaProducaoLeite.findMany.mockResolvedValue([]);

    expect(await consultarEstoqueLeiteNutricaoTx(banco, 2, true, dia)).toEqual({ produtoIds: [leite], itens: [], produtosPorSitio: [], saldosPorSitio: [] });
    expect(tx.entradaProducaoLeite.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ movimento: expect.objectContaining({ propriedadeId: 2, metodoValorizacao: "LEITE_FIFO_V1" }) }),
    }));
  });

  it("oculta valor sem a permissão, sinaliza saldo não conciliado e deixa produtos gerais no estoque por sítio", async () => {
    const { tx, banco, razao } = preparar();
    expect((await consultarEstoqueLeiteNutricaoTx(banco, null, false, dia)).itens[0]).toMatchObject({ saldo: 8, valor: null });

    razao.mockResolvedValue([fisico(1, "ENTRADA", 16)]);
    tx.entradaProducaoLeite.findMany.mockResolvedValue([origem(1, 10, "COMERCIAL", 20)]);
    expect((await consultarEstoqueLeiteNutricaoTx(banco, 1, true, dia)).itens[0]).toMatchObject({ saldo: null, valor: null });

    tx.$queryRaw.mockResolvedValue([{ modo: "POR_SITIO" }]);
    expect(await consultarEstoqueLeiteNutricaoTx(banco, 1, true, dia)).toEqual({ produtoIds: [], itens: [], produtosPorSitio: [], saldosPorSitio: [] });
  });

  it.each([0, 20])("soma a oferta local uma vez mesmo quando o SKU da receita tem %s litro(s) restante(s)", async restante => {
    const { tx, banco, presenca, razao } = preparar();
    presenca.mockResolvedValue([{ produtoId: leite, propriedadeId: 1 }, { produtoId: alternativo, propriedadeId: 1 }]);
    razao.mockResolvedValue([
      fisico(1, "ENTRADA", 22), fisico(1, "SAIDA", 22 - restante),
      fisico(1, "ENTRADA", 42, alternativo), fisico(1, "SAIDA", 2, alternativo),
    ]);
    tx.entradaProducaoLeite.findMany.mockResolvedValue([
      origem(1, 22, "COMERCIAL", restante ? 44 : null, leite, 22 - restante),
      origem(1, 42, "NAO_COMERCIAL", 84, alternativo),
    ]);

    const resposta = await consultarEstoqueLeiteNutricaoTx(banco, 1, true, dia);
    expect(resposta.itens).toEqual([
      { produtoId: leite, propriedadeId: 1, saldo: restante, valor: restante ? 40 : null },
      { produtoId: alternativo, propriedadeId: 1, saldo: 40, valor: 80 },
    ]);
    expect(resposta.produtosPorSitio).toEqual([{ propriedadeId: 1, produtoIds: [leite, alternativo] }]);
    expect(resposta.saldosPorSitio).toEqual([{ propriedadeId: 1, saldo: 40 + restante, valor: 80 + 2 * restante }]);
  });
});

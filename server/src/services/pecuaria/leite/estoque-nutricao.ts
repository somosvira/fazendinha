import { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { modoEstoque } from "../../estoque/configuracao.js";
import { calcularSaldoOrigemLeite, METODO_LEITE } from "../../estoque/leite.js";
import { hojeFazendaDate } from "../rebanho/regras.js";

type EstoqueLeiteNutricao = {
  produtoIds: string[];
  itens: { produtoId: string; propriedadeId: number; saldo: number | null; valor: number | null }[];
  produtosPorSitio: { propriedadeId: number; produtoIds: string[] }[];
  saldosPorSitio: { propriedadeId: number; saldo: number | null; valor: number | null }[];
};
const zero = new Prisma.Decimal(0);

export async function consultarEstoqueLeiteNutricaoTx(
  tx: Prisma.TransactionClient, propriedadeId: number | null, verValores: boolean, data: Date,
): Promise<EstoqueLeiteNutricao> {
  const vazio = { produtoIds: [], itens: [], produtosPorSitio: [], saldosPorSitio: [] };
  if (await modoEstoque(tx) !== "UNICO") return vazio;
  const [producoes, sitios] = await Promise.all([
    tx.movimentoEstoque.groupBy({
      by: ["produtoId", "propriedadeId"],
      where: { estoqueUnico: true, metodoValorizacao: METODO_LEITE, entradaProducaoLeite: { isNot: null },
        produto: { ativo: true, unidade: "L", rastrearPartidas: false } },
      orderBy: [{ propriedadeId: "asc" }, { produtoId: "asc" }],
    }),
    propriedadeId == null
      ? tx.propriedade.findMany({ where: { ativo: true }, select: { id: true } })
      : [{ id: propriedadeId }],
  ]);
  const produtoIds = [...new Set(producoes.map(p => p.produtoId))].sort();
  if (!produtoIds.length) return vazio;
  const produtosNoSitio = new Map(sitios.map(s => [s.id, [] as string[]]));
  for (const p of producoes) if (p.propriedadeId != null) produtosNoSitio.get(p.propriedadeId)?.push(p.produtoId);
  const produtosPorSitio = [...produtosNoSitio].flatMap(([id, ids]) => ids.length ? [{ propriedadeId: id, produtoIds: ids }] : []);

  const movimento: Prisma.MovimentoEstoqueWhereInput = {
    produtoId: { in: produtoIds }, estoqueUnico: true, data: { lte: data },
    ...(propriedadeId == null ? { propriedade: { ativo: true } } : { propriedadeId }),
  };
  const [razao, origens] = await Promise.all([
    tx.movimentoEstoque.groupBy({
      by: ["produtoId", "propriedadeId", "tipo", "metodoValorizacao"],
      where: { ...movimento, status: { in: ["CONFIRMADO", "REVERTIDO"] } },
      _sum: { quantidade: true },
    }),
    tx.entradaProducaoLeite.findMany({
      where: { status: "CONFIRMADA", movimento: { ...movimento, status: "CONFIRMADO", metodoValorizacao: METODO_LEITE } },
      select: {
        movimento: { select: { produtoId: true, propriedadeId: true, quantidade: true } },
        classificacoes: { orderBy: { versao: "desc" }, take: 1, select: { natureza: true } },
        lotesColostro: { where: { status: "CONFIRMADO" }, take: 1, select: { id: true } },
        apuracoes: { orderBy: { versao: "desc" }, take: 1,
          select: { valorTotal: true, apropriacoes: { select: { alocacaoId: true, valorTotal: true } } } },
        alocacoes: { where: { movimento: { status: "CONFIRMADO", reversaoDeId: null, data: { lte: data } } },
          select: { id: true, quantidade: true, valorTotal: true } },
      },
    }),
  ]);
  const grupos = new Map<string, {
    produtoId: string; propriedadeId: number; fisico: Prisma.Decimal; lastro: Prisma.Decimal;
    saldo: Prisma.Decimal; valor: Prisma.Decimal | null; confiavel: boolean;
  }>();
  function grupo(produtoId: string, propriedadeId: number) {
    const chave = `${propriedadeId}:${produtoId}`;
    const existente = grupos.get(chave);
    if (existente) return existente;
    const novo = { produtoId, propriedadeId, fisico: zero, lastro: zero, saldo: zero,
      valor: zero as Prisma.Decimal | null, confiavel: true };
    grupos.set(chave, novo);
    return novo;
  }
  for (const item of razao) {
    if (item.propriedadeId == null) continue;
    const g = grupo(item.produtoId, item.propriedadeId);
    const quantidade = item._sum.quantidade ?? zero;
    g.fisico = item.tipo === "SAIDA" ? g.fisico.minus(quantidade) : g.fisico.plus(quantidade);
    if (item.metodoValorizacao !== METODO_LEITE) g.confiavel = false;
  }
  for (const origem of origens) {
    const m = origem.movimento;
    if (m.propriedadeId == null) continue;
    const g = grupo(m.produtoId, m.propriedadeId);
    const { quantidade, valor } = calcularSaldoOrigemLeite(m.quantidade, origem.apuracoes[0], origem.alocacoes);
    g.lastro = g.lastro.plus(quantidade);
    if (quantidade.lt(0)) g.confiavel = false;
    if (!quantidade.gt(0) || origem.lotesColostro.length || !["COMERCIAL", "NAO_COMERCIAL"].includes(origem.classificacoes[0]?.natureza ?? "")) continue;
    g.saldo = g.saldo.plus(quantidade);
    g.valor = g.valor != null && valor != null ? g.valor.plus(valor) : null;
  }
  const saldos = new Map<number, { saldo: Prisma.Decimal | null; valor: Prisma.Decimal | null }>();
  const itens = [...grupos.values()].map(g => {
    const confiavel = g.confiavel && g.fisico.eq(g.lastro);
    const atual = saldos.get(g.propriedadeId) ?? { saldo: zero, valor: zero };
    saldos.set(g.propriedadeId, {
      saldo: confiavel && atual.saldo != null ? atual.saldo.plus(g.saldo) : null,
      valor: confiavel && atual.valor != null && g.valor != null ? atual.valor.plus(g.valor) : null,
    });
    return { produtoId: g.produtoId, propriedadeId: g.propriedadeId, saldo: confiavel ? g.saldo.toNumber() : null,
      valor: confiavel && verValores && g.saldo.gt(0) ? g.valor?.toNumber() ?? null : null };
  });
  const saldosPorSitio = [...saldos].map(([id, s]) => ({
    propriedadeId: id, saldo: s.saldo?.toNumber() ?? null,
    valor: verValores && s.saldo?.gt(0) ? s.valor?.toNumber() ?? null : null,
  }));
  return { produtoIds, itens, produtosPorSitio, saldosPorSitio };
}

export function consultarEstoqueLeiteNutricao(propriedadeId: number | null, verValores: boolean) {
  return prisma.$transaction(tx => consultarEstoqueLeiteNutricaoTx(tx, propriedadeId, verValores, hojeFazendaDate()), {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  });
}

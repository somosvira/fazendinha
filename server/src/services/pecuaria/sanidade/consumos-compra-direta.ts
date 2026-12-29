import type { Prisma } from "@prisma/client";
import { aplicacaoComConsumoOuAtribuicao } from "../reproducao/atribuicoes-servico.js";

/** A anulação pode preservar o consumo físico. Vale a mesma regra da gravação individual. */
export async function consumosComprasDiretasTx(tx: Prisma.TransactionClient, ids: string[]) {
  const consumos = new Map<string, Prisma.Decimal>();
  if (!ids.length) return consumos;
  const totais = await tx.aplicacaoProduto.groupBy({
    by: ["itemCompraDiretaId"],
    where: { itemCompraDiretaId: { in: ids }, ...aplicacaoComConsumoOuAtribuicao },
    _sum: { quantidadeCompraDireta: true },
  });
  for (const { itemCompraDiretaId, _sum } of totais) {
    if (itemCompraDiretaId && _sum.quantidadeCompraDireta) consumos.set(itemCompraDiretaId, _sum.quantidadeCompraDireta);
  }
  return consumos;
}

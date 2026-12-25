import { Prisma } from "@prisma/client";

/** Todos os movimentos contam no saldo, inclusive estornos e lançamentos sem descrição visível.
 * A presença da chave distingue uma conta sem histórico de uma cuja variação é zero. */
export async function variacoesPorConta(tx: Prisma.TransactionClient, ids: string[]) {
  const saldos = new Map<string, Prisma.Decimal>();
  if (!ids.length) return saldos;
  const grupos = await tx.movimentoConta.groupBy({
    by: ["contaId", "direcao"],
    where: { contaId: { in: ids } },
    _sum: { valor: true },
  });
  for (const { contaId, direcao, _sum } of grupos) {
    // valor é NOT NULL e cada grupo tem pelo menos um movimento.
    if (_sum.valor == null) throw new Error("Movimentos sem total para calcular o saldo da conta");
    const saldo = saldos.get(contaId) ?? new Prisma.Decimal(0);
    saldos.set(contaId, direcao === "ENTRADA" ? saldo.plus(_sum.valor) : saldo.minus(_sum.valor));
  }
  return saldos;
}

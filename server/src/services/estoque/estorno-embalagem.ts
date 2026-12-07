import type { Prisma } from "@prisma/client";
import { ValorizacaoError } from "./valorizacao.calc.js";

/** Chamado sob a trava de valorização, antes de gravar qualquer efeito do estorno. */
export async function exigirEstornoForaDoPredecessorTx(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  produtoId: string,
) {
  const [produto] = await tx.$queryRaw<{ reclassificado: boolean }[]>`
    SELECT public.produto_tem_sucessor_embalagem_v1(${produtoId}) AS reclassificado`;
  if (produto?.reclassificado) {
    throw new ValorizacaoError("CONFLITO", "O estorno alteraria o saldo do cadastro anterior. Concilie a correção com o estoque reclassificado.");
  }
}

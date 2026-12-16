import type { Prisma } from "@prisma/client";
import { ValorizacaoError } from "./valorizacao.calc.js";

/** Chamado sob a trava de valorização, antes de gravar qualquer efeito do estorno. */
export async function exigirEstornoForaDoPredecessorTx(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  produtoId: string,
) {
  const [produto] = await tx.$queryRaw<{ ativo: boolean; reclassificado: boolean }[]>`
    SELECT p.ativo, public.produto_tem_sucessor_embalagem_v1(p.id) AS reclassificado
    FROM public."Produto" p WHERE p.id = ${produtoId} FOR SHARE`;
  if (produto?.reclassificado) {
    throw new ValorizacaoError("CONFLITO", "O estorno alteraria o saldo do cadastro anterior. Concilie a correção com o estoque reclassificado.");
  }
  if (produto?.ativo === false) {
    throw new ValorizacaoError("CONFLITO", "Reative o produto antes de estornar um movimento de estoque.");
  }
}

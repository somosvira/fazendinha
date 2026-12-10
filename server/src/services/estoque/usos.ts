import type { Prisma } from "@prisma/client";

/** A criação de vínculos e a retirada de usos precisam conferir a mesma versão do Produto. */
export async function travarUsosProduto(tx: Prisma.TransactionClient, produtoIds: string[]) {
  const ids = [...new Set(produtoIds)].sort();
  for (const id of ids) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`produto-usos:${id}`}))`;
  }
  if (ids.length) {
    // Também invalida um snapshot antigo em transações Serializable quando a
    // unidade, situação ou adoção do produto mudou enquanto aguardava a trava.
    await tx.$executeRaw`
      SELECT id FROM public."Produto"
      WHERE id = ANY(${ids}::text[]) OR "produtoCatalogoId"::text = ANY(${ids}::text[])
      ORDER BY id FOR SHARE`;
  }
}

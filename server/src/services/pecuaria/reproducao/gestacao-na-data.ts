import type { Prisma } from "@prisma/client";

/** A tentativa vinculada comprova início anterior ao diagnóstico. */
export function gestacaoVigenteNoDiaTx(tx: Prisma.TransactionClient, animalId: string, data: Date) {
  return tx.gestacaoAnimal.findFirst({
    where: {
      animalId,
      status: "VALIDO",
      AND: [
        { OR: [{ inicio: { lte: data } }, { inicio: null, confirmadaEm: { lte: data } }] },
        { OR: [{ encerradaEm: null }, { encerradaEm: { gte: data } }] },
      ],
    },
    select: { id: true },
  });
}

import type { Prisma } from "@prisma/client";

/** A anulação documental não descarta uma administração confirmada ou ainda em revisão. */
export const comEvidenciaAdministracao = {
  OR: [
    { status: "VALIDO" },
    { consumoMantido: true, OR: [{ administracaoMantida: true }, { administracaoMantida: null }] },
  ],
} satisfies Prisma.AplicacaoProdutoWhereInput;

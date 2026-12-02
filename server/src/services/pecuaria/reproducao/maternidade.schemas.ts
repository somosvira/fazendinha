import { z } from "zod";

export const partoDeclaradoSchema = z
  .object({
    id: z.string().uuid(),
    crias: z
      .array(
        z
          .object({
            animalId: z.string().uuid(),
            maeGeneticaDeclarada: z.boolean().optional(),
          })
          .strict(),
      )
      .max(10),
    referencia: z
      .union([
        z.string().date(),
        z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
        z.string().regex(/^\d{4}$/),
      ])
      .nullish(),
    saldoAnterior: z.enum(["INCLUIDO", "ADICIONAL", "A_CONFERIR"]),
    observacao: z.string().trim().max(500).nullish(),
  })
  .strict();
export type PartoDeclaradoInput = z.infer<typeof partoDeclaradoSchema>;

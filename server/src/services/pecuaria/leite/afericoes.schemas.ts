import { Prisma } from "@prisma/client";
import { z } from "zod";
import { dataLeiteSchema, propriedadeLeiteSchema } from "./schemas.js";

const uuid = z.string().uuid();
const litros = z.number().finite().min(0).max(9999999.999).refine(
  valor => new Prisma.Decimal(valor).decimalPlaces() <= 3,
  "Informe litros, inclusive zero, com até três casas decimais",
);

export const consultarAfericoesSchema = z.object({
  lactacaoId: uuid.optional(),
  pagina: z.coerce.number().int().positive().max(1000000).default(1),
  tamanho: z.coerce.number().int().min(1).max(100).default(20),
  propriedadeId: z.coerce.number().pipe(propriedadeLeiteSchema).optional(),
}).strict();

export const registrarAfericaoSchema = z.object({
  data: dataLeiteSchema,
  litros,
  chaveIdempotencia: uuid,
  confirmarDuplicidade: z.boolean().optional(),
}).strict();

export const anularAfericaoSchema = z.object({
  versaoEsperada: z.number().int().positive(),
  motivo: z.string().trim().min(5).max(500),
}).strict();

export const corrigirAfericaoSchema = anularAfericaoSchema.extend({ litros });

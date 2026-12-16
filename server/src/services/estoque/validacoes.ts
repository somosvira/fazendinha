import { Prisma } from "@prisma/client";
import { z } from "zod";
import { hojeFazenda } from "../pecuaria/rebanho/regras.js";

export const mensagemQuantidadeEstoque = "Informe uma quantidade dentro do limite de 999.999.999,999, com até três casas decimais";

export function quantidadeEstoqueRepresentavel(
  valor: Prisma.Decimal,
  { permiteNegativo = false, permiteZero = false } = {},
) {
  return valor.isFinite() && valor.abs().lte("999999999.999") && valor.decimalPlaces() <= 3
    && (permiteNegativo || !valor.lt(0)) && (permiteZero || !valor.isZero());
}

export const quantidadeEstoqueTextoSchema = z.string()
  .regex(/^\d{1,9}(\.\d{1,3})?$/, mensagemQuantidadeEstoque)
  .refine(valor => Number(valor) > 0, "A quantidade deve ser maior que zero");

export const quantidadeEstoqueNumeroSchema = z.number().finite()
  .refine(valor => quantidadeEstoqueRepresentavel(new Prisma.Decimal(valor)), mensagemQuantidadeEstoque);

export const dataFisicaSchema = z.string().date("Informe uma data válida")
  .refine(valor => !valor.startsWith("0000-"), "Informe uma data válida");

/** Converte o dia civil para o formato de gravação usado pelas colunas @db.Date. */
export function resolverDataFisica(data: string | undefined, hoje = hojeFazenda()): Date | null {
  const dia = data ?? hoje;
  if (!dataFisicaSchema.safeParse(dia).success || dia > hoje) return null;
  return new Date(dia);
}

export function valorEstoqueRepresentavel(valor: Prisma.Decimal) {
  return valor.isFinite() && valor.gte(0) && valor.lte("999999999999.99") && valor.decimalPlaces() <= 2;
}

export function custoEstoqueRepresentavel(valor: Prisma.Decimal) {
  return valor.isFinite() && valor.gte(0) && valor.lte("9999999999.9999") && valor.decimalPlaces() <= 4;
}

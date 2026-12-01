import { z } from "zod";
import { animalCompraSchema } from "../pecuaria/rebanho/schemas.js";
import { percentualEmUnidades, RateioError, UM_INTEIRO } from "./rateio.calc.js";

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida");
const uuid = z.string().uuid();
const percentualTexto = z.string().trim().min(1, "Informe o percentual").max(20);

export class LeiloesError extends Error {
  constructor(public code: "NAO_ENCONTRADO" | "VALIDACAO" | "CONFLITO", message: string, public campo?: string) {
    super(message);
    this.name = "LeiloesError";
  }
}

export const cotaSchema = z.union([
  z.object({ propria: z.literal(true), percentual: percentualTexto }).strict(),
  z.object({ parceiroId: uuid, percentual: percentualTexto }).strict(),
]);
export type CotaInput = z.infer<typeof cotaSchema>;

/** Soma exata de 100%, percentuais > 0, uma cota nossa e sócios sem repetição. */
export function validarCotas(cotas: CotaInput[], ctx: z.RefinementCtx, caminho: (string | number)[] = ["cotas"]) {
  const proprias = cotas.filter((c) => "propria" in c).length;
  if (proprias !== 1) ctx.addIssue({ code: "custom", path: caminho, message: "Inclua a nossa parte uma única vez" });
  if (cotas.length < 2) ctx.addIssue({ code: "custom", path: caminho, message: "Um condomínio tem ao menos dois sócios" });
  const vistos = new Set<string>();
  let soma = 0n;
  for (const [i, cota] of cotas.entries()) {
    if ("parceiroId" in cota) {
      if (vistos.has(cota.parceiroId)) ctx.addIssue({ code: "custom", path: [...caminho, i, "parceiroId"], message: "Sócio repetido no condomínio" });
      vistos.add(cota.parceiroId);
    }
    try {
      const unidades = percentualEmUnidades(cota.percentual);
      if (unidades <= 0n) ctx.addIssue({ code: "custom", path: [...caminho, i, "percentual"], message: "O percentual precisa ser maior que zero" });
      soma += unidades;
    } catch (erro) {
      ctx.addIssue({ code: "custom", path: [...caminho, i, "percentual"], message: erro instanceof RateioError ? erro.message : "Percentual inválido" });
      return;
    }
  }
  if (soma !== UM_INTEIRO) ctx.addIssue({ code: "custom", path: caminho, message: "Os percentuais dos sócios precisam somar 100%" });
}

const animalSitioSchema = z.object({
  destino: z.literal("SITIO"),
  dados: animalCompraSchema,
  registro: z.string().trim().max(60).nullable().optional(),
}).strict();

const animalForaSchema = z.object({
  destino: z.literal("FORA"),
  custodianteId: uuid,
  nome: z.string().trim().min(1, "Informe o nome do animal").max(120),
  sexo: z.enum(["F", "M"]),
  registro: z.string().trim().max(60).nullable().optional(),
}).strict();

export const registrarArremateSchema = z.object({
  propriedadeId: z.number().int().positive().optional(),
  chave: uuid.optional(),
  leilao: z.object({
    nome: z.string().trim().min(2, "Informe o leilão").max(160),
    data: dataIso,
    lote: z.string().trim().min(1, "Informe o lote").max(40),
    leiloeiraId: uuid,
    vendedorId: uuid.nullable().optional(),
    numeroNota: z.string().trim().max(60).nullable().optional(),
  }).strict(),
  animal: z.discriminatedUnion("destino", [animalSitioSchema, animalForaSchema]),
  lance: z.object({
    valorParcela: z.coerce.number().positive("Informe o lance por parcela").max(99_999_999.99),
    parcelas: z.number().int().min(1).max(120),
    comissaoPct: z.coerce.number().min(0).max(20).default(0),
  }).strict(),
  pagamento: z.object({
    primeiroVencimento: dataIso,
    frequencia: z.enum(["MENSAL", "SEMANAL"]).default("MENSAL"),
    comissaoVencimento: dataIso.nullable().optional(),
  }).strict(),
  /** null = só nós (a nota inteira é nossa). */
  cotas: z.array(cotaSchema).max(20).nullable(),
  categoriaId: uuid.nullable().optional(),
  centroCustoId: uuid,
}).strict().superRefine((input, ctx) => {
  if (input.cotas) validarCotas(input.cotas, ctx);
  if (input.animal.destino === "FORA" && !input.cotas) ctx.addIssue({ code: "custom", path: ["animal", "destino"], message: "Animal que fica com outra pessoa só entra como condomínio" });
});
export type RegistrarArremateInput = z.infer<typeof registrarArremateSchema>;

export const ajustarComposicaoSchema = z.object({
  /** Sítio do condomínio; sem ele vale o escopo de escrita da sessão (nunca o consolidado). */
  propriedadeId: z.number().int().positive().optional(),
  vigenteDesde: dataIso,
  motivo: z.string().trim().min(5, "Explique o motivo do ajuste").max(500),
  cotas: z.array(cotaSchema).min(2).max(20),
}).strict().superRefine((input, ctx) => validarCotas(input.cotas, ctx));
export type AjustarComposicaoInput = z.infer<typeof ajustarComposicaoSchema>;

export const criarParceiroLeilaoSchema = z.object({
  nome: z.string().trim().min(2).max(160),
  papel: z.enum(["SOCIO_CONDOMINIO", "FORNECEDOR"]),
  documento: z.string().trim().max(20).nullable().optional(),
}).strict();

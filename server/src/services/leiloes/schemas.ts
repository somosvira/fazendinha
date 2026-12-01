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

/** Doadora ou touro: do rebanho, genitor de fora já cadastrado ou cadastro rápido. */
export const genitorRefSchema = z.union([
  z.object({ animalId: uuid }).strict(),
  z.object({ genitorExternoId: uuid }).strict(),
  z.object({ novo: z.object({ nome: z.string().trim().min(2, "Informe o nome").max(120), registro: z.string().trim().max(60).nullable().optional() }).strict() }).strict(),
]);
export type GenitorRef = z.infer<typeof genitorRefSchema>;

const receptoraArremateSchema = z.discriminatedUnion("onde", [
  /** Fica com o vendedor ou um sócio até o nascimento. */
  z.object({ onde: z.literal("FORA"), custodianteId: uuid }).strict(),
  /** Vem para o sítio: entra no rebanho como receptora, prenhe. */
  z.object({ onde: z.literal("SITIO"), dados: animalCompraSchema }).strict(),
]);

/** Ativo de genética arrematado (entrega 1: prenhez). Ver docs/pecuaria/planos/ativos-geneticos.md. */
export const ativoArremateSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("PRENHEZ"),
    doadora: genitorRefSchema,
    touro: genitorRefSchema,
    previsaoParto: dataIso,
    sexoPrevisto: z.enum(["F", "M"]).nullable().optional(),
    receptora: receptoraArremateSchema,
  }).strict(),
  z.object({
    tipo: z.literal("ASPIRACAO"),
    doadora: genitorRefSchema,
    /** null = livre acasalamento (o touro é definido no resultado). */
    touro: genitorRefSchema.nullable(),
    dataPrevista: dataIso.nullable().optional(),
    local: z.string().trim().max(120).nullable().optional(),
  }).strict(),
  z.object({
    tipo: z.literal("EMBRIOES"),
    doadora: genitorRefSchema,
    touro: genitorRefSchema,
    quantidade: z.number().int().min(1, "Informe a quantidade de embriões").max(500),
    estado: z.enum(["VITRIFICADO", "FRESCO"]),
    local: z.string().trim().max(120).nullable().optional(),
  }).strict(),
]);
export type AtivoArremateInput = z.infer<typeof ativoArremateSchema>;

export const registrarArremateSchema = z.object({
  propriedadeId: z.number().int().positive().optional(),
  chave: uuid.optional(),
  /** Proposta da caixa de arremates que originou este registro (marcada como registrada na mesma transação). */
  propostaId: uuid.optional(),
  leilao: z.object({
    nome: z.string().trim().min(2, "Informe o leilão").max(160),
    data: dataIso,
    lote: z.string().trim().min(1, "Informe o lote").max(40),
    leiloeiraId: uuid,
    vendedorId: uuid.nullable().optional(),
    numeroNota: z.string().trim().max(60).nullable().optional(),
  }).strict(),
  animal: z.discriminatedUnion("destino", [animalSitioSchema, animalForaSchema]).optional(),
  ativo: ativoArremateSchema.optional(),
  lance: z.object({
    valorParcela: z.coerce.number().positive("Informe o lance por parcela").max(99_999_999.99),
    parcelas: z.number().int().min(1).max(120),
    comissaoPct: z.coerce.number().min(0).max(20).default(0),
  }).strict(),
  pagamento: z.object({
    /** Parcelas iguais e periódicas a partir desta data (dispensado quando há `grupos`). */
    primeiroVencimento: dataIso.optional(),
    frequencia: z.enum(["MENSAL", "SEMANAL"]).default("MENSAL"),
    comissaoVencimento: dataIso.nullable().optional(),
    /** Plano de leilão em grupos, ex.: 2 à vista + 2/30 + 2/60 + 2/90 + 2/120 + 20 mensais. */
    grupos: z.array(z.object({
      quantidade: z.number().int().min(1).max(120),
      vencimento: dataIso,
      /** true: uma parcela por mês a partir do vencimento; false: todas na mesma data. */
      mensal: z.boolean().default(false),
    }).strict()).min(1).max(40).optional(),
  }).strict(),
  /** null = só nós (a nota inteira é nossa). */
  cotas: z.array(cotaSchema).max(20).nullable(),
  categoriaId: uuid.nullable().optional(),
  centroCustoId: uuid,
}).strict().superRefine((input, ctx) => {
  if (input.cotas) validarCotas(input.cotas, ctx);
  const { grupos, primeiroVencimento } = input.pagamento;
  if (!grupos && !primeiroVencimento) ctx.addIssue({ code: "custom", path: ["pagamento", "primeiroVencimento"], message: "Informe a 1ª parcela ou o plano em grupos" });
  if (grupos) {
    const total = grupos.reduce((s, g) => s + g.quantidade, 0);
    if (total !== input.lance.parcelas) ctx.addIssue({ code: "custom", path: ["pagamento", "grupos"], message: `Os grupos somam ${total} parcelas, mas o lance tem ${input.lance.parcelas}` });
  }
  if (!input.animal === !input.ativo) ctx.addIssue({ code: "custom", path: ["ativo"], message: "Informe o animal ou o ativo de genética arrematado, não os dois" });
  if (input.ativo?.tipo === "PRENHEZ" && input.ativo.receptora.onde === "SITIO" && input.ativo.receptora.dados.sexo !== "F") ctx.addIssue({ code: "custom", path: ["ativo", "receptora", "dados", "sexo"], message: "A receptora é uma fêmea" });
  if (input.animal?.destino === "FORA" && !input.cotas) ctx.addIssue({ code: "custom", path: ["animal", "destino"], message: "Animal que fica com outra pessoa só entra como condomínio" });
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

/** Quem é dono da cria (herança de participação). Ver heranca.calc.ts. */
export const decisaoDonoSchema = z.object({
  modo: z.enum(["HERDAR", "NOS", "AJUSTAR"]),
  cotas: z.array(cotaSchema).max(20).optional(),
  motivo: z.string().trim().max(500).nullable().optional(),
}).strict();

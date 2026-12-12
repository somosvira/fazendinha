import { z } from "zod";
import { hojeFazenda } from "../pecuaria/rebanho/regras.js";
import { embalagemConferidaSchema } from "./embalagem.js";

export const quantidadeBaixaSchema = z.string()
  .regex(/^\d{1,9}(\.\d{1,3})?$/, "Informe uma quantidade positiva com até três casas decimais")
  .refine(valor => Number(valor) > 0, "A quantidade deve ser maior que zero");
const justificativa = z.string({ required_error: "Informe a justificativa" })
  .trim().min(5, "Escreva uma justificativa com pelo menos cinco caracteres").max(500, "A justificativa aceita até 500 caracteres");
const partida = z.object({
  partidaId: z.string().uuid("Selecione um lote válido"),
  quantidade: quantidadeBaixaSchema,
  cienciaValidadeDesconhecida: z.boolean().optional(),
}).strict();

export const baixaManualSchema = z.object({
  chave: z.string().uuid("Reabra o formulário para confirmar").transform(chave => chave.toLowerCase()),
  produtoId: z.string().uuid("Selecione um produto válido"),
  origemId: z.number().int().min(1).max(2_147_483_647).optional(),
  modo: z.enum(["POR_SITIO", "UNICO"]),
  tipo: z.enum(["CONSUMO_INTERNO", "PERDA"]),
  data: z.string().date("Informe uma data válida").refine(dia => dia <= hojeFazenda(), "A data da baixa não pode estar no futuro"),
  quantidade: quantidadeBaixaSchema,
  unidadeInformada: z.enum(["BASE", "EMBALAGEM"]),
  embalagemConferida: embalagemConferidaSchema.optional(),
  justificativa,
  pessoaVinculada: z.string().trim().min(1, "Informe o nome da pessoa").max(160, "O nome aceita até 160 caracteres").optional(),
  centroCustoId: z.string().uuid("Selecione um centro de custo válido").optional(),
  motivoPerda: z.enum(["VENCIMENTO", "AVARIA", "EXTRAVIO", "OUTRO"]).optional(),
  partidas: z.array(partida).max(100, "Informe até 100 lotes para a baixa").optional(),
}).strict().superRefine((entrada, ctx) => {
  const erro = (campo: keyof typeof entrada, message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [campo], message });
  if (entrada.modo === "POR_SITIO" && entrada.origemId == null) erro("origemId", "Selecione o sítio de origem");
  if (entrada.modo === "UNICO" && entrada.origemId != null) erro("origemId", "A baixa do estoque único usa o saldo da fazenda");
  if (entrada.tipo === "CONSUMO_INTERNO" && !entrada.centroCustoId) erro("centroCustoId", "Selecione o centro de custo do consumo");
  if (entrada.tipo === "CONSUMO_INTERNO" && entrada.motivoPerda) erro("motivoPerda", "O motivo se aplica à baixa por perda");
  if (entrada.tipo === "PERDA" && !entrada.motivoPerda) erro("motivoPerda", "Selecione o motivo da perda");
  if (entrada.tipo === "PERDA" && entrada.centroCustoId) erro("centroCustoId", "O centro de custo se aplica à baixa por consumo interno");
  if (entrada.unidadeInformada === "EMBALAGEM" && !entrada.embalagemConferida) erro("embalagemConferida", "Confira a embalagem do produto");
  if (entrada.unidadeInformada === "BASE" && entrada.embalagemConferida) erro("embalagemConferida", "A embalagem só se aplica à quantidade informada por embalagem");
});

export const estornoBaixaManualSchema = z.object({ motivo: justificativa }).strict();
export type BaixaManualInput = z.infer<typeof baixaManualSchema>;

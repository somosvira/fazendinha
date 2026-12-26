import { confirmacaoImpactoSchema } from "./impactos.schemas.js";
import { z } from "zod";
import { horarioLactacaoSchema } from "./horario-lactacao.schema.js";

const uuid = z.string().uuid();
const data = z.string().date();
const motivo = z.string().trim().min(5).max(1000);
const texto = z.string().trim().max(1000).nullish();
const peso = z.number().positive().max(99999);
export const filiacaoCriaPartoSchema = z.object({
  maeId: z.string().nullish(), maeExternaId: z.string().nullish(),
  paiId: z.string().nullish(), paiExternoId: z.string().nullish(), receptoraId: z.string().nullish(),
});
export const ocorrenciaRetencaoSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("VINCULAR"), ocorrenciaId: uuid }).strict(),
  z.object({ acao: z.literal("CRIAR"), impacto:confirmacaoImpactoSchema.optional(), doencaId: uuid, inicio: data, observacao: texto }).strict(),
  z.object({ acao: z.literal("DESVINCULAR"), ocorrenciaId: uuid, motivo }).strict(),
]);
export const pesoPartoSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("CORRIGIR"), vinculoId: uuid, data, pesoKg: peso, observacao: texto }).strict(),
  z.object({ acao: z.literal("VINCULAR"), pesagemId: uuid }).strict(),
  z.object({ acao: z.literal("REGISTRAR"), data, pesoKg: peso, observacao: texto }).strict(),
  z.object({ acao: z.literal("DESVINCULAR"), vinculoId: uuid, motivo }).strict(),
]);
const dadosEscore = { data: data.optional(), valor: z.number().finite(), escalaMin: z.number().finite().optional(), escalaMax: z.number().finite().optional(), escalaDescricao: z.string().trim().max(300).nullish(), responsavel: z.string().trim().max(160).nullish() };
export const escorePartoSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("REGISTRAR"), ...dadosEscore }).strict(),
  z.object({ acao: z.literal("SUBSTITUIR"), exameId: uuid, motivo, ...dadosEscore, data }).strict(),
  z.object({ acao: z.literal("ANULAR"), exameId: uuid, motivo }).strict(),
]).superRefine((v, ctx) => { if (v.acao !== "ANULAR" && ((v.escalaMin === undefined) !== (v.escalaMax === undefined))) ctx.addIssue({ code: "custom", message: "Informe ambos os limites da escala" }); });
export const adicionarEscorePartoSchema = z.object({ propriedadeId: z.number().int().positive(), chave: uuid, data, valor: z.number().finite() }).strict();
const campos = {
  gestacaoId: uuid.nullish(), tipo: z.enum(["NORMAL", "DISTOCICO", "ABORTO", "NATIMORTO", "NASCIMENTO"]).optional(),
  desfecho: z.enum(["NASCIMENTO", "ABORTO"]).nullish(), induzido: z.boolean().nullish(), dificuldade: z.boolean().nullish(),
  assistenciaDescricao: texto, ocorridoEm: z.string().datetime({ offset: true }).nullish(), horarioEstimado: z.boolean().optional(),
  retencaoPlacenta: z.boolean().nullish(), grauRetencaoPlacenta: z.number().int().min(1).max(3).nullish(), responsavel: z.string().trim().max(160).nullish(), responsavelUsuarioId: z.number().int().positive().nullish(), observacao: texto,
  ocorrenciaRetencao: ocorrenciaRetencaoSchema.optional(), pesoMatriz: pesoPartoSchema.optional(), escoreMatriz: escorePartoSchema.optional(),
};
function validarHorario(v: { ocorridoEm?: string | null; horarioEstimado?: boolean }, ctx: z.RefinementCtx) {
  if (v.horarioEstimado && !v.ocorridoEm) ctx.addIssue({ code: "custom", path: ["horarioEstimado"], message: "Horário estimado exige informar o horário do parto" });
}
const lactacaoConferida = { id: uuid, versaoEsperada: z.number().int().positive() };
export const lactacaoAnteriorPartoSchema = z.discriminatedUnion("decisao", [
  z.object({ ...lactacaoConferida, decisao: z.literal("DATA_DESCONHECIDA") }).strict(),
  z.object({ ...lactacaoConferida, decisao: z.literal("SECAGEM_REAL"), data, horario: horarioLactacaoSchema.nullish(), motivo,
    propriedadeId: z.number().int().positive().optional() }).strict(),
  z.object({ ...lactacaoConferida, decisao: z.literal("SEM_PERIODO_SECO"), motivo }).strict(),
]);
const camposCriacao = z.object({
  chave: uuid, animalId: uuid, propriedadeId: z.number().int().positive(), data, ...campos,
  tentativaConfirmadaId: uuid.nullish(),
  previsaoPartoConferida: data.nullish(),
  partosConferidosNaData: z.array(z.object({
    id: z.string().min(1), versao: z.number().int().positive(), comLactacao: z.boolean(),
  }).strict()).min(1).optional(),
  semTentativa: z.literal(true).optional(),
  declaracaoId: uuid.optional(),
  declaracaoVersao: z.number().int().positive().optional(),
  iniciarLactacao: z.boolean().default(false),
  lactacaoAnterior: lactacaoAnteriorPartoSchema.nullish(),
  crias: z.array(z.object({ animalExistenteId: uuid.optional(), viva: z.boolean(), sexo: z.enum(["F", "M"]), aptidao: z.enum(["LEITE", "CORTE", "REPRODUCAO"]), brinco: z.string().trim().min(1).max(39).nullish(), nome: z.string().trim().max(120).nullish(), loteId: uuid.nullish(), pesoKg: peso.nullish() }).strict()).max(10).default([]),
}).strict();
export const partoAmpliadoSchema = camposCriacao.superRefine((v, ctx) => {
  validarHorario(v, ctx);
  if (v.grauRetencaoPlacenta != null && v.retencaoPlacenta !== true) ctx.addIssue({ code: "custom", path: ["grauRetencaoPlacenta"], message: "Grau exige retenção de placenta informada como Sim" });
  if((v.desfecho==="ABORTO"||v.tipo==="ABORTO")&&(v.observacao?.trim().length??0)<5)ctx.addIssue({code:"custom",path:["observacao"],message:"Explique a observação e o contexto do aborto (ao menos 5 caracteres); a causa clínica pode ser desconhecida"});
  if (!v.tipo && !v.desfecho) ctx.addIssue({ code: "custom", path: ["desfecho"], message: "Informe o desfecho do parto" });
  if (v.escoreMatriz && v.escoreMatriz.acao !== "REGISTRAR") ctx.addIssue({ code: "custom", path: ["escoreMatriz"], message: "Criação do parto admite registro de escore; revisões exigem parto existente" });
  if (v.ocorrenciaRetencao?.acao === "DESVINCULAR" || v.pesoMatriz?.acao === "DESVINCULAR" || v.pesoMatriz?.acao === "CORRIGIR") ctx.addIssue({ code: "custom", message: "Correção ou desvínculo exige parto existente" });
});
export const partoEntradaSchema = camposCriacao.omit({ partosConferidosNaData: true, animalId: true, propriedadeId: true, gestacaoId: true, tentativaConfirmadaId: true, declaracaoId: true, declaracaoVersao: true, lactacaoAnterior: true });
// Conversão para aborto e alteração da observação dependem do fato anterior, conferido pelo serviço.
export const correcaoPartoAmpliadaSchema = z.object({
  propriedadeId: z.number().int().positive(), chave: uuid.optional(), motivo, versaoEsperada: z.number().int().positive().optional(), ...campos,
  pesosCrias: z.array(z.object({ criaId: uuid, peso: pesoPartoSchema.optional(), pesoKg: peso.nullable().optional() }).strict()).max(10).optional(),
}).strict().superRefine((v, ctx) => { if (v.escoreMatriz?.acao === "REGISTRAR" && !v.escoreMatriz.data) ctx.addIssue({ code: "custom", path: ["escoreMatriz", "data"], message: "Informe a data real da avaliação" }); });
export type PartoAmpliadoInput = z.infer<typeof partoAmpliadoSchema>;
export type CorrecaoPartoAmpliadaInput = z.infer<typeof correcaoPartoAmpliadaSchema>;

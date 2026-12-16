import { z } from "zod";
import { dataFisicaSchema, quantidadeEstoqueNumeroSchema, quantidadeEstoqueTextoSchema } from "./validacoes.js";

export const motivoPerdaSchema = z.string({ required_error: "Informe o motivo da perda", invalid_type_error: "Informe o motivo da perda" })
  .trim().min(5, "Descreva o motivo da perda com ao menos 5 caracteres").max(200, "O motivo da perda aceita até 200 caracteres");

const campos = {
  chave: z.string().uuid("Reabra o formulário para confirmar"),
  produtoId: z.string().uuid("Selecione um Produto"),
  origemId: z.number().int().positive("Selecione o sítio de origem"),
  quantidade: quantidadeEstoqueTextoSchema,
  data: dataFisicaSchema,
  partidas: z.array(z.object({ partidaId: z.string().uuid("Selecione um lote do Produto"), quantidade: quantidadeEstoqueNumeroSchema, cienciaValidadeDesconhecida: z.boolean().optional() })).optional(),
};
export const perdaEstoqueSchema = z.object({ ...campos, motivo: motivoPerdaSchema }).strict();
export const transferenciaEstoqueSchema = z.object({ ...campos, destinoId: z.number().int().positive("Selecione o sítio de destino"), motivo: z.string().trim().min(5, "Descreva o motivo com ao menos 5 caracteres").max(200, "O motivo aceita até 200 caracteres") }).strict();

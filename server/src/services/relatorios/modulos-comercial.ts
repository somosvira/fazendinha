import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { reais, simNao } from "./modulos-comum.js";

const valor = z
  .string()
  .regex(/^\d+\.\d{2}$/)
  .transform(Number)
  .pipe(z.number().finite());
const parcela = z.object({
  ordem: z.number().int().positive(),
  bruto: valor,
  desconto: valor,
  elegivel: z.boolean(),
});
const operacao = z.object({
  versao: z.literal(1),
  descontoComercial: valor,
  logistica: z.object({ valor, descricao: z.string() }).nullable(),
});

export const camposComerciais = [
  reais(
    "bruto",
    "Valor bruto do item",
    "Valor documentado antes do desconto comercial. Fica em branco sem composição registrada.",
  ),
  reais("desconto", "Desconto do item", "Desconto atribuído a este item. Já está deduzido do valor líquido."),
  simNao("elegivel", "Elegível para desconto"),
  simNao("logistica", "Item de logística"),
];

export function composicaoOperacao(dados: Prisma.JsonValue) {
  const registro = operacao.safeParse(dados);
  if (!registro.success) return { desconto: null, logistica: null, descricaoLogistica: null };
  return {
    desconto: registro.data.descontoComercial,
    logistica: registro.data.logistica?.valor ?? null,
    descricaoLogistica: registro.data.logistica?.descricao ?? null,
  };
}

// A composição v1 grava as linhas em ordem e acrescenta a logística como
// último item da operação. O desconto é o valor registrado em cada linha.
export function composicaoItem(dados: Prisma.JsonValue, ordem: number | null) {
  const ausente = { bruto: null, desconto: null, elegivel: null, logistica: null };
  if (
    !dados ||
    typeof dados !== "object" ||
    Array.isArray(dados) ||
    dados.versao !== 1 ||
    !Array.isArray(dados.itens) ||
    !ordem
  )
    return ausente;
  if (ordem === dados.itens.length + 1 && composicaoOperacao(dados).logistica != null)
    return { ...ausente, logistica: true };
  const item = parcela.safeParse(dados.itens[ordem - 1]);
  if (!item.success || item.data.ordem !== ordem) return ausente;
  const { bruto, desconto, elegivel } = item.data;
  return { bruto, desconto, elegivel, logistica: false };
}

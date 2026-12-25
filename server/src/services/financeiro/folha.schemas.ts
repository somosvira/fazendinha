import { z } from "zod";
import { formaPagamentoSchema } from "./schemas.js";
import { valorEmCentavos } from "./regras.js";

const uuid = z.string().uuid("Informe um identificador válido");
const data = z.string().date("Informe uma data válida");
export const competenciaFolhaSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Informe a competência no formato ano e mês");
const centavos = z.union([z.number(), z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Informe um valor com até duas casas decimais")])
  .pipe(z.coerce.number().min(0).max(999999999999.99))
  .refine(valorEmCentavos, "Informe um valor com até duas casas decimais");
const valor = centavos.refine(v => v > 0, "Informe um valor maior que zero");
const limiteItens = 500;
export const paginaFolhaSchema = z.object({ pagina: z.coerce.number().int().min(1).max(1000000).default(1) });
export const consultaFolhaSchema = paginaFolhaSchema.extend({ competencia: competenciaFolhaSchema, itens: z.enum(["pagina", "nenhum"]).default("pagina") });
export const debitosConsultaFolhaSchema = z.object({ inicio: data, fim: data })
  .refine(v => v.inicio <= v.fim && (Date.parse(v.fim) - Date.parse(v.inicio)) / 86400000 <= 92, "Selecione um período de até 93 dias");
export const obrigacoesConsultaFolhaSchema = z.object({ vinculoId: uuid });
const linhas = z.object({ itemId: uuid, valor });
const valoresUnicos = (ids: readonly string[]) => new Set(ids).size === ids.length;

const preparoFolha = z.object({
  chave: uuid, itens: z.array(z.object({ vinculoId: uuid, devido: valor, vencimento: data, compromissoId: uuid.optional() })).min(1).max(limiteItens),
});
const semObrigacoesRepetidas = (v: z.infer<typeof preparoFolha>) => valoresUnicos(v.itens.map(i => i.vinculoId))
  && valoresUnicos(v.itens.flatMap(i => i.compromissoId ? [i.compromissoId] : []));
const mensagemObrigacoes = "Cada vínculo ou compromisso pode aparecer uma vez";

export const prepararFolhaSchema = preparoFolha.extend({ competencia: competenciaFolhaSchema }).refine(semObrigacoesRepetidas, mensagemObrigacoes);
export const complementarFolhaSchema = preparoFolha.refine(semObrigacoesRepetidas, mensagemObrigacoes);

export const retirarItemFolhaSchema = z.object({
  devidoEsperado: valor, vencimentoEsperado: data, motivo: z.string().trim().min(5).max(500),
});
export const corrigirItemFolhaSchema = retirarItemFolhaSchema.extend({ devido: valor, vencimento: data });

export const alterarVencimentosFolhaSchema = z.object({
  vencimento: data,
  motivo: retirarItemFolhaSchema.shape.motivo,
  itens: z.array(retirarItemFolhaSchema.omit({ motivo: true }).extend({ itemId: uuid })).min(1).max(limiteItens),
}).refine(v => valoresUnicos(v.itens.map(i => i.itemId)), "Selecione cada item da folha uma vez");

export const operacoesConsultaFolhaSchema = paginaFolhaSchema.extend({ compromissoId: uuid.optional() });

export const previaFolhaSchema = z.object({
  compromissoId: uuid.optional(),
  itens: z.array(linhas.extend({ valor: valor.optional() })).max(limiteItens).default([]),
}).refine(v => valoresUnicos(v.itens.map(i => i.itemId)), "Selecione cada item da folha uma vez");

export const pagarFolhaSchema = z.object({
  chave: uuid, folhaInteira: z.boolean().default(false), compromissoId: uuid.optional(),
  itens: z.array(linhas.extend({ saldoEsperado: valor })).min(1).max(limiteItens),
  debitos: z.array(z.object({
    data, contaId: uuid.optional(), bancoReferencia: z.string().trim().min(1).max(120).optional(),
    formaPagamento: formaPagamentoSchema.optional(), transacaoId: uuid.optional(),
    alocacoes: z.array(linhas).min(1).max(limiteItens),
  })).min(1).max(limiteItens),
}).refine(v => valoresUnicos(v.itens.map(i => i.itemId))
  && valoresUnicos(v.debitos.flatMap(d => d.transacaoId ? [d.transacaoId] : []))
  && v.debitos.every(d => valoresUnicos(d.alocacoes.map(a => a.itemId)))
  && v.debitos.reduce((n, d) => n + d.alocacoes.length, 0) <= limiteItens,
  "Selecione cada item e débito uma vez e informe até 500 alocações");

export type ComplementarFolha = z.infer<typeof complementarFolhaSchema>;
export type PrepararFolha = z.infer<typeof prepararFolhaSchema>;
export type CorrigirItemFolha = z.infer<typeof corrigirItemFolhaSchema>;
export type RetirarItemFolha = z.infer<typeof retirarItemFolhaSchema>;
export type AlterarVencimentosFolha = z.infer<typeof alterarVencimentosFolhaSchema>;
export type PreviaFolha = z.infer<typeof previaFolhaSchema>;
export type PagarFolha = z.infer<typeof pagarFolhaSchema>;

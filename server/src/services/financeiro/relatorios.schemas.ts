import { z } from "zod";
import { SEM_VINCULO } from "../../lib/ids.js";

const REGIMES_RELATORIO = ["realizado", "previsto", "ambos"] as const;

const LIMITE_MESES = 24;

function mesesEntreDatas(inicio: string, fim: string): number {
  const [ai, mi] = inicio.split("-").map(Number);
  const [af, mf] = fim.split("-").map(Number);
  return (af - ai) * 12 + (mf - mi) + 1;
}

// Transferência financeira só redistribui saldo entre contas próprias; não é
// uma dimensão de composição do relatório.
export const TIPOS_RELATORIO = [
  "COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "SERVICO", "VENDA", "APORTE", "RETIRADA",
  "AJUSTE_ESTOQUE", "TRANSFERENCIA_ESTOQUE", "INVENTARIO_INICIAL", "BONIFICACAO", "DEVOLUCAO", "PRODUCAO", "FOLHA_SALARIAL",
] as const;
// Operações nascem CONFIRMADA (o rascunho vive em RascunhoOperacao) e só podem
// passar a CANCELADA; RASCUNHO não existe como situação de uma operação.
export const STATUS_RELATORIO = ["CONFIRMADA", "CANCELADA"] as const;

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida")
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, "Data inválida");
const unicos = <T extends z.ZodTypeAny>(item: T) => z.array(item).max(200).default([]).transform((lista) => [...new Set(lista)] as z.infer<T>[]);
const ids = unicos(z.string().uuid().or(z.literal(SEM_VINCULO)));

const campos = {
  nome: z.string().trim().max(120),
  dataInicio: z.string().max(10),
  dataFim: z.string().max(10),
  regime: z.enum(REGIMES_RELATORIO).default("ambos"),
  tipos: unicos(z.enum(TIPOS_RELATORIO)),
  status: unicos(z.enum(STATUS_RELATORIO)),
  centroCustoIds: ids,
  parceiroIds: ids,
  categoriaIds: ids,
  grupoIds: ids,
};

/** O rascunho guarda o que o usuário estiver digitando, mesmo incompleto. */
export const rascunhoRelatorioFinanceiroSchema = z.object(campos).partial();

export const configuracaoRelatorioFinanceiroSchema = z.object({
  ...campos,
  nome: z.string().trim().min(1, "Informe um nome").max(120),
  dataInicio: dia,
  dataFim: dia,
}).superRefine((valor, ctx) => {
  if (valor.dataInicio > valor.dataFim) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dataFim"], message: "A data final não pode ser anterior à inicial" });
  else if (mesesEntreDatas(valor.dataInicio, valor.dataFim) > LIMITE_MESES) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dataFim"], message: `O período máximo é de ${LIMITE_MESES} meses` });
});

export type ConfiguracaoRelatorioFinanceiro = z.infer<typeof configuracaoRelatorioFinanceiroSchema>;
export type RascunhoConfiguracaoRelatorio = z.infer<typeof rascunhoRelatorioFinanceiroSchema>;

import { Prisma, type StatusCompromisso } from "@prisma/client";
import type { PagarFolha } from "./folha.schemas.js";
import { dinheiro, FinanceiroError } from "./regras.js";

export const tiposOperacaoFolha = ["FOLHA_SALARIAL", "PAGAMENTO_FOLHA_SALARIAL"] as const;

export type EscopoFolha = { propriedadeId: number; usuarioId: number };
export const porPaginaFolha = 15;
export const timeoutEscritaFolha = 30_000;
export const dataFolha = (data: string) => new Date(`${data}T00:00:00Z`);
export const diaFolha = (data: Date) => data.toISOString().slice(0, 10);
const dataLocal = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export function conferirDatasPagamentoFolha(datas: readonly string[], agora = new Date()) {
  const hoje = dataLocal.format(agora);
  if (datas.some(data => data > hoje)) {
    throw new FinanceiroError("VALIDACAO", "A data do pagamento da folha não pode ser futura");
  }
}

export function mesFolha(competencia: string) {
  const inicio = dataFolha(`${competencia}-01`);
  const fim = new Date(inicio);
  fim.setUTCMonth(fim.getUTCMonth() + 1);
  return { inicio, fim };
}

export function statusObrigacao(devido: Prisma.Decimal, pago: Prisma.Decimal) {
  return pago.isZero() ? "PENDENTE" : pago.lt(devido) ? "PARCIAL" : "LIQUIDADO";
}

type BaixaHistoricoFolha = {
  id: string;
  numero: number;
  data: Date;
  valor: Prisma.Decimal;
  ativa: boolean;
};

export function agruparOperacoesHistoricoFolha(baixas: Iterable<BaixaHistoricoFolha>) {
  const porOperacao = new Map<string, {
    id: string; numero: number; dataAtiva: string; dataEstorno: string;
    valorAtivo: Prisma.Decimal; valorEstornado: Prisma.Decimal;
  }>();
  for (const baixa of baixas) {
    const operacao = porOperacao.get(baixa.id) ?? {
      id: baixa.id, numero: baixa.numero, dataAtiva: "", dataEstorno: "",
      valorAtivo: dinheiro(0), valorEstornado: dinheiro(0),
    };
    const data = diaFolha(baixa.data);
    if (baixa.ativa) {
      operacao.valorAtivo = operacao.valorAtivo.plus(baixa.valor);
      if (operacao.dataAtiva < data) operacao.dataAtiva = data;
    } else {
      operacao.valorEstornado = operacao.valorEstornado.plus(baixa.valor);
      if (operacao.dataEstorno < data) operacao.dataEstorno = data;
    }
    porOperacao.set(baixa.id, operacao);
  }
  return [...porOperacao.values()].sort((a, b) => b.numero - a.numero).map(op => ({
    id: op.id, numero: op.numero, data: op.dataAtiva || op.dataEstorno,
    valor: (op.dataAtiva ? op.valorAtivo : op.valorEstornado).toFixed(2), valorEstornado: op.valorEstornado.toFixed(2),
    status: op.dataAtiva ? "CONFIRMADA" as const : "CANCELADA" as const,
  }));
}

export async function atualizarSituacaoCompromissos(tx: Prisma.TransactionClient, atualizacoes: { id: string; status: StatusCompromisso }[]) {
  for (const status of ["PENDENTE", "PARCIAL", "LIQUIDADO"] as const) {
    const ids = atualizacoes.filter(item => item.status === status).map(item => item.id);
    if (ids.length) await tx.compromissoFinanceiro.updateMany({ where: { id: { in: ids } }, data: { status } });
  }
}

export function somarValores(valores: Iterable<Prisma.Decimal>) {
  let total = new Prisma.Decimal(0);
  for (const valor of valores) total = total.plus(valor);
  return total;
}

export function valorDentroDaFaixa(total: Prisma.Decimal) {
  if (total.gt("999999999999.99")) throw new FinanceiroError("VALIDACAO", "O total ultrapassa a faixa financeira permitida");
  return total;
}

export class SaldoFolhaAlteradoError extends FinanceiroError {
  constructor(readonly saldos: { itemId: string; emAberto: string }[]) {
    super("CONFLITO", "Os saldos da folha mudaram. Confira os valores antes de confirmar");
  }
}

export function conferirAlocacoes(input: PagarFolha) {
  const porItem = new Map(input.itens.map(item => [item.itemId, dinheiro(0)]));
  const debitos = input.debitos.map(debito => {
    const valores = debito.alocacoes.map(alocacao => {
      const acumulado = porItem.get(alocacao.itemId);
      if (!acumulado) throw new FinanceiroError("VALIDACAO", "O débito contém um item fora da seleção");
      const valor = dinheiro(alocacao.valor);
      porItem.set(alocacao.itemId, acumulado.plus(valor));
      return valor;
    });
    return { ...debito, total: valorDentroDaFaixa(somarValores(valores)) };
  });
  if (input.itens.some(item => !porItem.get(item.itemId)?.eq(item.valor))) {
    throw new FinanceiroError("VALIDACAO", "As alocações dos débitos devem fechar cada valor confirmado");
  }
  return { debitos, total: valorDentroDaFaixa(somarValores(debitos.map(d => d.total))) };
}

/** Trava comum entre efeitos da folha e os fluxos legados que podem tocar os mesmos fatos. */
export async function travarFinanceiroFolha(tx: Prisma.TransactionClient, propriedadeId: number) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('financeiro-folha'), ${propriedadeId}::integer)`;
}

export const operacaoSemFolha = {
  tipo: { notIn: [...tiposOperacaoFolha] },
  compromissos: { none: { itemFolha: { isNot: null } } },
  transacoes: { none: { debitosFolha: { some: {} } } },
} satisfies Prisma.OperacaoWhereInput;

export const transacaoSemFolha = {
  debitosFolha: { none: {} },
  operacao: { is: operacaoSemFolha },
} satisfies Prisma.TransacaoFinanceiraWhereInput;

export const transacaoSemDadosSalariais = {
  AND: [
    { debitosFolha: { none: {} } },
    { OR: [{ operacaoId: null }, transacaoSemFolha] },
    { OR: [{ reversaoDeId: null }, { reversaoDe: { debitosFolha: { none: {} }, OR: [{ operacaoId: null }, transacaoSemFolha] } }] },
  ],
} satisfies Prisma.TransacaoFinanceiraWhereInput;

export function sqlOperacaoSemFolha(operacao: Prisma.Sql) {
  return Prisma.sql`(
    ${operacao}.tipo::text NOT IN ('FOLHA_SALARIAL', 'PAGAMENTO_FOLHA_SALARIAL')
    AND NOT EXISTS (
      SELECT 1 FROM public."ItemFolhaSalarial" i
      JOIN public."CompromissoFinanceiro" c ON c.id = i."compromissoId"
      WHERE c."operacaoId" = ${operacao}.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public."DebitoFolhaSalarial" d
      JOIN public."TransacaoFinanceira" t_folha ON t_folha.id = d."transacaoId"
      WHERE t_folha."operacaoId" = ${operacao}.id
    )
  )`;
}

export function sqlTransacaoSemFolha(transacao: Prisma.Sql) {
  return Prisma.sql`(
    NOT EXISTS (
      SELECT 1 FROM public."DebitoFolhaSalarial" d
      WHERE d."transacaoId" = ${transacao}.id OR d."transacaoId" = ${transacao}."reversaoDeId"
    )
    AND NOT EXISTS (
      SELECT 1 FROM public."Operacao" o_folha
      WHERE o_folha.id = ${transacao}."operacaoId" AND NOT ${sqlOperacaoSemFolha(Prisma.sql`o_folha`)}
    )
  )`;
}

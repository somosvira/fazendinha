import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { movimentoRealizado } from "./dashboard.calc.js";
import { incluirClassificacao } from "./classificacao.js";

const documentos = { select: { tipo: true, numero: true } } as const;
const parceiro = { select: { nome: true } } as const;

const origemDoLancamento = {
  propriedade: { select: { modoFinanceiro: true } },
  movimentos: { select: { id: true, seq: true, contaId: true, direcao: true, valor: true }, orderBy: { seq: "asc" } },
  reversaoDe: { select: { tipo: true } },
} as const;

const incluirOrigem = {
  ...origemDoLancamento,
  operacao: { include: { ...incluirClassificacao, documentos, parceiro } },
  parceiro, documentos,
} as const satisfies Prisma.TransacaoFinanceiraInclude;

type TransacaoCompleta = Prisma.TransacaoFinanceiraGetPayload<{ include: typeof incluirOrigem }>;
type TransacaoParaRealizado = Pick<TransacaoCompleta,
  "id" | "seq" | "tipo" | "valorTotal" | "semMovimentoConta" | "propriedade" | "reversaoDe" | "movimentos"
>;
type Movimento = TransacaoParaRealizado["movimentos"][number];

export function projetarLancamentos<T extends TransacaoParaRealizado>(transacao: T) {
  const linha = (id: string, seq: number, direcao: Movimento["direcao"], valor: Prisma.Decimal, movimento?: Movimento) => {
    const contaVisivel = transacao.propriedade.modoFinanceiro === "CONTAS";
    return { id, seq, direcao, valor, transacao, transacaoId: transacao.id,
      contaId: contaVisivel && movimento ? movimento.contaId : null,
      movimentoId: contaVisivel && movimento ? movimento.id : null };
  };

  if (!transacao.semMovimentoConta) {
    return transacao.movimentos.map(m => linha(m.id, m.seq, m.direcao, m.valor, m));
  }
  const tipo = transacao.reversaoDe?.tipo ?? transacao.tipo;
  if (tipo !== "PAGAMENTO" && tipo !== "RECEBIMENTO") return [];
  const entrada = transacao.tipo === "REVERSAO" ? tipo === "PAGAMENTO" : tipo === "RECEBIMENTO";
  return [linha(transacao.id, transacao.seq, entrada ? "ENTRADA" : "SAIDA", transacao.valorTotal)];
}

export async function consultarLancamentosRealizados(
  tx: Pick<Prisma.TransactionClient, "transacaoFinanceira">, propriedadeId: number | null, inicio: Date, fim: Date,
) {
  const transacoes = await tx.transacaoFinanceira.findMany({
    where: { ...(propriedadeId !== null ? { propriedadeId } : {}), data: { gte: inicio, lte: fim } },
    include: incluirOrigem,
    orderBy: [{ data: "desc" }, { seq: "asc" }],
  });
  return transacoes.flatMap(projetarLancamentos);
}

export async function listarRealizadosDoPeriodo(propriedadeId: number | null, inicio: Date, fim: Date) {
  const transacoes = await prisma.transacaoFinanceira.findMany({
    where: { ...(propriedadeId != null ? { propriedadeId } : {}), data: { gte: inicio, lte: fim } },
    include: {
      ...origemDoLancamento, parceiro, operacao: { select: { id: true, numero: true, descricao: true, parceiro } },
      movimentos: {
        ...origemDoLancamento.movimentos,
        select: {
          ...origemDoLancamento.movimentos.select,
          conta: { select: { nome: true, propriedade: { select: { modoFinanceiro: true } } } },
        },
      },
    },
    orderBy: [{ data: "desc" }, { seq: "desc" }],
  });
  const linhas = transacoes.flatMap(projetarLancamentos);
  return linhas.flatMap(({ transacao, ...linha }) => {
    const realizado = movimentoRealizado({ transacao, ...linha });
    if (!realizado) return [];
    const { id, seq, data, tipo, status, descricao, bancoReferencia, parceiro, operacao, reversaoDe } = transacao;
    const conta = linha.movimentoId === null ? undefined : transacao.movimentos.find(movimento => movimento.id === linha.movimentoId)?.conta;
    const contaVisivel = conta?.propriedade.modoFinanceiro === "CONTAS";
    return [{
      ...linha, id: contaVisivel ? linha.id : id, seq: contaVisivel ? linha.seq : seq,
      contaId: contaVisivel ? linha.contaId : null,
      movimentoId: contaVisivel ? linha.movimentoId : null,
      conta: contaVisivel ? { nome: conta.nome } : null,
      campo: realizado.campo, valorRealizado: realizado.valor,
      transacao: { id, seq, data, tipo, status, descricao: descricao ?? operacao?.descricao ?? null, bancoReferencia,
        parceiro: parceiro ?? operacao?.parceiro ?? null, reversaoDe, semMovimentoConta: transacao.semMovimentoConta,
        operacao: operacao ? { id: operacao.id, numero: operacao.numero } : null },
    }];
  });
}

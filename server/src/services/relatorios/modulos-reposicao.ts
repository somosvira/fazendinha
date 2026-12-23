import { prisma } from "../../db.js";
import { filtroMovimentoEstoque } from "../estoque/escopo.js";
import type { listarSaldos } from "../estoque/estoque.js";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";

export const origensConsumo = [
  "CONSUMO_DIRETO",
  "APLICACAO",
  "SANIDADE",
  "REPRODUCAO",
  "NUTRICAO",
  "RETIRADA_CAIXA",
] as const;
const diasConsumo = 30;

type Saldo = Pick<
  Awaited<ReturnType<typeof listarSaldos>>[number],
  | "saldoDisponivel"
  | "saldoParaContagem"
  | "saldoVencido"
  | "saldoValidadeDesconhecida"
  | "controlePorCaixa"
  | "permiteFracionamento"
  | "rotuloRetirada"
  | "fatorCaixa"
  | "temMovimentacao"
  | "minimoEstoque"
  | "avisoReposicao"
>;

// A mesma janela de detalheProduto, em lote para todos os produtos do relatório.
// No estoque único, tanto o saldo quanto o consumo pertencem à fazenda.
export async function consumoRecente(propriedadeId: number, produtoIds: string[]) {
  if (!produtoIds.length) return new Map<string, number>();
  const hoje = hojeFazendaDate();
  const inicio = new Date(hoje);
  inicio.setUTCDate(inicio.getUTCDate() - diasConsumo + 1);
  const registros = await prisma.movimentoEstoque.groupBy({
    by: ["produtoId"],
    where: {
      produtoId: { in: produtoIds },
      tipo: "SAIDA",
      status: "CONFIRMADO",
      reversaoDeId: null,
      data: { gte: inicio, lte: hoje },
      origem: { in: [...origensConsumo] },
      AND: [
        await filtroMovimentoEstoque(prisma, propriedadeId),
        { OR: [{ operacaoId: null }, { operacao: { tipo: { not: "VENDA" } } }] },
      ],
    },
    _sum: { quantidade: true },
  });
  return new Map(registros.map((r) => [r.produtoId, r._sum.quantidade?.toNumber() ?? 0]));
}

// Mesma prioridade de avaliarReposicaoEstoque na ficha. Saldo negativo,
// vencido ou sem uma caixa completa pode ter disponibilidade igual a zero.
function avaliar(p: Saldo) {
  const { saldoDisponivel: saldo, saldoParaContagem: fisico, minimoEstoque, avisoReposicao } = p;
  const fator = Number(p.fatorCaixa);
  if (fisico < 0) return "Saldo negativo";
  if (
    p.controlePorCaixa &&
    !p.permiteFracionamento &&
    fator > 0 &&
    saldo < fator &&
    fisico > p.saldoVencido + p.saldoValidadeDesconhecida
  ) {
    return (p.rotuloRetirada ?? "caixa").toLowerCase() === "caixa" ? "Sem caixa inteira" : "Sem embalagem inteira";
  }
  if (!saldo) return p.temMovimentacao ? "Sem saldo" : null;
  if (minimoEstoque != null && saldo < minimoEstoque) return "Abaixo do mínimo";
  if (saldo === minimoEstoque) return "No mínimo";
  if (avisoReposicao != null && saldo <= avisoReposicao)
    return minimoEstoque == null ? "Na faixa de aviso" : "Próximo do mínimo";
  return null;
}

export function reposicao(p: Saldo, consumo30Dias: number) {
  const situacao = avaliar(p);
  const aviso = situacao === "Próximo do mínimo" || situacao === "Na faixa de aviso";
  const coberturaDias =
    consumo30Dias > 0 && p.saldoDisponivel > 0
      ? Math.round(p.saldoDisponivel / (consumo30Dias / diasConsumo))
      : null;
  return {
    consumo30Dias,
    coberturaDias,
    repor: !!situacao && !aviso,
    reposicao: situacao ?? (p.temMovimentacao ? "Sem alerta" : "Sem movimentação"),
  };
}

import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { dataFolha, diaFolha, operacaoSemFolha, tiposOperacaoFolha } from "../financeiro/folha.regras.js";
import { valoresCompromisso } from "../financeiro/regras.js";
import { listarPendenciasRecorrenciaFolha } from "../financeiro/folha-recorrencia-pendencias.js";
import { moeda } from "../notificacoes/mensagens.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

const competencia = { select: { competencia: true } } as const;
const campos = {
  id: true, seq: true, numeroParcela: true, totalParcelas: true, dataVencimento: true, status: true, valorOriginal: true,
  parceiro: { select: { nome: true } },
  operacao: { select: { numero: true, propriedadeId: true, tipo: true, descricao: true, folhaSalarial: competencia } },
  folhaAgrupada: competencia,
  itensFolha: { take: 1, where: { retiradoEm: null }, select: { folha: competencia } },
  liquidacoes: { select: { valor: true, revogadoEm: true, transacao: { select: { status: true } } } },
} satisfies Prisma.CompromissoFinanceiroSelect;

type Parcela = Prisma.CompromissoFinanceiroGetPayload<{ select: typeof campos }>;

const mes = (d: Date) => diaFolha(d).slice(0, 7).split("-").reverse().join("/");

export function avisoParcela(p: Parcela, ctx: ContextoAvisos, prazos: Map<number, number>): Aviso | null {
  const { operacao: op } = p;
  const folha = p.folhaAgrupada ?? p.itensFolha[0]?.folha ?? op.folhaSalarial;
  const salarial = !!folha || tiposOperacaoFolha.some(tipo => tipo === op.tipo);
  if (!ctx.verValores || (salarial && !ctx.verSalarios) || !["PENDENTE", "PARCIAL"].includes(p.status)) return null;
  const { saldoExigivel, valorLiquidado } = valoresCompromisso(p);
  if (saldoExigivel.lte(0)) return null;

  const data = diaFolha(p.dataVencimento);
  const parcial = valorLiquidado.gt(0);
  const prazo = data < ctx.hoje ? "Vencida" : data === ctx.hoje ? "Vence hoje" : "A vencer";
  const parcela = p.totalParcelas && p.numeroParcela ? p.numeroParcela + " de " + p.totalParcelas : "#" + p.seq;
  const titulo = salarial ? "Folha salarial" + (folha ? " · " + mes(folha.competencia) : "")
    : p.parceiro?.nome || op.descricao || "Compromisso #" + p.seq;
  const detalhes: Aviso["detalhes"] = [];
  if (!salarial && op.descricao && op.descricao !== titulo) detalhes.push(["Descrição", op.descricao]);
  if (folha) detalhes.push(["Competência", mes(folha.competencia)]);
  detalhes.push(["Parcela", parcela], ["Valor original", moeda(p.valorOriginal)],
    ["Baixas confirmadas", moeda(valorLiquidado)], ["Saldo em aberto", moeda(saldoExigivel)]);
  return {
    chave: "parcela-" + p.id, eixo: "financeiro", subeixo: salarial ? "Folha salarial" : "Compromissos",
    propriedadeId: op.propriedadeId, titulo, resumo: moeda(saldoExigivel) + (parcial ? " em aberto" : ""),
    situacao: parcial ? prazo + " · parcial" : prazo, data,
    antecedencia: salarial ? prazos.get(op.propriedadeId) ?? 5 : 7,
    origem: "Financeiro → " + (salarial ? "Folha salarial" : "Compromissos") + " → OP-" + String(op.numero).padStart(4, "0"),
    detalhes,
  };
}

// Só uma pendência explícita ainda sem remuneração vinculada. Nunca somar à dívida.
async function pendenciasDeFolha(ctx: ContextoAvisos): Promise<Aviso[]> {
  const pendencias = await listarPendenciasRecorrenciaFolha(ctx.propriedadeId, ctx.hoje, null);
  return pendencias.map(({ competencia: ref, propriedadeId, quantidade }) => ({
    chave: "recorrencia-" + propriedadeId + "-" + diaFolha(ref),
    propriedadeId, eixo: "financeiro", subeixo: "Folha salarial",
    titulo: "Folha salarial · " + mes(ref), resumo: "Pendência na geração da folha", data: null,
    situacao: "A conferir", origem: "Financeiro → Recorrência da folha",
    detalhes: [["Competência", mes(ref)], ["Vínculos pendentes", String(quantidade)]],
  }));
}

export async function avisosFinanceiro(ctx: ContextoAvisos): Promise<Aviso[]> {
  if (!ctx.verValores) return [];
  const propriedadeId = ctx.propriedadeId ?? undefined;
  const [parcelas, configs, pendencias] = await Promise.all([
    prisma.compromissoFinanceiro.findMany({
      where: {
        tipo: "PAGAR", status: { in: ["PENDENTE", "PARCIAL"] }, dataVencimento: { lte: dataFolha(ctx.ate) },
        operacao: { propriedadeId, status: "CONFIRMADA", ...(!ctx.verSalarios ? operacaoSemFolha : {}) },
        ...(!ctx.verSalarios ? { folhaAgrupadaId: null, itensFolha: { none: {} }, liquidacoes: { none: { itemFolhaId: { not: null } } } } : {}),
      }, select: campos,
    }),
    ctx.verSalarios ? prisma.configuracaoRecorrenciaFolha.findMany({ where: { propriedadeId }, select: { propriedadeId: true, antecedenciaDias: true } }) : [],
    ctx.verSalarios ? pendenciasDeFolha(ctx) : [],
  ]);
  const prazos = new Map(configs.map(c => [c.propriedadeId, c.antecedenciaDias]));
  return [...parcelas.map(p => avisoParcela(p, ctx, prazos)).filter(p => p !== null), ...pendencias];
}

import { classificarLancamentoRealizado } from "./classificacao.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { operacaoSemFolha, transacaoSemDadosSalariais } from "./folha.regras.js";
import { TIPOS_DESPESA } from "./relatorios.calc.js";
import { dinheiro } from "./regras.js";
import { listarCompromissos } from "./operacoes.js";
import { movimentoRealizado } from "./dashboard.calc.js";
import { consultarLancamentosRealizados } from "./lancamentos-realizados.js";
import { temPropriedadeComContas } from "./configuracao-gastos.js";
import { resumoSaldos } from "./contas.js";
import { SEM_VINCULO } from "../../lib/ids.js";

export function serieFluxo(movimentos: { direcao: string; valor: Prisma.Decimal; transacao: { data: Date; tipo?: string; status?: string; reversaoDe?: { tipo: string } | null } }[], inicio: Date, fim: Date) {
  const inicioMes = inicio.toISOString().slice(0, 7);
  const fimMes = fim.toISOString().slice(0, 7);
  const mensal = inicioMes !== fimMes;
  const pontos = new Map<string, { data: string; entradas: Prisma.Decimal; saidas: Prisma.Decimal }>();
  if (mensal) {
    let cursor = new Date(`${inicioMes}-01T00:00:00Z`);
    while (cursor.toISOString().slice(0, 7) <= fimMes) {
      const mes = cursor.toISOString().slice(0, 7);
      pontos.set(mes, { data: `${mes}-01`, entradas: new Prisma.Decimal(0), saidas: new Prisma.Decimal(0) });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  } else {
    let cursor = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), inicio.getUTCDate()));
    const ultimo = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth(), fim.getUTCDate()));
    while (cursor <= ultimo) {
      const dia = cursor.toISOString().slice(0, 10);
      pontos.set(dia, { data: dia, entradas: new Prisma.Decimal(0), saidas: new Prisma.Decimal(0) });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  for (const movimento of movimentos) {
    const chave = movimento.transacao.data.toISOString().slice(0, mensal ? 7 : 10);
    const ponto = pontos.get(chave);
    if (!ponto) continue;
    const realizado = movimentoRealizado({ ...movimento, transacao: { ...movimento.transacao, tipo: movimento.transacao.tipo ?? "", status: movimento.transacao.status ?? "CONFIRMADA" } });
    if (realizado) ponto[realizado.campo] = dinheiro(ponto[realizado.campo].plus(realizado.valor));
  }
  return [...pontos.values()];
}

async function consultarResumo(propriedadeId: number | null, inicio: Date, fim: Date, verSalarios: boolean, whereOperacao: Prisma.OperacaoWhereInput, incluirBase: boolean) {
  const [saldos, movimentos, compromissos, volumePorTipo] = await Promise.all([
    temPropriedadeComContas(propriedadeId).then(async disponivel => disponivel ? await resumoSaldos(propriedadeId, verSalarios, incluirBase) : { contas: [], saldoGeral: null }),
    consultarLancamentosRealizados(prisma, propriedadeId, inicio, fim, false, verSalarios),
    listarCompromissos(propriedadeId, { inicio, fim }, verSalarios, !incluirBase),
    prisma.operacao.groupBy({ by: ["tipo"], where: { AND: [whereOperacao, { tipo: { not: "PAGAMENTO_FOLHA_SALARIAL" } }], status: "CONFIRMADA" }, _sum: { valorTotal: true }, _count: true }),
  ]);
  let entradas = dinheiro(0); let saidas = dinheiro(0);
  type Categoria = { categoriaId: string | null; categoria: string; valor: Prisma.Decimal };
  const porCategoria = new Map<string, Categoria>();
  const receitaPorCategoria = new Map<string, Categoria>();
  const acumular = (mapa: Map<string, Categoria>, movimento: typeof movimentos[number], valor: Prisma.Decimal) => {
    for (const parte of classificarLancamentoRealizado(movimento)) {
      // ratearTransacao já preserva a categoria original nos estornos.
      const chave = `${parte.categoriaId ?? SEM_VINCULO}:${parte.categoriaNome}`;
      const atual = mapa.get(chave) ?? { categoriaId: parte.categoriaId, categoria: parte.categoriaNome, valor: dinheiro(0) };
      atual.valor = dinheiro(atual.valor.plus(parte.valor.abs().mul(valor.isNegative() ? -1 : 1)));
      mapa.set(chave, atual);
    }
  };
  for (const movimento of movimentos) {
    const realizado = movimentoRealizado(movimento);
    if (!realizado) continue;
    if (realizado.campo === "entradas") {
      entradas = dinheiro(entradas.plus(realizado.valor));
      acumular(receitaPorCategoria, movimento, realizado.valor);
    } else {
      saidas = dinheiro(saidas.plus(realizado.valor));
      acumular(porCategoria, movimento, realizado.valor);
    }
  }
  const pendentes = compromissos.filter(c => ["PENDENTE", "PARCIAL"].includes(c.status));
  const pendente = (tipo: "PAGAR" | "RECEBER") => dinheiro(pendentes.filter(c => c.tipo === tipo).reduce((total, c) => total.plus(c.saldoPendente), dinheiro(0)));
  const porTipo = volumePorTipo.filter(t => t._sum.valorTotal?.gt(0)).map(t => ({ tipo: t.tipo, valor: dinheiro(t._sum.valorTotal!) })).sort((a, b) => b.valor.comparedTo(a.valor));
  const resumo = {
    periodo: { inicio, fim }, saldoGeral: saldos.saldoGeral, contas: saldos.contas,
    gastosContratados: porTipo.filter(t => TIPOS_DESPESA.includes(t.tipo)).reduce((soma, t) => soma.plus(t.valor), dinheiro(0)),
    realizado: { entradas, saidas, resultado: dinheiro(entradas.minus(saidas)) },
    fluxo: serieFluxo(movimentos, inicio, fim),
    compromissos: { aPagar: pendente("PAGAR"), aReceber: pendente("RECEBER") },
    proximosCompromissos: pendentes,
    despesasPorCategoria: [...porCategoria.values()].filter(c => !c.valor.isZero()).sort((a, b) => b.valor.comparedTo(a.valor)),
    receitasPorCategoria: [...receitaPorCategoria.values()].filter(c => !c.valor.isZero()).sort((a, b) => b.valor.comparedTo(a.valor)),
  };
  return { resumo, movimentos, compromissos, porTipo };
}

function filtroOperacao(propriedadeId: number | null, inicio: Date, fim: Date, verSalarios: boolean) {
  return { ...(propriedadeId ? { propriedadeId } : {}), data: { gte: inicio, lte: fim }, ...(!verSalarios ? operacaoSemFolha : {}) };
}

/** A visão geral dispensa os diagnósticos, a última operação das contas e os compromissos encerrados. */
export async function obterResumoDashboard(propriedadeId: number | null, inicio: Date, fim: Date, verSalarios = true) {
  const whereOperacao = filtroOperacao(propriedadeId, inicio, fim, verSalarios);
  return (await consultarResumo(propriedadeId, inicio, fim, verSalarios, whereOperacao, false)).resumo;
}

export async function obterDashboard(propriedadeId: number | null, inicio: Date, fim: Date, verSalarios = true) {
  const whereOperacao = filtroOperacao(propriedadeId, inicio, fim, verSalarios);
  const whereTransacao = { ...(propriedadeId ? { propriedadeId } : {}), data: { gte: inicio, lte: fim }, ...(!verSalarios ? transacaoSemDadosSalariais : {}) };
  const [{ resumo, movimentos, compromissos, porTipo }, estadosOperacoes, comEstoque, semParceiro, semEfeitos, transacoes] = await Promise.all([
    consultarResumo(propriedadeId, inicio, fim, verSalarios, whereOperacao, true),
    prisma.operacao.groupBy({ by: ["status"], where: whereOperacao, _count: true }),
    prisma.operacao.count({ where: { ...whereOperacao, movimentosEstoque: { some: {} } } }),
    prisma.operacao.count({ where: { ...whereOperacao, parceiroId: null } }),
    prisma.operacao.count({ where: { ...whereOperacao, compromissos: { none: {} }, transacoes: { none: {} }, movimentosEstoque: { none: {} }, pagamentoFolha: { is: null } } }),
    prisma.transacaoFinanceira.findMany({ where: whereTransacao, select: { id: true, seq: true, tipo: true, status: true, semMovimentoConta: true, operacaoId: true, reversaoDe: { select: { tipo: true } }, _count: { select: { movimentos: true, liquidacoes: true } } } }),
  ]);
  const estados = (registros: { status: string }[]) => registros.reduce<Record<string, number>>((acc, registro) => { acc[registro.status] = (acc[registro.status] ?? 0) + 1; return acc; }, {});
  const transferenciaIncompleta = (t: typeof transacoes[number]) => (t.tipo === "TRANSFERENCIA" || t.reversaoDe?.tipo === "TRANSFERENCIA") && t._count.movimentos !== 2;
  const semMovimentoEsperado = (t: typeof transacoes[number]) => !t.semMovimentoConta && t._count.movimentos === 0;
  const bancarios = movimentos.filter(m => !m.transacao.semMovimentoConta);
  return {
    ...resumo,
    base: {
      operacoes: { total: estadosOperacoes.reduce((s, o) => s + o._count, 0), estados: Object.fromEntries(estadosOperacoes.map(o => [o.status, o._count])), comEstoque, semParceiro, semEfeitos },
      compromissos: { total: compromissos.length, estados: estados(compromissos) },
      transacoes: { total: transacoes.length, estados: estados(transacoes), estornos: transacoes.filter(t => t.tipo === "REVERSAO").length, avulsas: transacoes.filter(t => t.operacaoId == null).length, comLiquidacao: transacoes.filter(t => t._count.liquidacoes > 0).length, semMovimentos: transacoes.filter(semMovimentoEsperado).length, transferenciasIncompletas: transacoes.filter(transferenciaIncompleta).length },
      movimentos: { total: bancarios.length, confirmados: bancarios.filter(m => m.transacao.status === "CONFIRMADA" && m.transacao.tipo !== "REVERSAO").length, revertidos: bancarios.filter(m => m.transacao.status === "REVERTIDA").length, estornos: bancarios.filter(m => m.transacao.tipo === "REVERSAO").length },
      volumeEconomico: dinheiro(porTipo.reduce((s, t) => s.plus(t.valor), dinheiro(0))),
      porTipo,
      vinculosAusentes: transacoes.filter(t => semMovimentoEsperado(t) || transferenciaIncompleta(t)).slice(0, 20).map(t => ({ transacaoId: t.id, transacaoSeq: t.seq, operacaoId: t.operacaoId, motivo: t._count.movimentos === 0 ? "Sem movimento de conta" : "Transferência sem as duas pontas" })),
    },
  };
}

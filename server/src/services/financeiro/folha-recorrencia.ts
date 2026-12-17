import { Prisma, type MotivoPendenciaRecorrenciaFolha } from "@prisma/client";
import { prisma } from "../../db.js";
import { conflitoTransacaoValidada, transacaoValidada } from "../../lib/transacao-validada.js";
import { registrarItensFolhaTx } from "./folha.js";
import { avaliarVinculoRecorrente, datasRecorrenciaFolha, diaRecorrenciaFolha } from "./folha-recorrencia.regras.js";
import { dataFolha, diaFolha, timeoutEscritaFolha, tiposOperacaoFolha, travarFinanceiroFolha } from "./folha.regras.js";
import type { ComplementarFolha } from "./folha.schemas.js";

async function processarProximaCompetencia(propriedadeId: number, hoje: Date) {
  return transacaoValidada(async tx => {
    await travarFinanceiroFolha(tx, propriedadeId);
    const propriedades = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM public."Propriedade" WHERE id = ${propriedadeId} AND ativo FOR SHARE
    `;
    if (!propriedades.length) return null;
    const where = { propriedadeId };
    const config = await tx.configuracaoRecorrenciaFolha.findUnique({ where });
    if (!config?.habilitada || !config.proximaCompetencia || config.proximaCompetencia > hoje) return null;
    const competencia = diaFolha(config.proximaCompetencia).slice(0, 7);
    const { inicio, fim, vencimento } = datasRecorrenciaFolha(competencia, config.diaVencimento);
    const folha = await tx.folhaSalarial.findUnique({ where: { propriedadeId_competencia: { propriedadeId, competencia: inicio } },
      select: { id: true } });
    const candidatos = await tx.vinculoFuncionario.findMany({
      where: {
        propriedadeId, admissao: { lt: fim }, OR: [{ saida: null }, { saida: { gte: inicio } }],
        recorrenciasFolha: { some: { vigencia: { lt: fim }, habilitada: true } },
        // Uma retirada manual também impede que a rotina recrie esse vínculo na competência.
        itensFolha: { none: { folha: { propriedadeId, competencia: inicio } } },
      },
      select: {
        id: true, admissao: true, saida: true,
        funcionario: { select: { parceiroId: true } },
        recorrenciasFolha: {
          where: { vigencia: { lte: hoje > fim ? hoje : fim } },
          orderBy: { vigencia: "desc" },
          select: { habilitada: true, valorLiquido: true, vigencia: true },
        },
        remuneracoes: { where: { inicio: { lt: fim } }, orderBy: { inicio: "desc" }, take: 1, select: { inicio: true } },
      },
      orderBy: { id: "asc" },
    });
    const periodo = await tx.periodoFinanceiro.findUnique({
      where: { propriedadeId_ano_mes: { propriedadeId, ano: inicio.getUTCFullYear(), mes: inicio.getUTCMonth() + 1 } },
      select: { status: true },
    });

    const parceiros = candidatos.flatMap(v => v.funcionario.parceiroId ? [v.funcionario.parceiroId] : []);
    const proximoMes = new Date(fim);
    proximoMes.setUTCMonth(proximoMes.getUTCMonth() + 1);
    const obrigacoes = parceiros.length ? await tx.compromissoFinanceiro.findMany({
      where: {
        parceiroId: { in: parceiros }, tipo: "PAGAR", status: { not: "CANCELADO" },
        itensFolha: { none: {} },
        OR: [{ dataVencimento: { gte: inicio, lt: proximoMes } }, { operacao: { data: { gte: inicio, lt: fim } } }],
        operacao: {
          propriedadeId, status: "CONFIRMADA", tipo: { notIn: [...tiposOperacaoFolha] },
          OR: [{ categoriaNome: "Salários" }, { itens: { some: { categoriaNome: "Salários" } } }],
        },
      },
      select: { parceiroId: true },
    }) : [];
    const parceirosComObrigacao = new Set(obrigacoes.map(o => o.parceiroId));
    const itens: ComplementarFolha["itens"] = [];
    const pendencias: Prisma.PendenciaRecorrenciaFolhaCreateManyInput[] = [];
    for (const candidato of candidatos) {
      // Uma adesão revogada hoje não autoriza criar cobranças retroativas após uma interrupção.
      if (candidato.recorrenciasFolha.find(v => v.vigencia <= hoje)?.habilitada === false) continue;
      const versao = candidato.recorrenciasFolha.find(v => v.vigencia < fim);
      const avaliacao = avaliarVinculoRecorrente({ ...candidato, recorrenciasFolha: versao ? [versao] : [] }, inicio, fim, hoje);
      if (!avaliacao) continue;
      let motivo: MotivoPendenciaRecorrenciaFolha | undefined;
      if ("motivo" in avaliacao) motivo = avaliacao.motivo;
      else if (periodo?.status === "FECHADO") motivo = "PERIODO_FECHADO";
      else if (parceirosComObrigacao.has(candidato.funcionario.parceiroId)) motivo = "OBRIGACAO_EXISTENTE";
      else itens.push({ vinculoId: candidato.id, devido: avaliacao.devido, vencimento: diaFolha(vencimento) });
      if (motivo) pendencias.push({ vinculoId: candidato.id, competencia: inicio, vencimento, motivo });
    }
    if (itens.length) {
      await registrarItensFolhaTx(tx, { propriedadeId, usuarioId: null }, { chave: crypto.randomUUID(), itens },
        folha ? { folhaId: folha.id } : { competencia }, "RECORRENCIA");
    }
    await tx.pendenciaRecorrenciaFolha.deleteMany({ where: { competencia: inicio, vinculo: { propriedadeId } } });
    if (pendencias.length) await tx.pendenciaRecorrenciaFolha.createMany({ data: pendencias });
    await tx.configuracaoRecorrenciaFolha.update({ where, data: { proximaCompetencia: fim } });
    return { itens: itens.length, pendencias: pendencias.length };
  }, { timeout: timeoutEscritaFolha, isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function repetirConflito(propriedadeId: number, hoje: Date) {
  for (let tentativa = 1; ; tentativa++) {
    try { return await processarProximaCompetencia(propriedadeId, hoje); }
    catch (erro) {
      if (tentativa === 3 || !conflitoTransacaoValidada(erro)) throw erro;
    }
  }
}

export async function processarRecorrenciaFolha(agora = new Date()) {
  const hoje = dataFolha(diaRecorrenciaFolha(agora));
  const sitios = await prisma.configuracaoRecorrenciaFolha.findMany({
    where: { habilitada: true, proximaCompetencia: { lte: hoje }, propriedade: { ativo: true } },
    orderBy: [{ proximaCompetencia: "asc" }, { propriedadeId: "asc" }], select: { propriedadeId: true },
  });
  const resumo = { competencias: 0, itens: 0, pendencias: 0, falhas: 0 };
  for (const { propriedadeId } of sitios) {
    try {
      // Limite por sítio para retomar atrasos sem impedir a rodada dos demais.
      for (let competencia = 0; competencia < 3; competencia++) {
        const resultado = await repetirConflito(propriedadeId, hoje);
        if (!resultado) break;
        resumo.competencias++;
        resumo.itens += resultado.itens;
        resumo.pendencias += resultado.pendencias;
      }
    } catch (erro) {
      resumo.falhas++;
      console.error("[folha/recorrencia] falha no sítio", propriedadeId, erro instanceof Error ? erro.name : "Erro");
    }
  }
  return resumo;
}

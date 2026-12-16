import type { Prisma } from "@prisma/client";
import { projetarRetornos } from "./retornos-avaliacao.calc.js";

/** Os IDs já foram autorizados pela localização do animal na data. Os fatos podem vir do sítio anterior. */
export async function carregarAgendaRetornosTx(tx: Prisma.TransactionClient, animalIds: string[], data: Date) {
  const ids = [...new Set(animalIds)];
  const avaliacoes = ids.length ? await tx.avaliacaoReprodutiva.findMany({
    where: { animalId: { in: ids }, status: "VALIDO", data: { lte: data } },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
    select: { id: true, animalId: true, propriedadeId: true, data: true, retornoEm: true, tentativaId: true, gestacaoId: true },
  }) : [];
  const demandas = ids.length ? await tx.demandaAcompanhamentoReprodutivo.findMany({
    where: { animalId: { in: ids }, estado: "PENDENTE", dataReferencia: { lte: data } },
    include: { decisaoOperacional: true },
    orderBy: [{ previstaPara: "asc" }, { ocorrencia: "asc" }, { id: "asc" }],
  }) : [];
  const interpretacoes = avaliacoes.some(a => a.retornoEm) ? await tx.interpretacaoReprodutiva.findMany({
    where: { id: { in: avaliacoes.map(a => a.id) } },
    select: {
      id: true,
      exame: { select: {
        tipoExameId: true, finalidadePrincipal: true, formatoSnapshot: true, realizacao: true,
        demandaAcompanhamentoId: true, demandaResolvida: { select: { id: true } },
      } },
      GestacaoAnimal: { select: { status: true, encerradaEm: true } },
    },
  }) : [];
  return { demandas, ...projetarRetornos(avaliacoes, interpretacoes, demandas, data) };
}

export async function carregarRetornosNaDataTx(tx: Prisma.TransactionClient, animalIds: string[], data: Date) {
  return (await carregarAgendaRetornosTx(tx, animalIds, data)).proximos;
}
export function contextoRetornoNaData(retornoEm: Date | null | undefined, data: Date) {
  const diaReferencia = Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate());
  const diaRetorno = retornoEm ? Date.UTC(retornoEm.getUTCFullYear(), retornoEm.getUTCMonth(), retornoEm.getUTCDate()) : null;
  return { retornoEm: retornoEm?.toISOString().slice(0, 10) ?? null, retornoInformado: retornoEm != null,
    diasAteRetorno: diaRetorno == null ? null : Math.round((diaRetorno - diaReferencia) / 86400000) };
}

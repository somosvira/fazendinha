import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../db.js";
import { participacaoNoEscopoOperacao, sqlTarefaNoEscopoOperacao } from "./operacao.escopo.js";
import { sqlSituacaoOperacional } from "./situacao.js";
import { sqlDemandaPendenteTarefa } from "../reproducao/acompanhamento.js";
import { dataOperacionalDemanda, demandaDispensada } from "../reproducao/agenda-demanda.calc.js";
import { diaIatf } from "../reproducao/horarios.calc.js";

export const consultaProtocolosAnimalSchema = z.object({
  animalId: z.string().uuid(), participacaoId: z.string().uuid().optional(), busca: z.string().trim().max(160).optional(),
  inicio: z.string().date().optional(), fim: z.string().date().optional(),
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  porPagina: z.coerce.number().int().min(1).max(10).default(10),
}).strict().refine(v => !v.inicio || !v.fim || v.inicio <= v.fim, "Período inválido");

type EtapaFicha = { id: string; etapaId: string; nome: string; ordem: number; situacao: string; acompanhamentoPendente?: boolean };
export function faseProtocoloAnimal(etapas: EtapaFicha[], encerrado: boolean, escopoCompleto = true) {
  const ordenadas = [...etapas].sort((a,b) => a.ordem - b.ordem || a.id.localeCompare(b.id));
  const atendidas = ordenadas.filter(e => e.situacao === "ATENDIDO").length;
  const aberta = ordenadas.find(e => e.acompanhamentoPendente || !["ATENDIDO", "DISPENSADO", "ENCERRADO", "RETIRADO"].includes(e.situacao));
  return { escopoCompleto, total: ordenadas.length, atendidas, atual: !encerrado && aberta ? {
    tarefaId: aberta.id, etapaId: aberta.etapaId, nome: aberta.nome, numero: ordenadas.indexOf(aberta) + 1,
    situacao: aberta.acompanhamentoPendente ? "ACOMPANHAMENTO_PENDENTE" : aberta.situacao,
  } : null,
    situacao: !escopoCompleto ? "ESCOPO_PARCIAL" : encerrado ? "ENCERRADO" : !ordenadas.length ? "SEM_ETAPAS" : aberta ? "EM_ANDAMENTO" : atendidas === ordenadas.length ? "CONCLUIDO" : "ETAPAS_ENCERRADAS" };
}

type LinhaEtapaFicha = EtapaFicha & { participacaoId: string };
const camposFato = { id: true, animalId: true, status: true, data: true, propriedadeId: true } as const;
const camposExame = { ...camposFato, realizacao: true } as const;
const camposTarefa = {
  id: true, previstaPara: true, previsaoPendente: true, precisaoTemporal: true,
  realizadaEm: true, precisaoRealizacao: true, momentoSnapshot: true,
  etapa: { select: { momento: { select: { fusoHorario: true } } } },
  demandaAcompanhamento: { select: { propriedadeOrigemId: true, finalidade: true, estado: true, previstaPara: true, decisaoOperacional: true } },
  aplicacoes: { select: camposFato }, exames: { select: camposExame },
  tentativas: { select: camposFato }, manejos: { select: camposFato },
  vinculos: { where: { estado: "ATUAL" }, select: {
    aplicacao: { select: camposFato }, exame: { select: camposExame },
    tentativa: { select: camposFato }, manejo: { select: camposFato },
  } },
  _count: { select: { vinculos: true } },
} satisfies Prisma.TarefaProtocoloSelect;
type TarefaFicha = Prisma.TarefaProtocoloGetPayload<{ select: typeof camposTarefa }>;
type EtapaRealizadaFicha = {
  tarefaId: string; etapaId: string; nome: string; situacao: string;
  dataRealizacao: string; propriedadeId: number | null;
  vinculo: { tipo: "APLICACAO" | "EXAME" | "TENTATIVA" | "MANEJO"; id: string } | null;
};

function previsaoEtapaFicha(etapa: EtapaFicha, tarefa: TarefaFicha, propriedadeId: number | null, escopoCompleto: boolean) {
  if (etapa.acompanhamentoPendente && etapa.situacao !== "ADIADO") {
    const demanda = tarefa.demandaAcompanhamento;
    if (!demanda || demandaDispensada(demanda) || (propriedadeId != null && demanda.propriedadeOrigemId !== propriedadeId)) return null;
    const data = dataOperacionalDemanda(demanda);
    if (data) return diaIatf(data, "DIA");
    // O diagnóstico pode ter prazo só na etapa do protocolo. Uma coleta já
    // atendida, por exemplo, não dá prazo para a chegada do resultado.
    if (demanda.finalidade !== "DIAGNOSTICO" || demanda.estado !== "PENDENTE" || demanda.decisaoOperacional ||
      !["PREVISTO", "SEM_REGISTRO"].includes(etapa.situacao)) return null;
  }
  if (!escopoCompleto || tarefa.previsaoPendente || etapa.situacao === "REGULARIZACAO_PENDENTE") return null;
  const momento = tarefa.momentoSnapshot;
  const fuso = momento && typeof momento === "object" && "fusoHorario" in momento && typeof momento.fusoHorario === "string"
    ? momento.fusoHorario : tarefa.etapa.momento?.fusoHorario;
  return tarefa.precisaoTemporal === "HORA" && fuso
    ? new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(tarefa.previstaPara)
    : diaIatf(tarefa.previstaPara, tarefa.precisaoTemporal);
}

function realizacaoEtapaFicha(etapa: EtapaFicha, tarefa: TarefaFicha, animalId: string, propriedadeId: number | null, propriedadeParticipacao: number | null): EtapaRealizadaFicha[] {
  if (etapa.situacao !== "ATENDIDO") return [];
  // Um fato substituído pode manter o tarefaId. Quando há histórico de vínculos, só o vigente comprova a etapa.
  const fatos = tarefa._count.vinculos ? tarefa.vinculos.flatMap(atual => [
    { tipo: "APLICACAO" as const, fato: atual.aplicacao }, { tipo: "EXAME" as const, fato: atual.exame },
    { tipo: "TENTATIVA" as const, fato: atual.tentativa }, { tipo: "MANEJO" as const, fato: atual.manejo },
  ]) : [
    ...tarefa.aplicacoes.map(fato => ({ tipo: "APLICACAO" as const, fato })),
    ...tarefa.exames.map(fato => ({ tipo: "EXAME" as const, fato })),
    ...tarefa.tentativas.map(fato => ({ tipo: "TENTATIVA" as const, fato })),
    ...tarefa.manejos.map(fato => ({ tipo: "MANEJO" as const, fato })),
  ];
  const provas = fatos.filter(({ fato }) => fato?.status === "VALIDO" && fato.animalId === animalId &&
    (!("realizacao" in fato) || fato.realizacao !== "NAO_REALIZADO"));
  const prova = provas.length === 1 ? provas[0] : null;
  const base = { tarefaId: etapa.id, etapaId: etapa.etapaId, nome: etapa.nome, situacao: etapa.situacao };
  if (prova?.fato && (propriedadeId == null || prova.fato.propriedadeId === propriedadeId)) {
    return [{ ...base, dataRealizacao: diaIatf(prova.fato.data, "DIA"), propriedadeId: prova.fato.propriedadeId,
      vinculo: { tipo: prova.tipo, id: prova.fato.id } }];
  }
  if (!tarefa._count.vinculos && !fatos.length && tarefa.realizadaEm && (propriedadeId == null || propriedadeId === propriedadeParticipacao)) {
    return [{ ...base, dataRealizacao: diaIatf(tarefa.realizadaEm, tarefa.precisaoRealizacao ?? "DIA"), propriedadeId: propriedadeParticipacao, vinculo: null }];
  }
  return [];
}

export function filtroPeriodoProtocolosAnimal(inicio?: string, fim?: string): Prisma.ParticipacaoProtocoloWhereInput {
  if (!inicio && !fim) return {};
  const limites=(precisao:"DIA"|"HORA")=>{const sufixo=precisao==="DIA"?"T00:00:00Z":"T00:00:00-03:00";return {...(inicio?{gte:new Date(`${inicio}${sufixo}`)}:{}),...(fim?{lt:new Date(new Date(`${fim}${sufixo}`).getTime()+86400000)}:{})};};
  return { OR: [
    { inicioEfetivo: limites("DIA"), precisaoInicioEfetivo: "DIA" },
    { inicioEfetivo: limites("HORA"), OR: [{precisaoInicioEfetivo:"HORA"},{precisaoInicioEfetivo:null,precisaoTemporal:"HORA"}] },
    { inicioEfetivo: limites("DIA"), precisaoInicioEfetivo:null,precisaoTemporal:"DIA" },
    { inicioEfetivo: null, inicio: limites("DIA"), precisaoTemporal: "DIA" },
    { inicioEfetivo: null, inicio: limites("HORA"), precisaoTemporal: "HORA" },
  ] };
}

/** A ficha mistura modos, mas conserva a participação e a prova histórica de sítio. */
export async function listarProtocolosAnimal(propriedadeId: number | null, entrada: z.infer<typeof consultaProtocolosAnimalSchema>) {
  const f = consultaProtocolosAnimalSchema.parse(entrada);
  return prisma.$transaction(async tx => {
    const where: Prisma.ParticipacaoProtocoloWhereInput = { animalId: f.animalId, ...(f.participacaoId ? {id:f.participacaoId} : {}), protocolo: { tipo: "REPRODUTIVO", ...(f.busca ? { nome: { contains: f.busca, mode: "insensitive" } } : {}) },
      AND: [participacaoNoEscopoOperacao(propriedadeId), filtroPeriodoProtocolosAnimal(f.inicio,f.fim)] };
    const total = await tx.participacaoProtocolo.count({ where });
    const pagina = Math.min(f.pagina, Math.max(1, Math.ceil(total / f.porPagina)));
    const participacoes = await tx.participacaoProtocolo.findMany({ where, include: { protocolo: { select: { id: true, nome: true, versao: true } }, rodada: { select: { id: true, nome: true } } }, orderBy: [{ inicio: "desc" }, { id: "asc" }], skip: (pagina - 1) * f.porPagina, take: f.porPagina });
    const linhas = participacoes.length ? await tx.$queryRaw<LinhaEtapaFicha[]>(Prisma.sql`
      SELECT t.id,t."participacaoId",t."etapaId",coalesce(t."nomeSnapshot",e.nome) AS nome,e.ordem,
        ${sqlSituacaoOperacional(new Date())} AS situacao,${sqlDemandaPendenteTarefa()} AS "acompanhamentoPendente"
      FROM pecuaria."TarefaProtocolo" t
      JOIN pecuaria."ParticipacaoProtocolo" p ON p.id=t."participacaoId"
      JOIN pecuaria."EtapaProtocolo" e ON e.id=t."etapaId"
      WHERE p.id IN (${Prisma.join(participacoes.map(p => p.id))}) AND ${sqlTarefaNoEscopoOperacao(propriedadeId)}`) : [];
    const tarefas = linhas.length ? await tx.tarefaProtocolo.findMany({
      where: { id: { in: linhas.map(linha => linha.id) } }, select: camposTarefa,
    }) : [];
    const tarefasPorId = new Map(tarefas.map(tarefa => [tarefa.id, tarefa]));
    const itens = participacoes.map(p => {
      const etapas = linhas.filter(linha => linha.participacaoId === p.id);
      const escopoCompleto = propriedadeId == null || propriedadeId === p.propriedadeId;
      const { atual, ...fase } = faseProtocoloAnimal(etapas, !!p.canceladaEm, escopoCompleto);
      const etapaAtual = etapas.find(etapa => etapa.id === atual?.tarefaId);
      const tarefaAtual = atual && tarefasPorId.get(atual.tarefaId);
      const previstaPara = etapaAtual && tarefaAtual ? previsaoEtapaFicha(etapaAtual, tarefaAtual, propriedadeId, escopoCompleto) : null;
      const etapasRealizadas = etapas.flatMap(etapa => {
        const tarefa = tarefasPorId.get(etapa.id);
        return tarefa ? realizacaoEtapaFicha(etapa, tarefa, f.animalId, propriedadeId, p.propriedadeId) : [];
      }).sort((a, b) => a.dataRealizacao.localeCompare(b.dataRealizacao) || a.tarefaId.localeCompare(b.tarefaId));
      return { id: p.id, animalId: p.animalId, propriedadeId: p.propriedadeId, protocolo: p.protocolo, programacao: p.rodada,
        inicioReferencia: p.inicio.toISOString(), inicioEfetivo: p.inicioEfetivo?.toISOString() ?? null, dataInicio: diaIatf(p.inicioEfetivo??p.inicio,p.inicioEfetivo?p.precisaoInicioEfetivo??p.precisaoTemporal:p.precisaoTemporal), precisaoInicio: p.precisaoInicioEfetivo ?? p.precisaoTemporal,
        encerradoEm: p.canceladaEm?diaIatf(p.canceladaEm):null, motivoEncerramento: p.motivoCancelamento,
        fase: { ...fase, atual: atual && { ...atual, previstaPara } }, etapasRealizadas };
    });
    return { itens, total, pagina, porPagina: f.porPagina };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

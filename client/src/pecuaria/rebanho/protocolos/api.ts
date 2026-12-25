import { lerRespostaJson } from "../../../lib/respostaJson";
import { comPropriedade } from "../../../propriedadeScope";
import type { TarefaIatf } from "../reproducao/Iatf";
import type { TarefaRodada } from "../sanidade/rodadas-api";
import type { PaginaProtocolo } from "./EtapasProtocolo";
export type ContextoProtocolo = { programacaoId: string; participacaoId?: never } | { participacaoId: string; programacaoId?: never };
export type ContagensProtocolo = { animaisPendentes?: number; pendenciasOperacionais?: number; acompanhamentosPendentes?: number; total: number; atendidos: number; pendentes: number; atrasadas: number; naoAtendidos: number; adiados: number; semRegistro: number; previstos: number; regularizacoes: number; encerradas: number };
export type AnimalProtocolo = { id: string; brinco: string; nome: string | null };
export type CabecalhoProtocolo = { diagnosticoIndividualEm?: string | null; bloqueadaEm?: string | null; motivoBloqueio?: string | null; id: string; modo: "INDIVIDUAL" | "COLETIVO"; tipo: "SANITARIO" | "REPRODUTIVO"; nome: string; protocolo: { id: string; nome: string; versao: number }; propriedadeId: number | null; propriedadeContextoId?: number | null; inicioReferencia: string; precisaoTemporal: "DIA" | "HORA"; status: string; animal: AnimalProtocolo | null; contagens: ContagensProtocolo; podeEditarValores?: boolean; participantesTotal?: number };
/** Aberto, porém sem etapa, correção ou acompanhamento pendente. Volta a ativo se uma etapa for anulada. */
export function protocoloConcluido(p: Pick<CabecalhoProtocolo, "status" | "tipo" | "contagens">) {
  const c = p.contagens;
  return p.status === "ABERTA" && p.tipo === "REPRODUTIVO" && c.total > 0 && (c.acompanhamentosPendentes ?? 0) === 0
    && c.previstos === 0 && (c.pendenciasOperacionais ?? c.pendentes) === 0;
}
export type MomentoProtocolo = { id: string; nome: string; ordem: number | null };
export type EtapaProtocolo = { momento?: MomentoProtocolo | null; configuracao?: { subtipo?: string }; id: string; nome: string; ordem: number; tipo: string; diaRelativo: number; unidadeIntervalo: string; previstaPara: string | null; precisaoTemporal: "DIA" | "HORA"; contagens: ContagensProtocolo };
export type TarefaOperacional = { revisaoAutomacaoRetroativa?: { decisao: "REGISTRAR_MANUALMENTE" | "DISPENSAR"; motivo: string | null; usuarioId: number | null; revisadaEm: string | null } | null; id: string; tarefaId: string; participacaoId: string; etapaId: string; animal: AnimalProtocolo; propriedadeId: number; situacao: string; previstaPara: string | null; previsaoOriginal: string | null; previsaoIndividual: boolean; precisaoTemporal: "DIA" | "HORA"; realizadaEm: string | null; precisaoRealizacao: "DIA" | "HORA" | null; previsaoPendente: boolean; ultimoEvento: { id: string; tipo: string; motivo: string; ocorridaEm: string } | null; vinculoAtual: { tipo: string; id: string; origem: string } | null; acoes: { atender: boolean; justificar: boolean; adiar: boolean; retificar: boolean; regularizar: boolean; reavaliar?: boolean }; acompanhamento?: {id:string;estado:string;finalidade:string;previstaPara:string|null;versao:number;exameResolucaoId?:string|null}|null; acompanhamentoPendente?: boolean; resultadoProcedimento?: {resultadoAptidao?: string | null; retornoAptidaoEm?: string | null;realizacao:string;resultados:Array<{campo:string;valor:unknown}>}|null; tarefaOrigem: TarefaIatf & TarefaRodada };
export type EventoProtocolo = { chave: string; propriedadeId: number; tipo: "NAO_ATENDIDO" | "DISPENSA" | "ADIAMENTO" | "RETIFICACAO_JUSTIFICATIVA"; ocorridaEm: string; motivo: string; previstaPara?: string; eventoCorrigidoId?: string };
export type EtapaRealizadaFicha = {
  tarefaId: string; etapaId?: string; nome: string; situacao?: string; dataRealizacao: string;
  propriedadeId: number | null;
  vinculo: { tipo: "APLICACAO" | "EXAME" | "TENTATIVA" | "MANEJO"; id: string } | null;
};
export type ParticipacaoFicha = {
  id: string; animalId: string; propriedadeId: number | null;
  protocolo: { id: string; nome: string; versao: number };
  programacao: { id: string; nome: string } | null;
  inicioReferencia: string; inicioEfetivo: string | null; dataInicio?: string; precisaoInicio?: "DIA" | "HORA";
  encerradoEm: string | null; motivoEncerramento: string | null;
  fase: { escopoCompleto?: boolean; total: number; atendidas: number; situacao: string;
    atual: { tarefaId?: string; etapaId?: string; nome: string; numero: number; situacao: string; previstaPara?: string | null } | null };
  etapasRealizadas?: EtapaRealizadaFicha[];
};
export class ProtocoloApiError extends Error { constructor(message: string, public readonly status: number, public readonly code?: string, public readonly campo?: string) { super(message); } }
export async function reqProtocolo<T>(caminho: string, propriedadeId?: number, body?: object): Promise<T> {
  // Opções do builder pertencem ao catálogo de cadastros, fora do executor operacional.
  const base = caminho.startsWith("/cadastros/opcoes?") ? "/api/pecuaria/rebanho/protocolos" : "/api/pecuaria/rebanho/protocolos/operacao";
  const resposta = await fetch(`${base}${caminho}`, { method: body ? "POST" : "GET", headers: { ...comPropriedade(body ? { "Content-Type": "application/json" } : {}), ...(propriedadeId != null ? { "X-Propriedade-Id": String(propriedadeId) } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const dados = await lerRespostaJson(resposta, body ? "POST" : "GET");
  if (!resposta.ok) throw new ProtocoloApiError(dados.error ?? `Erro HTTP ${resposta.status}`, resposta.status, dados.code, dados.campo);
  return dados as T;
}
export const caminhoContexto = (contexto: ContextoProtocolo) => contexto.programacaoId ? `/programacoes/${encodeURIComponent(contexto.programacaoId)}` : `/participacoes/${encodeURIComponent(contexto.participacaoId!)}`;
export function consultaProtocolo(filtros: Record<string, string | number | undefined>) { const params = new URLSearchParams(); Object.entries(filtros).forEach(([k, v]) => { if (v !== undefined && v !== "") params.set(k, String(v)); }); if (!params.has("porPagina")) params.set("porPagina", "10"); return `?${params}`; }
export const listarProtocolosAnimal = (animalId: string, propriedadeId: number | undefined, pagina: number, busca?: string, inicio?: string, fim?: string, participacaoId?: string) =>
  reqProtocolo<PaginaProtocolo<ParticipacaoFicha>>(`/ficha-animal${consultaProtocolo({ animalId, pagina, busca, inicio, fim, participacaoId })}`, propriedadeId);
export const obterCabecalhoProtocolo = (contexto: ContextoProtocolo, propriedadeId?: number) => reqProtocolo<CabecalhoProtocolo>(caminhoContexto(contexto), propriedadeId);
export const obterMomentosProtocolo = (contexto: ContextoProtocolo, pagina: number, propriedadeId?: number) => reqProtocolo<PaginaProtocolo<MomentoProtocolo>>(`${caminhoContexto(contexto)}/momentos${consultaProtocolo({ pagina })}`, propriedadeId);
export const obterEtapasProtocolo = (contexto: ContextoProtocolo, pagina: number, propriedadeId?: number, momentoId?: string, fase?: "EXECUCAO" | "RESULTADOS") => reqProtocolo<PaginaProtocolo<EtapaProtocolo>>(`${caminhoContexto(contexto)}/etapas${consultaProtocolo({ pagina, momentoId, fase })}`, propriedadeId);
export const obterTarefasProtocolo = (contexto: ContextoProtocolo, filtros: Record<string, string | number | undefined>, propriedadeId?: number) => reqProtocolo<PaginaProtocolo<TarefaOperacional>>(`${caminhoContexto(contexto)}/tarefas${consultaProtocolo(filtros)}`, propriedadeId);
export const registrarEventoProtocolo = (id: string, body: EventoProtocolo) => reqProtocolo(`/tarefas/${encodeURIComponent(id)}/eventos`, body.propriedadeId, body);

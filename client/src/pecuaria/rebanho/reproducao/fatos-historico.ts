import type { FatoReprodutivo, Gestacao, Restricao, ReversaoHistorica } from "./api";
import type { DemandaAcompanhamento } from "./acompanhamento-api";

export type FatoHistorico = FatoReprodutivo & {
  grupo: string;
  reversao?: ReversaoHistorica;
  chaveHistorico?: string;
  registro?: string;
  declarado?: boolean;
  demanda?: DemandaAcompanhamento;
  dataEstimada?: boolean;
  participacao?: { id: string; programacao: { id: string } | null; propriedadeId?: number | null };
  etapa?: { id?: string; tarefaId?: string; nome: string; vinculo?: { tipo: string; id: string } | null };
  previsto?: boolean;
  classeReprodutiva?: string | null;
  nomesCrias?: Record<string, string>;
  confirmadaEm?: Gestacao["confirmadaEm"];
  encerradaEm?: Gestacao["encerradaEm"];
  previsaoParto?: Gestacao["previsaoParto"];
  causaClinica?: Gestacao["causaClinica"];
  ate?: Restricao["ate"];
  acoes?: Restricao["acoes"];
  aptaDesde?: string | null;
};
export const rotulosReprodutivos: Record<string, string> = {
  TEMPORARIA: "Temporária", PERMANENTE: "Permanente", DESCARTE: "Descarte reprodutivo",
  AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico", VAZIA: "Vazia", GESTANTE: "Gestante", DESCONHECIDA: "Desconhecida", POSITIVO: "Positivo", NEGATIVO: "Negativo", INCONCLUSIVO: "Inconclusivo", IA: "Inseminação artificial", TE: "Transferência de embrião", COBERTURA: "Cobertura", NAO_AVALIADO: "Não avaliado", ABORTO: "Aborto registrado", NASCIMENTO: "Nascimento", NATIMORTO: "Natimorto", NORMAL: "Parto", DISTOCICO: "Parto distócico", PARTO_DISTOCICO: "Parto distócico", PARTO_NORMAL: "Parto normal", GESTACAO_ENCERRADA_PARTO: "Gestação encerrada pelo parto", GESTACAO_ENCERRADA_PERDA: "Gestação encerrada por perda", PERDA: "Perda gestacional", RECONFIRMACAO: "Reconfirmação", SEXAGEM: "Sexagem", ANULADO: "Anulado", ENCERRADA: "Encerrada", ATIVA: "Confirmada" };
export function tituloFato(f: FatoHistorico) { return f.declarado ? f.tipo ?? "Parto declarado" : f.grupo === "Tentativa" ? rotulosReprodutivos[f.tipo ?? ""] ?? "Tentativa" : f.grupo === "Parto" ? rotulosReprodutivos[f.desfecho ?? f.tipo ?? ""] ?? "Parto" : f.grupo; }

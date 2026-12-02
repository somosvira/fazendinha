import { getHojeISO } from "../../../lib/hoje";
import { reqV4 } from "./api";

export type PrevisaoIndividual = {
  id: string;
  confirmadaEm: string;
  tentativaId: string | null;
  previsaoParto: string | null;
  previsaoPartoOrigem: "CALCULADA" | "INFORMADA" | null;
  previsaoPartoDataBase: string | null;
  previsaoPartoDuracaoDias: number | null;
  previsaoPartoIdadeEmbriaoDias: number | null;
  previsaoPartoFonteIdadeEmbriao: "DOCUMENTADA" | "SITIO" | null;
  tecnica: string | null;
  tentativaData: string | null;
  tentativaTecnica: string | null;
  revisoes: Array<{
    id: string;
    criadoEm: string;
    previsaoAnterior: string | null;
    previsaoNova: string | null;
    motivo: string;
    autor: string | null;
  }>;
};

export function consultarPrevisaoParto(animalId: string, propriedadeId: number, data: string, signal: AbortSignal) {
  const filtros = new URLSearchParams({ data, propriedadeId: String(propriedadeId) });
  return reqV4<{ gestacao: PrevisaoIndividual | null }>(
    `/reproducao/animais/${encodeURIComponent(animalId)}/previsao-parto?${filtros}`,
    undefined, "GET", propriedadeId, signal,
  );
}

export function salvarPrevisaoParto(gestacaoId: string, propriedadeId: number, previsaoParto: string, motivo: string, previsaoAnteriorConferida: string | null) {
  return reqV4(
    `/reproducao/gestacoes/${encodeURIComponent(gestacaoId)}/previsao`,
    { propriedadeId, previsaoParto, motivo, origem: "CORRECAO", previsaoAnteriorConferida }, "POST", propriedadeId,
  );
}

export function diferencaDiasParto(observada: string, prevista: string) {
  return (Date.parse(observada.slice(0, 10)) - Date.parse(prevista.slice(0, 10))) / 86_400_000;
}

export function situacaoPrevisaoParto(previsao: string, hoje = getHojeISO()) {
  const dias = diferencaDiasParto(previsao, hoje);
  const unidade = Math.abs(dias) === 1 ? "dia" : "dias";
  if (dias < 0) return { texto: `Previsão passou há ${-dias} ${unidade} · sem parto registrado`, ultrapassada: true };
  return { texto: dias === 0 ? "Previsão para hoje" : `Em ${dias} ${unidade}`, ultrapassada: false };
}

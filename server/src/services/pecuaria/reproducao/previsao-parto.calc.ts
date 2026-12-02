export const DURACAO_GESTACAO_MAX_DIAS = 366;
export const IDADE_EMBRIAO_MAX_DIAS = DURACAO_GESTACAO_MAX_DIAS - 1;

export const CONFIGURACAO_PADRAO_PREVISAO_PARTO = Object.freeze({
  duracaoGestacaoDias: 283,
  idadeEmbriaoReferenciaDias: 7,
});

export type ParametrosPrevisaoParto = {
  duracaoGestacaoDias: number;
  idadeEmbriaoReferenciaDias: number;
};

export function idadeEmbriaoValida(dias: number): boolean {
  return Number.isInteger(dias) && dias >= 0 && dias <= IDADE_EMBRIAO_MAX_DIAS;
}

export function duracaoGestacaoValida(dias: number): boolean {
  return Number.isInteger(dias) && dias > 0 && dias <= DURACAO_GESTACAO_MAX_DIAS;
}

export function calcularPrevisaoParto({
  tentativa,
  duracaoGestacaoDias = CONFIGURACAO_PADRAO_PREVISAO_PARTO.duracaoGestacaoDias,
  idadeEmbriaoReferenciaDias = CONFIGURACAO_PADRAO_PREVISAO_PARTO.idadeEmbriaoReferenciaDias,
}: Partial<ParametrosPrevisaoParto> & {
  tentativa: { id: string; tipo: "IA" | "TE"; data: Date; idadeEmbriaoDias?: number | null };
}) {
  if (!duracaoGestacaoValida(duracaoGestacaoDias)) {
    throw new RangeError("Duração de referência da gestação inválida.");
  }
  if (!idadeEmbriaoValida(idadeEmbriaoReferenciaDias) || idadeEmbriaoReferenciaDias >= duracaoGestacaoDias) {
    throw new RangeError("A idade de referência do embrião deve ser menor que a duração da gestação.");
  }

  const idadeDocumentada = tentativa.idadeEmbriaoDias;
  if (idadeDocumentada != null && (
    tentativa.tipo !== "TE" || !idadeEmbriaoValida(idadeDocumentada) || idadeDocumentada >= duracaoGestacaoDias
  )) {
    throw new RangeError("A idade documentada do embrião é incompatível com a tentativa ou com a duração da gestação.");
  }

  const idadeAplicada = tentativa.tipo === "TE" ? idadeDocumentada ?? idadeEmbriaoReferenciaDias : null;
  const fonte: "SITIO" | "DOCUMENTADA" | null = tentativa.tipo === "TE" ? idadeDocumentada == null ? "SITIO" : "DOCUMENTADA" : null;
  const dataBase = new Date(tentativa.data);
  if (!Number.isFinite(dataBase.getTime())) throw new RangeError("Data da tentativa inválida.");
  dataBase.setUTCHours(0, 0, 0, 0);
  const previsao = new Date(dataBase);
  previsao.setUTCDate(previsao.getUTCDate() + duracaoGestacaoDias - (idadeAplicada ?? 0));

  return {
    previsaoParto: previsao,
    previsaoPartoOrigem: "CALCULADA",
    previsaoPartoTentativaId: tentativa.id,
    previsaoPartoDataBase: dataBase,
    previsaoPartoDuracaoDias: duracaoGestacaoDias,
    previsaoPartoIdadeEmbriaoDias: idadeAplicada,
    previsaoPartoFonteIdadeEmbriao: fonte,
  } as const;
}

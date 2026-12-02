import type { Prisma } from "@prisma/client";
import { diaIatf } from "./horarios.calc.js";

type PrevisaoComHistorico = {
  previsaoParto: Date | null;
  HistoricoPrevisaoParto: { criadoEm: Date; previsaoAnterior: Date | null }[];
};

/** A revisão vale no dia civil do sítio. A primeira revisão posterior guarda o valor então vigente. */
export function previsaoNaData(gestacao: PrevisaoComHistorico, data: string) {
  const posterior = gestacao.HistoricoPrevisaoParto.find(r => diaIatf(r.criadoEm) > data);
  return posterior ? posterior.previsaoAnterior : gestacao.previsaoParto;
}

export function resumoGestacaoNaData<T extends PrevisaoComHistorico & { tentativaId: string | null }>(gestacao: T, data: string) {
  const { HistoricoPrevisaoParto, tentativaId, ...campos } = gestacao;
  return { ...campos, temTentativaVinculada: tentativaId != null, previsaoParto: previsaoNaData(gestacao, data) };
}

export const historicoTemporal = {
  orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  select: { criadoEm: true, previsaoAnterior: true },
} satisfies Prisma.HistoricoPrevisaoPartoFindManyArgs;

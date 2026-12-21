import type { MotivoPendenciaRecorrenciaFolha } from "@prisma/client";
import { diaFolha, mesFolha } from "./folha.regras.js";

const dataLocal = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
export const diaRecorrenciaFolha = (agora: Date) => dataLocal.format(agora);

export function datasRecorrenciaFolha(competencia: string, diaVencimento: number) {
  const { inicio, fim } = mesFolha(competencia);
  const ultimoDia = new Date(fim);
  ultimoDia.setUTCMonth(ultimoDia.getUTCMonth() + 1, 0);
  const vencimento = new Date(fim);
  vencimento.setUTCDate(Math.min(diaVencimento, ultimoDia.getUTCDate()));
  return { inicio, fim, vencimento };
}

type VinculoRecorrente = {
  admissao: Date;
  saida: Date | null;
  recorrenciasFolha: readonly { habilitada: boolean; valorLiquido: { toFixed(casas: number): string } | null; vigencia: Date }[];
  remuneracoes: readonly { inicio: Date }[];
};

export function apresentarRecorrenciaVinculo(versao: VinculoRecorrente["recorrenciasFolha"][number] | undefined) {
  return versao ? { habilitada: versao.habilitada, valorLiquido: versao.valorLiquido?.toFixed(2) ?? null, vigencia: diaFolha(versao.vigencia) } : null;
}

export function avaliarVinculoRecorrente(vinculo: VinculoRecorrente, inicio: Date, fim: Date, hoje: Date):
{ devido: number } | { motivo: MotivoPendenciaRecorrenciaFolha } | null {
  const versao = vinculo.recorrenciasFolha[0];
  if (!versao?.habilitada) return null;
  if (!versao.valorLiquido || vinculo.remuneracoes.some(r => r.inicio > versao.vigencia)) return { motivo: "VALOR_NAO_CONFIRMADO" };
  if (vinculo.saida && vinculo.saida < hoje) return { motivo: "VINCULO_ENCERRADO" };
  const ultimoDia = new Date(fim);
  ultimoDia.setUTCDate(ultimoDia.getUTCDate() - 1);
  if (vinculo.admissao > inicio || versao.vigencia > inicio || (vinculo.saida && vinculo.saida < ultimoDia)) {
    return { motivo: "VIGENCIA_PARCIAL" };
  }
  return { devido: Number(versao.valorLiquido.toFixed(2)) };
}

export function enderecoRecorrenciaFolha(propriedadeId: number, competencia: Date) {
  return `/financeiro/gastos-recorrentes?competencia=${diaFolha(competencia).slice(0, 7)}&propriedadeId=${propriedadeId}`;
}

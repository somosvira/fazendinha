import { Prisma } from "@prisma/client";
import type { MedicaoLeiteInput, PosicaoOrdenhaDTO } from "./schemas.js";
import { RebanhoError } from "../rebanho/regras.js";

export const ORDENHAS_INICIAIS: readonly PosicaoOrdenhaDTO[] = [
  { posicaoId: "00000000-0000-4000-8000-000000000001", nome: "Manhã", ordem: 1, horario: null },
  { posicaoId: "00000000-0000-4000-8000-000000000002", nome: "Tarde", ordem: 2, horario: null },
  { posicaoId: "00000000-0000-4000-8000-000000000003", nome: "Noite", ordem: 3, horario: null },
];
export interface ResumoProducaoLeite {
  litros: number | null;
  esperadas: number;
  medidas: number;
  naoOrdenhadas: number;
  pendentes: number;
  resolvidas: number;
  completa: boolean;
}
/** Uma entrada ou lactação informada depois da gravação pode deixar uma
 * matriz elegível fora da folha. Os turnos faltantes contam como pendências,
 * nunca como litros. A produção geral usa as origens dos tanques. */
export function pendenciasPopulacaoIndividual(
  folha: {
    sessoes: { posicaoId: string }[];
    animais: { animalId: string }[];
    configuracao: { fonteProducao?: string };
  },
  elegiveis: string[],
  posicaoId?: string,
) {
  const turnos = folha.sessoes.filter(s => !posicaoId || posicaoId === s.posicaoId).length;
  if (folha.configuracao?.fonteProducao === "GERAL" || !turnos || !elegiveis.length)
    return { ausentes: [], turnos: 0, total: 0 };
  const presentes = new Set(folha.animais.map(a => a.animalId));
  const ausentes = elegiveis.filter(id => !presentes.has(id));
  return { ausentes, turnos, total: ausentes.length * turnos };
}

type Celula = { estado: string; litros: Prisma.Decimal | number | null };
/** null representa volume ainda desconhecido; zero só nasce de MEDIDO explícito. */
export function resumirProducao(medicoes: readonly Celula[], esperadas = medicoes.length): ResumoProducaoLeite {
  const medidas = medicoes.filter(m => m.estado === "MEDIDO");
  const naoOrdenhadas = medicoes.filter(m => m.estado === "NAO_ORDENHADO").length;
  const resolvidas = medidas.length + naoOrdenhadas;
  const litros = medidas.length ? medidas.reduce((total, m) => total.plus(m.litros ?? 0), new Prisma.Decimal(0)).toNumber() : null;
  return { litros, esperadas, medidas: medidas.length, naoOrdenhadas, resolvidas,
    pendentes: Math.max(0, esperadas - resolvidas), completa: esperadas > 0 && esperadas === resolvidas };
}
export function medicaoMudou(anterior: { estado: string; litros: Prisma.Decimal | null; motivo: string | null }, proxima: MedicaoLeiteInput): boolean {
  const litros = proxima.litros == null ? null : new Prisma.Decimal(proxima.litros);
  return anterior.estado !== proxima.estado ||
    (anterior.litros === null ? litros !== null : litros === null || !anterior.litros.equals(litros)) ||
    anterior.motivo !== (proxima.motivo || null);
}
export function conferirCorrecaoMedicao(anterior: { estado: string }, motivo: string | null | undefined) {
  if (anterior.estado !== "PENDENTE" && !motivo)
    throw new RebanhoError("VALIDACAO", "Explique a correção de uma medição já resolvida", "motivoCorrecao");
}

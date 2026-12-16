import { formatBRDateISO } from "../../../lib/hoje";

const diaDoLancamento = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Converte instantes de auditoria. Datas civis do manejo já vêm no dia correto. */
export function formatarLancamento(valor?: string | null) {
  if (!valor) return undefined;
  if (!valor.includes("T")) return formatBRDateISO(valor);
  const instante = new Date(valor);
  return Number.isFinite(instante.getTime()) ? diaDoLancamento.format(instante) : undefined;
}

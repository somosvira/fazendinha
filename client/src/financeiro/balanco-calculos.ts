import type { EntradaSaidaPoint } from "../components/charts";
import { brl, TIPO_OPERACAO } from "./financeiro-ui";
import { paraCentavos } from "./lib/parcelas";
import { TIPOS_TRANSACAO } from "./lib/parceiros";
import type { LancamentoBalanco, PontoBalanco } from "./novo-api";

export const TIPOS_BALANCO = ["RECEBIMENTO", "PAGAMENTO", "REVERSAO"] as const;
export const SEM_BANCO = "Sem banco informado";

export function chaveBanco(banco: string | null): string {
  return banco?.trim() ? `banco:${banco.trim()}` : "sem-banco";
}

export function rotuloBanco(chave: string): string {
  return chave === "sem-banco" ? SEM_BANCO : chave.slice("banco:".length);
}

export function tituloLancamento(item: LancamentoBalanco): string {
  const { operacao } = item;
  return operacao?.descricao?.trim() || item.descricao?.trim()
    || (operacao && (TIPO_OPERACAO[operacao.tipo] ?? `Operação #${operacao.numero}`))
    || TIPOS_TRANSACAO[item.tipo];
}

export function rotuloParcela(parcela: LancamentoBalanco["parcelas"][number]): string {
  if (parcela.numeroParcela == null) return parcela.parcelaImediata ? "Parcela de entrada" : "Parcela";
  const numero = parcela.totalParcelas ? `${parcela.numeroParcela}/${parcela.totalParcelas}` : String(parcela.numeroParcela);
  return `Parcela ${numero}${parcela.parcelaImediata ? " (entrada)" : ""}`;
}

export function descricaoLancamento(item: LancamentoBalanco): string {
  const recebimento = item.campo === "entradas";
  let tipo = TIPOS_TRANSACAO[item.tipo];
  if (item.tipo === "REVERSAO") {
    tipo = recebimento ? "Estorno de recebimento" : "Estorno de pagamento";
  } else if (!item.operacao && !item.parcelas.length) {
    tipo = recebimento ? "Recebimento avulso" : "Pagamento avulso";
  } else if (item.parcelas.some(parcela => Number(parcela.valorLiquidado) < Number(parcela.valorOriginal)) ||
    (!item.parcelas.length && item.operacao && Number(item.valorRealizado) < Number(item.operacao.valorTotal))) {
    tipo += " parcial";
  }
  const parcelas = item.parcelas.length > 1
    ? `${item.parcelas.length} parcelas` : item.parcelas.map(rotuloParcela).join("");
  return [tipo, parcelas, item.parceiro?.nome, item.status === "REVERTIDA" ? "Estornado" : null].filter(Boolean).join(" · ");
}

function centavosBalanco(valor: string): number {
  const negativo = valor.startsWith("-");
  const centavos = paraCentavos(valor.replace(/^-/, "")) ?? 0;
  return negativo ? -centavos : centavos;
}

export function efeitoLancamento(item: LancamentoBalanco): number {
  const valor = centavosBalanco(item.valorRealizado);
  return item.campo === "saidas" && valor ? -valor : valor;
}

export function moedaComSinal(centavos: number): string {
  return (centavos > 0 ? "+" : "") + brl(centavos / 100);
}

export function totalEmCentavos(valor: string): bigint {
  const [inteiro, fracao = ""] = valor.replace(/^-/, "").split(".");
  const centavos = BigInt(inteiro) * 100n + BigInt(fracao.padEnd(2, "0"));
  return valor.startsWith("-") ? -centavos : centavos;
}

const formatadorTotal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarTotalBalanco(centavos: bigint, sinalPositivo = false): string {
  const inteiro = centavos / 100n;
  const negativo = centavos < 0n;
  const fracao = String((negativo ? -centavos : centavos) % 100n).padStart(2, "0");
  const partes = formatadorTotal.formatToParts(negativo && inteiro === 0n ? -0 : inteiro);
  const valor = partes.map(parte => parte.type === "fraction" ? fracao : parte.value).join("");
  return sinalPositivo && centavos > 0n ? `+${valor}` : valor;
}

export function periodoEmDias(inicio: string, fim: string): boolean {
  return inicio.slice(0, 7) === fim.slice(0, 7);
}

export function serieBalanco(serie: PontoBalanco[], inicio: string, fim: string): EntradaSaidaPoint[] {
  if (!serie.length) return [];
  const diaria = periodoEmDias(inicio, fim);
  const dia = new Date(`${diaria ? inicio : `${inicio.slice(0, 7)}-01`}T00:00:00Z`);
  const ate = new Date(`${fim}T00:00:00Z`);
  const porData = new Map(serie.map(ponto => [ponto.data, ponto]));
  const pontos: EntradaSaidaPoint[] = [];
  while (dia <= ate) {
    const data = dia.toISOString().slice(0, 10);
    const ponto = porData.get(data);
    pontos.push({ data, entradas: Number(ponto?.entradas ?? 0), saidas: Number(ponto?.saidas ?? 0) });
    if (diaria) dia.setUTCDate(dia.getUTCDate() + 1);
    else dia.setUTCMonth(dia.getUTCMonth() + 1);
  }
  return pontos;
}

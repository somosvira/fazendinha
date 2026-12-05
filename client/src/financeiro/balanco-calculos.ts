import type { EntradaSaidaPoint } from "../components/charts";
import { codigoOperacao } from "../estoque/navegacao";
import { brl, dataBR, TIPO_OPERACAO } from "./financeiro-ui";
import { paraCentavos } from "./lib/parcelas";
import { TIPOS_TRANSACAO } from "./lib/parceiros";
import type { LancamentoBalanco } from "./novo-api";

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

export function centavosRealizados(item: LancamentoBalanco): number {
  const negativo = item.valorRealizado.startsWith("-");
  const centavos = paraCentavos(item.valorRealizado.replace(/^-/, "")) ?? 0;
  return negativo ? -centavos : centavos;
}

export function efeitoLancamento(item: LancamentoBalanco): number {
  const valor = centavosRealizados(item);
  return item.campo === "saidas" && valor ? -valor : valor;
}

export function moedaComSinal(centavos: number): string {
  return (centavos > 0 ? "+" : "") + brl(centavos / 100);
}

export function totaisBalanco(itens: LancamentoBalanco[]) {
  const totais = { entradas: 0, saidas: 0 };
  for (const item of itens) totais[item.campo] += centavosRealizados(item);
  return totais;
}

export function periodoEmDias(inicio: string, fim: string): boolean {
  return inicio.slice(0, 7) === fim.slice(0, 7);
}

export function serieBalanco(itens: LancamentoBalanco[], inicio: string, fim: string): EntradaSaidaPoint[] {
  if (!itens.length) return [];
  const diaria = periodoEmDias(inicio, fim);
  const dia = new Date(`${diaria ? inicio : `${inicio.slice(0, 7)}-01`}T00:00:00Z`);
  const ate = new Date(`${fim}T00:00:00Z`);
  const pontos = new Map<string, EntradaSaidaPoint>();
  while (dia <= ate) {
    const data = dia.toISOString().slice(0, 10);
    pontos.set(diaria ? data : data.slice(0, 7), { data, entradas: 0, saidas: 0 });
    if (diaria) dia.setUTCDate(dia.getUTCDate() + 1);
    else dia.setUTCMonth(dia.getUTCMonth() + 1);
  }
  for (const item of itens) {
    const ponto = pontos.get(item.data.slice(0, diaria ? 10 : 7));
    if (ponto) ponto[item.campo] += centavosRealizados(item);
  }
  return Array.from(pontos.values(), ponto => ({ ...ponto, entradas: ponto.entradas / 100, saidas: ponto.saidas / 100 }));
}

const normalizarBusca = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function filtrarLancamentos(itens: LancamentoBalanco[], filtros: {
  busca: string; banco: string; tipo: string;
}): LancamentoBalanco[] {
  const palavras = normalizarBusca(filtros.busca).trim().split(/\s+/).filter(Boolean);
  return itens.filter(item => {
    if (filtros.tipo && item.tipo !== filtros.tipo) return false;
    const banco = chaveBanco(item.bancoReferencia);
    if (filtros.banco && banco !== filtros.banco) return false;
    if (!palavras.length) return true;
    const data = dataBR(item.data);
    const texto = normalizarBusca([
      tituloLancamento(item), descricaoLancamento(item), item.descricao, rotuloBanco(banco),
      item.data.slice(0, 10), data, data.replaceAll("/", "-"),
      item.seq, item.operacao ? codigoOperacao(item.operacao.numero) : null,
    ].filter(Boolean).join(" "));
    return palavras.every(palavra => texto.includes(palavra));
  });
}

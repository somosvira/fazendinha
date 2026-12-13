import { nomeRotuloEmbalagem } from "./embalagem";
import { Pill } from "../financeiro/financeiro-ui";
import type { MovimentoDTO } from "./api";

/** Código criado pelo sistema (LOTE-<uuid>): não ajuda a identificar o lote, a validade sim. */
export const CODIGO_GERADO = /^LOTE-[0-9a-f-]{36}$/i;

export const formatarQuantidade = (n: number | string) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Entrada soma, saída subtrai; o ajuste já traz o próprio sinal. */
export function quantidadeComSinal(m: Pick<MovimentoDTO, "tipo" | "quantidade">) {
  const q = Math.abs(Number(m.quantidade));
  if (m.tipo === "ENTRADA") return `+${formatarQuantidade(q)}`;
  if (m.tipo === "SAIDA") return `−${formatarQuantidade(q)}`;
  return Number(m.quantidade) < 0 ? `−${formatarQuantidade(q)}` : `+${formatarQuantidade(q)}`;
}

export function PillTipoMovimento({ movimento: m }: { movimento: Pick<MovimentoDTO, "tipo"> }) {
  return <Pill tone={m.tipo === "ENTRADA" ? "green" : m.tipo === "SAIDA" ? "amber" : "neutral"}>{m.tipo === "ENTRADA" ? "Entrada" : m.tipo === "SAIDA" ? "Saída" : "Ajuste"}</Pill>;
}

/** Situação da validade de um lote em relação a hoje. */
export function situacaoValidade(validade: string | null, hojeISO: string): { texto: string; tom: "red" | "amber" | "green" } | null {
  if (!validade) return null;
  const dias = Math.round((Date.parse(validade.slice(0, 10)) - Date.parse(hojeISO)) / 86_400_000);
  if (dias < 0) return { texto: dias === -1 ? "Venceu ontem" : `Venceu há ${-dias} dias`, tom: "red" };
  if (dias === 0) return { texto: "Vence hoje", tom: "red" };
  if (dias <= 60) return { texto: dias === 1 ? "Vence amanhã" : `Vence em ${dias} dias`, tom: "amber" };
  return { texto: "No prazo", tom: "green" };
}

// Uma alteração na apresentação de hoje não deve reinterpretar um lançamento antigo.
function medidaLancada(m: MovimentoDTO, porLote: boolean) {
  const retirada = m.retiradaCaixa;
  const quantidade = retirada?.quantidadeCaixas != null
    ? porLote ? Math.round(m.quantidade * 1000) / Math.round(Number(retirada.fatorCaixa) * 1000) : retirada.quantidadeCaixas
    : m.embalagemLancada?.quantidade ?? m.quantidadeCaixasLancadas;
  if (quantidade == null || !Number.isInteger(quantidade) || !quantidade) return null;
  const rotulo = retirada?.rotuloEmbalagem ?? (m.embalagemLancada ? m.embalagemLancada.rotulo : "caixa");
  return { quantidade, rotulo };
}

export function quantidadeLancada(m: MovimentoDTO, unidade = "", porLote = false, comSinal = true) {
  const medida = medidaLancada(m, porLote);
  const valor = medida?.quantidade ?? m.quantidade;
  const rotulo = medida ? nomeRotuloEmbalagem(medida.rotulo, Math.abs(valor), true) : unidade;
  return [comSinal ? quantidadeComSinal({ tipo: m.tipo, quantidade: valor }) : formatarQuantidade(valor), rotulo].filter(Boolean).join(" ");
}

export const moedaCusto = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 });

export function custoLancado(m: MovimentoDTO, unidade = "", porLote = false) {
  if (m.custoUnitario == null) return "—";
  const medida = medidaLancada(m, porLote);
  if (medida && m.valorTotal != null) {
    const custo = Math.abs(m.valorTotal / medida.quantidade);
    return `${moedaCusto.format(custo)}/${nomeRotuloEmbalagem(medida.rotulo, 1, true)}`;
  }
  const custoBase = porLote && m.valorTotal != null && m.quantidade
    ? Math.abs(m.valorTotal / m.quantidade) : m.custoUnitario;
  return `${moedaCusto.format(custoBase)}/${unidade || "unidade base"}`;
}

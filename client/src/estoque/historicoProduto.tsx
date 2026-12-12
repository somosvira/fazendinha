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
export function quantidadeLancada(m: MovimentoDTO, unidade = "", porLote = false, comSinal = true) {
  const retirada = m.retiradaCaixa;
  const quantidade = retirada?.quantidadeCaixas != null
    ? porLote ? Math.round(m.quantidade * 1000) / Math.round(Number(retirada.fatorCaixa) * 1000) : retirada.quantidadeCaixas
    : m.embalagemLancada?.quantidade ?? m.quantidadeCaixasLancadas;
  const emEmbalagens = quantidade != null && Number.isInteger(quantidade);
  const valor = emEmbalagens ? quantidade : m.quantidade;
  const rotulo = emEmbalagens ? nomeRotuloEmbalagem(retirada?.rotuloEmbalagem ?? (m.embalagemLancada ? m.embalagemLancada.rotulo : "caixa"), Math.abs(valor), true) : unidade;
  return [comSinal ? quantidadeComSinal({ tipo: m.tipo, quantidade: valor }) : formatarQuantidade(valor), rotulo].filter(Boolean).join(" ");
}

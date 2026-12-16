import { formatarQuantidade } from "./historicoProduto";

export function caixasDisponiveis(saldo: string | number, fatorCaixa: string | number) {
  const fator = Math.round(Number(fatorCaixa) * 1000);
  return fator > 0 ? Math.max(0, Math.floor(Math.round(Number(saldo) * 1000) / fator)) : 0;
}

export function rotuloCaixas(quantidade: number) {
  return `${formatarQuantidade(quantidade)} ${quantidade === 1 ? "caixa" : "caixas"}`;
}

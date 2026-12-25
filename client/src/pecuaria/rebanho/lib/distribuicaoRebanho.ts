export const CORES_REBANHO = ["#006f68", "#88bda0", "#b08c50", "#537e85", "#9b6655", "#879365", "#6a6989", "#7b8280"];

export function percentualRebanho(qtd: number, total: number): string {
  return `${(total > 0 ? qtd / total * 100 : 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

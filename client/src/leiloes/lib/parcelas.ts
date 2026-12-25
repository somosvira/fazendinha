export type GrupoParcelas = { quantidade: number; vencimento: string; mensal: boolean };

export function somarMeses(iso: string, meses: number) {
  if (!iso) return "";
  const [ano, mes, dia] = iso.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes + meses, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes - 1 + meses, Math.min(dia, ultimoDia))).toISOString().slice(0, 10);
}
export const somarDiasCorridos = (iso: string, dias: number) => iso ? new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10) : "";
export const quantidadeParcelas = (valor: string) => {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= 120 ? n : 0;
};
/** Padrão dos leilões de elite: 2 à vista + 2/30 + 2/60 + 2/90 + 2/120 + o restante mensal a partir de 150 dias. */
export function planoPadraoLeilao(dataLeilao: string, parcelas: number): GrupoParcelas[] {
  const fixos = [0, 30, 60, 90, 120].map((dias) => ({ quantidade: 2, vencimento: somarDiasCorridos(dataLeilao, dias), mensal: false }));
  const usados: GrupoParcelas[] = [];
  let restante = parcelas;
  for (const g of fixos) { if (restante <= 0) break; const q = Math.min(g.quantidade, restante); usados.push({ ...g, quantidade: q }); restante -= q; }
  if (restante > 0) usados.push({ quantidade: restante, vencimento: somarDiasCorridos(dataLeilao, 150), mensal: true });
  return usados;
}

/** Valor por extenso na interface e nos documentos, sem abreviação de milhares. */
const reais = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtMoneyExact(valor: number): string {
  return (valor < 0 ? "−R$ " : "R$ ") + reais.format(Math.abs(valor));
}

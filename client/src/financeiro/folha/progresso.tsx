const formatadorPercentual = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export function percentualPago(pago: string | null, devido: string | null) {
  if (pago == null || devido == null || Number(devido) <= 0) return null;
  const proporcao = Number(pago) / Number(devido);
  return proporcao >= 1 ? 100 : Math.max(0, Math.min(99.9, Math.round(proporcao * 1000) / 10));
}

export function ProgressoFolha({ percentual, barra = false }: { percentual: number; barra?: boolean }) {
  const texto = `${formatadorPercentual.format(percentual / 100)} pago`;
  if (!barra) return <span>{texto}</span>;
  return <progress className="h-2 w-full overflow-hidden rounded-full accent-primary" max={100} value={percentual} aria-label={texto} />;
}

import type { BaseTickContentProps, XAxisTickContentProps, YAxisTickContentProps } from "recharts";

// A medição automática do Recharts escreve um span e força o layout da página
// por texto distinto. Nos eixos de uma linha já conhecemos a largura reservada.
// Omitimos apenas o texto intermediário, sem remover pontos ou alterar o tooltip.
export function mostrarRotulo(indice: number, total: number, largura: number, espaco: number) {
  const ultimo = total - 1;
  if (indice === 0 || indice === ultimo) return true;
  const passo = Math.max(1, Math.ceil(total * espaco / Math.max(1, largura)));
  return indice % passo === 0 && ultimo - indice >= passo;
}

function valor({ tickFormatter, payload, index }: BaseTickContentProps) {
  return tickFormatter ? tickFormatter(payload.value, index) : String(payload.value);
}

export function eixoHorizontal(espaco: number, tamanho = 12, cor?: string) {
  return {
    interval: 0,
    tick(p: XAxisTickContentProps) {
      const { index, visibleTicksCount: total, width, padding, x, y } = p;
      const margem = typeof padding === "object" ? (padding.left ?? 0) + (padding.right ?? 0) : 0;
      const largura = Number(width ?? 0) - margem;
      if (!mostrarRotulo(index, total, largura, espaco)) return null;
      const ponta = total > 1 && !margem && (index === 0 || index === total - 1);
      const ancora = ponta ? (index === 0 ? "start" : "end") : "middle";
      return <text className={p.className} x={x} y={y} dy="0.8em" textAnchor={ancora}
        fontSize={tamanho} fill={cor ?? p.fill}>{valor(p)}</text>;
    },
  };
}

export function eixoVertical(tamanho = 12, cor?: string) {
  return {
    interval: 0,
    tick(p: YAxisTickContentProps) {
      return <text className={p.className} x={p.x} y={p.y} dy="0.33em" textAnchor={p.textAnchor}
        fontSize={tamanho} fill={cor ?? p.fill}>{valor(p)}</text>;
    },
  };
}

// O Recharts calcula as coordenadas verticais mesmo com vertical=false.
// Sem essa grade, não há motivo para medir as datas uma segunda vez.
export const gradeHorizontal = {
  vertical: false,
  verticalCoordinatesGenerator: () => [],
};

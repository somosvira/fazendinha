import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { XAxisTickContentProps } from "recharts";
import { eixoHorizontal, eixoVertical, gradeHorizontal, mostrarRotulo } from "./rotulosEixo";

const ponto: XAxisTickContentProps = {
  index: 0, visibleTicksCount: 2, x: 50, y: 20, width: 600,
  payload: { value: 5, index: 0, coordinate: 50, offset: 0 },
  angle: 0, fill: "black", stroke: "none", textAnchor: "middle", verticalAnchor: "start",
  orientation: "bottom", padding: undefined,
  tickFormatter: (valor: number) => valor + " L",
};

describe("rótulos dos gráficos", () => {
  it("reserva as pontas do período e reduz o número de rótulos em telas menores", () => {
    const rotulos = (largura: number) => Array.from({ length: 31 }, (_, i) => i)
      .filter(i => mostrarRotulo(i, 31, largura, 60));
    expect(rotulos(120)).toEqual([0, 30]);
    expect(rotulos(480)).toEqual([0, 4, 8, 12, 16, 20, 24, 30]);
    expect(rotulos(2000)).toHaveLength(31);
    expect(mostrarRotulo(0, 1, 0, 60)).toBe(true);
  });

  it("centraliza duas colunas sem sobrepor os nomes e limita cada ponta à metade do eixo", () => {
    const formatar = (nome: string, largura: number) => nome + " " + largura;
    const x = eixoHorizontal(128, 12, undefined, formatar);
    const coluna = { ...ponto, width: 180, x: 45, payload: { ...ponto.payload, offset: 45 } };
    const primeira = renderToStaticMarkup(<svg>{x.tick(coluna)}</svg>);
    const segunda = renderToStaticMarkup(<svg>{x.tick({ ...coluna, x: 135, index: 1 })}</svg>);
    for (const rotulo of [primeira, segunda]) {
      expect(rotulo).toContain('text-anchor="middle"');
      expect(rotulo).toContain('dx="0"');
      expect(rotulo).toContain("5 L 90");
    }
    expect(x.tick({ ...ponto, width: 496, visibleTicksCount: 31, index: 8, payload: { ...ponto.payload, offset: 8 } })).toBeNull();
  });

  it("afasta o valor superior da borda sem deslocar o restante do eixo vertical", () => {
    const y = eixoVertical();
    const rotulo = (posicao: number) => renderToStaticMarkup(<svg>{y.tick({ ...ponto, y: posicao, orientation: "left", padding: undefined })}</svg>);
    expect(rotulo(5)).toContain('dy="0.65em"');
    expect(rotulo(50)).toContain('dy="0.33em"');
  });

  it("usa o formatador do eixo sem pedir medições ao navegador", () => {
    const x = eixoHorizontal(60);
    const y = eixoVertical();
    expect(x.interval).toBe(0);
    expect(y.interval).toBe(0);
    expect(renderToStaticMarkup(<svg>{x.tick(ponto)}</svg>)).toContain("5 L");
    expect(renderToStaticMarkup(<svg>{y.tick({ ...ponto, orientation: "left", padding: undefined })}</svg>)).toContain("5 L");
    expect(gradeHorizontal.vertical).toBe(false);
    expect(gradeHorizontal.verticalCoordinatesGenerator()).toEqual([]);
  });
});

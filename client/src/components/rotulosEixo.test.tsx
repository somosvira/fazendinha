import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { XAxisTickContentProps } from "recharts";
import { eixoHorizontal, eixoVertical, gradeHorizontal, mostrarRotulo } from "./rotulosEixo";

describe("rótulos dos gráficos", () => {
  it("reserva as pontas do período e reduz o número de rótulos em telas menores", () => {
    const rotulos = (largura: number) => Array.from({ length: 31 }, (_, i) => i)
      .filter(i => mostrarRotulo(i, 31, largura, 60));
    expect(rotulos(120)).toEqual([0, 30]);
    expect(rotulos(480)).toEqual([0, 4, 8, 12, 16, 20, 24, 30]);
    expect(rotulos(2000)).toHaveLength(31);
    expect(mostrarRotulo(0, 1, 0, 60)).toBe(true);
  });

  it("usa o formatador do eixo sem pedir medições ao navegador", () => {
    const ponto: XAxisTickContentProps = {
      index: 0, visibleTicksCount: 2, x: 50, y: 20, width: 600,
      payload: { value: 5, index: 0, coordinate: 50, offset: 0 },
      angle: 0, fill: "black", stroke: "none", textAnchor: "middle", verticalAnchor: "start",
      orientation: "bottom", padding: undefined,
      tickFormatter: (valor: number) => valor + " L",
    };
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

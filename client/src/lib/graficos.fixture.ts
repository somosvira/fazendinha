import { vi } from "vitest";

/** O jsdom não calcula layout. Dimensione só a área medida pelo Recharts,
 * mantendo o cálculo real das séries e a renderização dos elementos SVG. */
export function dimensionarGraficos() {
  const medir = HTMLElement.prototype.getBoundingClientRect;
  const medidas = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("recharts-responsive-container")
      ? new DOMRect(0, 0, 640, 280)
      : medir.call(this);
  });
  return () => { medidas.mockRestore(); };
}

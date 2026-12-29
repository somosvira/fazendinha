// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { GraficoFluxo } from "./GraficoFluxo";

vi.mock("./charts", () => { throw new Error("Falha no download do gráfico"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("mantém a lista acessível durante a carga, após falha e ao trocar o tipo do gráfico", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const dados = [
    { data: "2026-08-01", entradas: 10, saidas: 9 },
    { data: "2026-08-02", entradas: 1.01, saidas: 2 },
  ];
  const { rerender } = render(<GraficoFluxo data={dados} vocabulario="entradas-saidas" />);
  expect(screen.getByRole("status", { name: "Carregando gráfico" })).toBeTruthy();
  const lista = screen.getByRole("list", { name: "Totais acumulados do gráfico" });
  expect(within(lista).getAllByRole("listitem")[1].textContent).toBe("02/08/2026 — Entradas: R$ 11,01; Saídas: R$ 11,00");

  expect(await screen.findByText(/Não foi possível carregar o gráfico/)).toBeTruthy();
  expect(screen.getByRole("list", { name: "Totais acumulados do gráfico" })).toBe(lista);
  rerender(<GraficoFluxo data={dados} tipo="bar" />);
  const barras = screen.getByRole("list", { name: "Valores do gráfico" });
  expect(within(barras).getAllByRole("listitem")[1].textContent).toBe("02/08/2026 — Receitas: R$ 1,01; Despesas: R$ 2,00");
  expect(screen.getAllByRole("list")).toHaveLength(1);
});

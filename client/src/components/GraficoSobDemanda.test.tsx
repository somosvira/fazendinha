// @vitest-environment jsdom
import { lazy } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { GraficoSobDemanda } from "./GraficoSobDemanda";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("reserva a altura do desenho e usa somente o recorte atual ao concluir a carga", async () => {
  const componente = ({ sitio }: { sitio: string }) => <span>Gráfico do sítio {sitio}</span>;
  let concluir!: (modulo: { default: typeof componente }) => void;
  const baixar = vi.fn(() => new Promise<{ default: typeof componente }>(resolve => { concluir = resolve; }));
  const Grafico = lazy(baixar);
  const painel = (sitio: string) => <>
    <h1>Sítio {sitio}</h1>
    <GraficoSobDemanda altura={210}><Grafico sitio={sitio} /></GraficoSobDemanda>
  </>;
  const { rerender } = render(painel("A"));
  const carregando = screen.getByRole("status", { name: "Carregando gráfico" });
  expect(carregando.getAttribute("aria-busy")).toBe("true");
  expect(carregando.querySelector<HTMLElement>('[data-slot="skeleton"]')?.style.height).toBe("210px");
  rerender(painel("B"));
  expect(screen.getByRole("heading", { name: "Sítio B" })).toBeTruthy();
  await act(async () => { concluir({ default: componente }); });
  expect(baixar).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByText("Gráfico do sítio A")).toBeNull();
  expect(screen.getByText("Gráfico do sítio B")).toBeTruthy();
});

it("mantém os valores da consulta visíveis quando o módulo do gráfico falha", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const Grafico = lazy(async () => { throw new Error("Falha de rede"); });
  render(<>
    <p>Recebido R$ 35,00</p>
    <GraficoSobDemanda altura={220}><Grafico /></GraficoSobDemanda>
  </>);
  expect(await screen.findByText(/Não foi possível carregar o gráfico/)).toBeTruthy();
  expect(screen.getByText("Recebido R$ 35,00")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Carregando gráfico" })).toBeNull();
});

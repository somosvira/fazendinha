// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DateRangePicker } from "@/components/DateRangePicker";
import { Button, PageHeader } from "./financeiro-ui";

afterEach(cleanup);

it("mantém a identificação da página e o comando de período no mesmo cabeçalho", () => {
  const alterar = vi.fn();
  const periodo = { start: new Date(2026, 1, 1), end: new Date(2026, 1, 28) };
  render(<PageHeader titulo="Fluxo de caixa" contexto="Sítio principal"
    acao={<DateRangePicker value={periodo} onChange={alterar} />} />);
  const titulo = screen.getByRole("heading", { level: 1, name: "Fluxo de caixa" });
  const periodoAtual = screen.getByRole("button", { name: /^Período:/ });
  expect(titulo.closest("header")?.contains(periodoAtual)).toBe(true);
  expect(screen.getByText("Sítio principal")).toBeTruthy();
  fireEvent.click(periodoAtual);
  fireEvent.click(screen.getByRole("button", { name: "Ano anterior" }));
  expect(alterar).toHaveBeenCalledOnce();
});

it("preserva a hierarquia de um título integrado e a ação da consulta", () => {
  const acao = vi.fn();
  render(<PageHeader titulo="Compromissos" integrado nivel={2}
    extra="Em aberto" acao={<Button onClick={acao}>Atualizar</Button>} />);
  expect(screen.getByRole("heading", { level: 2, name: "Compromissos" })).toBeTruthy();
  expect(screen.getByText("Em aberto")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
  expect(acao).toHaveBeenCalledOnce();
});

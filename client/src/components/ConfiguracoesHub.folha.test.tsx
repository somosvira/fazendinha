// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfiguracoesHub } from "./ConfiguracoesHub";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

it.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])("respeita os atalhos autorizados de pessoas (%s) e configuração da folha (%s)", (pessoas, folha) => {
  window.history.replaceState(null, "", "/configuracoes/financeiro");
  render(<ConfiguracoesHub tab="config" isAdmin={false} onNav={vi.fn()} podeCategorias={false}
    pessoasHref={pessoas ? "/gestao/pessoas?propriedadeId=7" : undefined}
    folhaHref={folha ? "/financeiro/gastos-recorrentes?aba=configuracao&propriedadeId=7" : undefined} />);
  expect(!!screen.queryByRole("tab", { name: "Financeiro" })).toBe(pessoas || folha);
  expect(!!screen.queryByRole("link", { name: "Pessoas" })).toBe(pessoas);
  expect(!!screen.queryByRole("link", { name: "Configurar folha" })).toBe(folha);
});

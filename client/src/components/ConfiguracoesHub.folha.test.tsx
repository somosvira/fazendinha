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
    folhaHref={folha ? "/configuracoes/financeiro/folha?propriedadeId=7" : undefined} />);
  expect(!!screen.queryByRole("tab", { name: "Financeiro" })).toBe(pessoas || folha);
  expect(!!screen.queryByRole("link", { name: "Pessoas" })).toBe(pessoas);
  expect(!!screen.queryByRole("link", { name: "Configurar folha" })).toBe(folha);
});

it("oferece os nove destinos em cartões na central financeira", () => {
  window.history.replaceState(null, "", "/configuracoes/financeiro");
  render(<ConfiguracoesHub tab="config" isAdmin onNav={vi.fn()} podeCadastros podeCategorias
    pessoasHref="/gestao/pessoas" folhaHref="/configuracoes/financeiro/folha" />);
  expect(screen.getAllByRole("link")).toHaveLength(9);
  expect(screen.getByRole("heading", { name: "Pessoas e folha de pagamento" })).toBeTruthy();
  for (const [pagina, nome] of Object.entries({
    modo: "Modo de operação", contas: "Contas financeiras", parceiros: "Clientes e fornecedores",
    produtos: "Produtos", categorias: "Categorias", grupos: "Grupos de categorias", centros: "Centros de custo",
  })) {
    expect(screen.getByRole("link", { name: nome }).getAttribute("href")).toBe("/financeiro/configuracoes?aba=" + pagina);
  }
  expect(screen.queryByRole("tab", { name: "Categorias" })).toBeNull();
});

it("não oferece contas quando o modo financeiro não usa contas", () => {
  render(<ConfiguracoesHub tab="cadastros" isAdmin={false} onNav={vi.fn()} podeCadastros mostraContas={false} />);
  expect(screen.queryByRole("link", { name: "Contas financeiras" })).toBeNull();
  expect(screen.getByRole("link", { name: "Modo de operação" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Pessoas" })).toBeNull();
});

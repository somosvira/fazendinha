// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { DetalheCategoriaDespesa } from "./DetalheCategoriaDespesa";
import { obterAnaliseCategorias } from "./novo-api";
import { PrivacidadeFinanceiraContexto } from "./privacidadeFinanceira";

vi.mock("./novo-api", () => ({ obterAnaliseCategorias: vi.fn() }));
afterEach(cleanup);

it("preserva o lançamento da categoria e oculta o destino bancário de outro sítio", async () => {
  const categorias = [{ id: "categoria", label: "Ração", value: 25 }];
  const dados = {
    base: "pagamentos", total: "25", categorias: [{ categoria: "Ração", valor: "25" }],
    linhas: [{
      operacaoId: null, categoriaId: "categoria", propriedadeId: 2, propriedadeIdConta: 1,
      contaId: "conta-a", movimentoId: "movimento-a", descricao: "Ração avulsa do sítio B",
      valor: "25", data: "2026-12-05", categoria: "Ração", centroCusto: "Rebanho",
    }],
  };
  vi.mocked(obterAnaliseCategorias).mockResolvedValue(dados);
  const tela = (alterado: boolean) => <PrivacidadeFinanceiraContexto.Provider value={{
    usuario: "usuario", modos: { 1: alterado ? "GASTOS" : "CONTAS", 2: "CONTAS" }, verificando: false,
    revisao: alterado ? 1 : 0, revisoesPorSitio: alterado ? { 1: 1 } : {}, revisoesCatalogos: {}, pendentes: [], errosPorSitio: {},
  }}><DetalheCategoriaDespesa categorias={categorias} inicio="2026-12-01" fim="2026-12-31" onClose={vi.fn()} /></PrivacidadeFinanceiraContexto.Provider>;

  const visao = render(tela(false));
  expect((await screen.findByRole("link", { name: /Ração avulsa do sítio B/ })).getAttribute("href")).toContain("/financeiro/contas/conta-a");
  visao.rerender(tela(true));
  expect(screen.queryByRole("link", { name: /Ração avulsa do sítio B/ })).toBeNull();
  expect(screen.getByText("Ração avulsa do sítio B")).toBeTruthy();
  await waitFor(() => expect(obterAnaliseCategorias).toHaveBeenCalledTimes(2));
});

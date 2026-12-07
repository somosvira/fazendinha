// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { definirModoAppParaTeste } from "../lib/modoApp";
import { PaginacaoTerrano, partesPaginacao, TAMANHOS_PAGINACAO } from "./PaginacaoTerrano";

const base = { rotulo: "Paginação", porPagina: 10, onPagina: () => {}, onPorPagina: () => {} };

describe("PaginacaoTerrano no app do celular", () => {
  afterEach(() => definirModoAppParaTeste(null));

  it("some numa lista de página única", () => {
    definirModoAppParaTeste(true);
    const { container } = render(<PaginacaoTerrano {...base} pagina={1} totalPaginas={1} total={2} />);
    expect(container.innerHTML).toBe("");
  });

  it("com várias páginas, mostra as setas sem o seletor de itens por página", () => {
    definirModoAppParaTeste(true);
    render(<PaginacaoTerrano {...base} pagina={1} totalPaginas={3} total={25} />);
    expect(screen.queryByLabelText("Próxima")).not.toBeNull();
    expect(screen.queryByLabelText("Itens por página")).toBeNull();
  });

  it("fora do app mantém o seletor de itens por página", () => {
    definirModoAppParaTeste(false);
    render(<PaginacaoTerrano {...base} pagina={1} totalPaginas={3} total={25} />);
    expect(screen.queryAllByLabelText("Itens por página").length).toBeGreaterThan(0);
  });
});

describe("partesPaginacao — regra única do sistema e do app", () => {
  const regra = (paginas: number, total: number, app: boolean, extra: Partial<Parameters<typeof partesPaginacao>[0]> = {}) =>
    partesPaginacao({ paginas, total, opcoesPorPagina: TAMANHOS_PAGINACAO, app, temSeletor: true, ...extra });

  it.each([false, true])("lista que cabe na menor página não mostra nada (app: %s)", (app) => {
    expect(regra(1, 0, app)).toBeNull();
    expect(regra(1, 2, app)).toBeNull();
    expect(regra(1, 10, app)).toBeNull();
  });

  it("no sistema, uma página maior que a menor mantém contagem e seletor para voltar ao tamanho menor", () => {
    expect(regra(1, 12, false)).toEqual({ resumo: true, controles: false, seletor: true });
    expect(regra(1, 12, false, { ocultarResumoPaginaUnica: true })).toEqual({ resumo: false, controles: false, seletor: true });
    expect(regra(1, 12, false, { temSeletor: false, ocultarResumoPaginaUnica: true })).toBeNull();
  });

  it("no app, só há paginação com outra página, e sem seletor", () => {
    expect(regra(1, 12, true)).toBeNull();
    expect(regra(3, 25, true)).toEqual({ resumo: true, controles: true, seletor: false });
  });

  it("no sistema, várias páginas mostram tudo", () => {
    expect(regra(3, 25, false)).toEqual({ resumo: true, controles: true, seletor: true });
  });
});

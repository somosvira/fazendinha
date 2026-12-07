// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { definirModoAppParaTeste } from "../lib/modoApp";
import { PaginacaoTerrano } from "./PaginacaoTerrano";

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

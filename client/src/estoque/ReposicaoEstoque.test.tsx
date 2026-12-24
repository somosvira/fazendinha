// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ReposicaoEstoque } from "./ReposicaoEstoque";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("no celular preserva os nomes acessíveis dos filtros e mantém o PDF inativo sem resultados", () => {
  vi.stubGlobal("innerWidth", 320);
  const onFiltro = vi.fn();
  render(<ReposicaoEstoque linhas={[]} filtro="todos" onFiltro={onFiltro} pagina={1} onPagina={vi.fn()}
    destinoDaLinha={() => "/estoque"} escopo="Sítio Boa Vista" carregando={false} erro={null}
    recarregar={vi.fn()} podeExportar />);

  expect(screen.getByRole("heading", { name: "Reposição" })).toBeTruthy();
  expect(screen.getByText("Sítio Boa Vista")).toBeTruthy();
  const pdf = screen.getByRole("button", { name: "Baixar PDF" });
  expect(pdf.textContent).toBe("PDF");
  expect(pdf.hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("radio", { name: "Todos 0 itens" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("radio", { name: "Repor agora 0 itens" })).toBeTruthy();
  const proximos = screen.getByRole("radio", { name: "Próximos do mínimo 0 itens" });
  expect(proximos.textContent).not.toContain("do mínimo");
  fireEvent.click(proximos);
  expect(onFiltro).toHaveBeenCalledWith("proximos");
});

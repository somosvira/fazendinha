// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PaginacaoSequencial } from "./PaginacaoSequencial";

afterEach(cleanup);

it("navega apenas nas direções disponíveis e conserva os controles durante a consulta", () => {
  const onPagina = vi.fn();
  const props = { onPagina, rotulo: "Paginação de registros" };
  const { rerender } = render(<PaginacaoSequencial {...props} pagina={1} temProxima />);
  const anterior = screen.getByRole("button", { name: "Anterior" });
  const proxima = screen.getByRole("button", { name: "Próxima" });
  expect(anterior.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(anterior);
  fireEvent.click(proxima);
  expect(onPagina.mock.calls).toEqual([[2]]);

  proxima.focus();
  rerender(<PaginacaoSequencial {...props} pagina={1} temProxima carregando />);
  expect(proxima.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(proxima);
  fireEvent.click(proxima);
  expect(onPagina).toHaveBeenCalledTimes(1);

  rerender(<PaginacaoSequencial {...props} pagina={2} temProxima={false} />);
  expect(screen.getByText("2").getAttribute("aria-current")).toBe("page");
  expect(proxima.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(proxima);
  fireEvent.click(anterior);
  expect(onPagina.mock.calls).toEqual([[2], [1]]);
});

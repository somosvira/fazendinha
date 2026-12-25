// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SeletorOpcoes } from "./SeletorOpcoes";

afterEach(cleanup);
it("preserva a seleção ativa, inclusive no filtro Todos de valor vazio", async () => {
  const onChange = vi.fn();
  const opcoes = [{ valor: "", texto: "Todos" }, { valor: "ATIVO", texto: "Ativos" }];
  const { rerender } = render(<SeletorOpcoes rotulo="Situação" opcoes={opcoes} valor="" onChange={onChange} />);
  const todos = screen.getByRole("button", { name: "Todos", pressed: true });
  const ativos = screen.getByRole("button", { name: "Ativos", pressed: false });
  fireEvent.click(todos);
  expect(onChange).not.toHaveBeenCalled();
  todos.focus();
  fireEvent.keyDown(todos, { key: "ArrowRight" });
  await waitFor(() => expect(document.activeElement).toBe(ativos));
  fireEvent.click(ativos);
  expect(onChange).toHaveBeenCalledWith("ATIVO");
  rerender(<SeletorOpcoes rotulo="Situação" opcoes={opcoes} valor="ATIVO" onChange={onChange} />);
  fireEvent.click(todos);
  expect(onChange).toHaveBeenLastCalledWith("");
});

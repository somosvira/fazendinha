// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SeletorProdutoRemoto } from "./SeletorProdutoRemoto";

afterEach(cleanup);
it("não confirma o produto anterior enquanto o novo valor é carregado", async () => {
  const a = { id: "a", nome: "Produto A" };
  const buscar = vi.fn(({ selecionadoId }: { busca: string; selecionadoId?: string }) => selecionadoId === "b" ? new Promise<{ itens: typeof a[]; total: number }>(() => {}) : Promise.resolve({ itens: [a], total: 1 }));
  const mudou = vi.fn();
  const { rerender } = render(<SeletorProdutoRemoto rotulo="Produto" valor="a" buscar={buscar} onChange={mudou} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Produto" }).textContent).toContain("Produto A"));
  rerender(<SeletorProdutoRemoto rotulo="Produto" valor="b" buscar={buscar} onChange={mudou} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
  expect(mudou).not.toHaveBeenCalled();
});
it("descarta o rascunho ao mudar o valor com diálogo aberto e permite outra escolha", async () => {
  const a = { id: "a", nome: "Produto A" }, c = { id: "c", nome: "Produto C" };
  const buscar = vi.fn(({ selecionadoId }: { busca: string; selecionadoId?: string }) => selecionadoId === "b" ? new Promise<{ itens: typeof a[]; total: number }>(() => {}) : Promise.resolve({ itens: selecionadoId ? [a] : [c], total: 1 }));
  const mudou = vi.fn();
  const props = { rotulo: "Produto", buscar, onChange: mudou, detalhe: (p: typeof a) => <span>Detalhe {p.nome}</span> };
  const { rerender } = render(<SeletorProdutoRemoto {...props} valor="a" />);
  await screen.findByText("Detalhe Produto A");
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  await screen.findByRole("radio", { name: "Produto C" });
  rerender(<SeletorProdutoRemoto {...props} valor="b" />);
  expect(screen.queryByText("Detalhe Produto A")).toBeNull();
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
  rerender(<SeletorProdutoRemoto {...props} valor="a" />);
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(await screen.findByRole("radio", { name: "Produto C" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
  expect(mudou).toHaveBeenCalledWith("c", c);
});

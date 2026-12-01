// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SeletorProdutoRemoto } from "./SeletorProdutoRemoto";

afterEach(cleanup);
it("mostra dados do candidato antes da confirmação e cancelar não altera o valor", async () => {
  const itens = [{ id: "a", nome: "Produto A", unidade: "ML", perfilSanitario: { viaPadrao: "IM", orientacaoUso: "Conferir embalagem" } }, { id: "b", nome: "Produto B", unidade: null, perfilSanitario: null }];
  const buscar = vi.fn(async () => ({ itens, total: 2 }));
  const mudou = vi.fn();
  const { rerender } = render(<SeletorProdutoRemoto rotulo="Produto" valor="" buscar={buscar} onChange={mudou} chaveEscopo={1} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Produto A" }));
  const dialogo = screen.getByRole("dialog");
  expect(within(screen.getByRole("region", { name: "Resumo do produto selecionado" })).getByText("ML")).toBeTruthy();
  expect(within(dialogo).getByText("IM")).toBeTruthy();
  expect(within(dialogo).getByText("Conferir embalagem")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Produto B" }));
  expect(within(dialogo).getAllByText("Não informado")).toHaveLength(3);
  expect(within(dialogo).queryByText("Conferir embalagem")).toBeNull();
  rerender(<SeletorProdutoRemoto rotulo="Produto" valor="" buscar={buscar} onChange={mudou} chaveEscopo={2} />);
  expect(within(dialogo).queryByText("Não informado")).toBeNull();
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(await screen.findByRole("radio", { name: "Produto B" }));
  expect(within(dialogo).getAllByText("Não informado")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(mudou).not.toHaveBeenCalled();
});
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

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "../Toast";
import type { CatalogoColunas } from "./aplicarColunas";
import { ColunasProvider } from "./ColunasProvider";
import { EditorColunas } from "./EditorColunas";

const api = vi.hoisted(() => ({ listarColunas: vi.fn(), salvarColunas: vi.fn(), restaurarColunas: vi.fn() }));
vi.mock("./api", () => api);

const catalogo: CatalogoColunas = {
  tabela: "rebanho.animais", nome: "Rebanho › Animais", fixa: "brinco", padrao: ["brinco", "categoria", "lote"],
  grupos: { brinco: "Identificação", categoria: "Identificação", idade: "Identificação", lote: "Localização", gmd: "Desempenho" },
};
const titulos = { brinco: "Brinco / nome", categoria: "Categoria", lote: "Lote", idade: "Idade", gmd: "GMD" };
const onFechar = vi.fn();

function abrir(props: Partial<Parameters<typeof EditorColunas>[0]> = {}) {
  return render(<ToastProvider><ColunasProvider><EditorColunas catalogo={catalogo} titulos={titulos} disponiveis={Object.keys(titulos)} atuais={["brinco", "categoria", "lote"]} salva={false} onFechar={onFechar} {...props} /></ColunasProvider></ToastProvider>);
}
const previa = () => within(screen.getByRole("list", { name: "Prévia do cabeçalho" })).getAllByRole("listitem").map(item => item.textContent);
const salvar = () => screen.getByRole("button", { name: "Salvar para a fazenda" }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  api.listarColunas.mockResolvedValue([]);
  api.salvarColunas.mockImplementation(async (tabela: string, colunas: string[]) => ({ tabela, colunas, alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" }));
  api.restaurarColunas.mockResolvedValue(undefined);
});
afterEach(cleanup);

it("abre com título, contexto e prévia na ordem atual", () => {
  abrir();
  expect(screen.getByRole("heading", { name: "Colunas da tabela" })).toBeTruthy();
  expect(screen.getByText("Rebanho › Animais · vale para toda a equipe da fazenda")).toBeTruthy();
  expect(previa()).toEqual(["Brinco / nome", "Categoria", "Lote"]);
  expect(salvar().disabled).toBe(true);
});

it("Pôr Idade adiciona ao fim e habilita Salvar", () => {
  abrir();
  fireEvent.click(screen.getByRole("button", { name: "Pôr Idade" }));
  expect(previa()).toEqual(["Brinco / nome", "Categoria", "Lote", "Idade"]);
  expect(salvar().disabled).toBe(false);
});

it("coluna fixa não pode ser tirada", () => {
  abrir();
  expect(screen.queryByRole("button", { name: "Tirar Brinco / nome" })).toBeNull();
  expect(screen.getByText("Sempre visível")).toBeTruthy();
});

it("Tirar Categoria leva para Disponíveis", () => {
  abrir();
  fireEvent.click(screen.getByRole("button", { name: "Tirar Categoria" }));
  expect(previa()).toEqual(["Brinco / nome", "Lote"]);
  expect(screen.getByRole("button", { name: "Pôr Categoria" })).toBeTruthy();
});

it("Descer Categoria troca a ordem na prévia", () => {
  abrir();
  fireEvent.click(screen.getByRole("button", { name: "Descer Categoria" }));
  expect(previa()).toEqual(["Brinco / nome", "Lote", "Categoria"]);
});

it("Salvar grava para a fazenda e fecha", async () => {
  abrir();
  fireEvent.click(screen.getByRole("button", { name: "Pôr Idade" }));
  fireEvent.click(salvar());
  await waitFor(() => expect(onFechar).toHaveBeenCalled());
  expect(api.salvarColunas).toHaveBeenCalledWith("rebanho.animais", ["brinco", "categoria", "lote", "idade"]);
  expect(screen.getByText("Colunas salvas para a fazenda")).toBeTruthy();
});

it("erro ao salvar mostra a mensagem e mantém aberto", async () => {
  api.salvarColunas.mockRejectedValue(new Error("sem permissão"));
  abrir();
  fireEvent.click(screen.getByRole("button", { name: "Pôr Idade" }));
  fireEvent.click(salvar());
  expect((await screen.findByRole("alert")).textContent).toBe("sem permissão");
  expect(onFechar).not.toHaveBeenCalled();
});

it("busca filtra Disponíveis", () => {
  abrir();
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar coluna" }), { target: { value: "ida" } });
  expect(screen.getByRole("button", { name: "Pôr Idade" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Pôr GMD" })).toBeNull();
});

it("Restaurar padrão só aparece com escolha salva e apaga a escolha", async () => {
  abrir();
  expect(screen.queryByRole("button", { name: "Restaurar padrão" })).toBeNull();
  cleanup();
  abrir({ salva: true });
  fireEvent.click(screen.getByRole("button", { name: "Restaurar padrão" }));
  await waitFor(() => expect(onFechar).toHaveBeenCalled());
  expect(api.restaurarColunas).toHaveBeenCalledWith("rebanho.animais");
});

it("arrastar pela alça leva a coluna para onde o ponteiro solta", () => {
  abrir();
  const itens = screen.getAllByRole("listitem").filter(li => li.classList.contains("editor-colunas-item") && li.closest(".editor-colunas-lista")?.parentElement?.getAttribute("aria-labelledby") === "editor-colunas-na-tabela");
  itens.forEach((li, i) => { li.getBoundingClientRect = () => ({ top: i * 50, height: 48, bottom: i * 50 + 48, left: 0, right: 300, width: 300, x: 0, y: i * 50, toJSON: () => ({}) }); });
  const alca = itens[2].querySelector(".editor-colunas-alca")!;
  fireEvent.pointerDown(alca, { pointerId: 1, clientY: 120 });
  fireEvent.pointerMove(alca, { pointerId: 1, clientY: 60 });
  fireEvent.pointerUp(alca, { pointerId: 1 });
  expect(previa()).toEqual(["Brinco / nome", "Lote", "Categoria"]);
});

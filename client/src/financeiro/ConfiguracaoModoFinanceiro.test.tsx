// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { atualizarConfiguracaoGastos, obterConfiguracaoGastos } from "./novo-api";
import { ConfiguracaoModoFinanceiro } from "./ConfiguracaoModoFinanceiro";
import { alterarControle } from "../lib/controles.fixture";

vi.mock("./novo-api", () => ({ atualizarConfiguracaoGastos: vi.fn(), obterConfiguracaoGastos: vi.fn() }));
vi.mock("../api/propriedades", () => ({
  usePropriedades: () => ({ data: [{ id: 14, nome: "Boa Esperança" }, { id: 25, nome: "Vale Verde" }], loading: false }),
}));

beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); vi.clearAllMocks(); });
afterEach(cleanup);

it("espera a seleção do sítio no consolidado e salva os nomes apenas na propriedade escolhida", async () => {
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: ["Sicredi"] });
  vi.mocked(atualizarConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: ["Banco do Brasil"] });
  const onSalvo = vi.fn();
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={onSalvo} />);
  expect(obterConfiguracaoGastos).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Salvar configuração" })).toBeNull();
  await alterarControle(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "25" } });
  const campo = await screen.findByRole("textbox", { name: /Bancos usados pelo sítio/ });
  fireEvent.click(screen.getByRole("button", { name: "Remover Sicredi" }));
  fireEvent.change(campo, { target: { value: "Banco do Brasil" } });
  expect(screen.getByRole("button", { name: "Remover Banco do Brasil" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  expect(obterConfiguracaoGastos).toHaveBeenCalledWith(25, expect.any(AbortSignal));
  expect(atualizarConfiguracaoGastos).toHaveBeenCalledWith({ modo: "GASTOS", bancos: ["Banco do Brasil"] }, 25);
});

it("atualiza a etiqueta durante a digitação, aceita Enter e Adicionar e remove pelo nome", async () => {
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: ["Sicoob"] });
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={vi.fn()} />);
  await alterarControle(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "14" } });
  const campo = await screen.findByRole<HTMLInputElement>("textbox", { name: /Bancos usados pelo sítio/ });
  fireEvent.change(campo, { target: { value: "Banco" } });
  fireEvent.change(campo, { target: { value: "Banco do Brasil" } });
  expect(screen.queryByRole("button", { name: "Remover Banco" })).toBeNull();
  fireEvent.keyDown(campo, { key: "Enter" });
  expect(campo.value).toBe("");
  expect(screen.getByRole("button", { name: "Remover Banco do Brasil" })).toBeTruthy();
  expect(atualizarConfiguracaoGastos).not.toHaveBeenCalled();
  fireEvent.change(campo, { target: { value: "  banco  do BRASIL  " } });
  expect(screen.getByText("Esse banco já está na lista.")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Salvar configuração" }).disabled).toBe(true);
  fireEvent.change(campo, { target: { value: "Sicredi" } });
  fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
  expect(campo.value).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Remover Banco do Brasil" }));
  expect(screen.getByRole("button", { name: "Remover Sicredi" })).toBeTruthy();
  fireEvent.change(campo, { target: { value: "Caixa" } });
  fireEvent.click(screen.getByRole("button", { name: "Remover Caixa" }));
  expect(campo.value).toBe("");
  expect(document.activeElement).toBe(campo);
});

it("permite salvar a lista vazia após remover o último nome", async () => {
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: ["Sicredi"] });
  vi.mocked(atualizarConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: [] });
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={vi.fn()} />);
  await alterarControle(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "25" } });
  fireEvent.click(await screen.findByRole("button", { name: "Remover Sicredi" }));
  fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
  await screen.findByText("Configuração salva para Vale Verde.");
  expect(atualizarConfiguracaoGastos).toHaveBeenCalledWith({ modo: "GASTOS", bancos: [] }, 25);
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError, atualizarConfiguracaoGastos, obterConfiguracaoGastos } from "./novo-api";
import { ConfiguracaoModoFinanceiro } from "./ConfiguracaoModoFinanceiro";
import { ToastProvider } from "../components/Toast";
import { alterarControle } from "../lib/controles.fixture";

vi.mock("./novo-api", async importar => ({ ...await importar<typeof import("./novo-api")>(), atualizarConfiguracaoGastos: vi.fn(), obterConfiguracaoGastos: vi.fn() }));
vi.mock("../api/propriedades", () => ({
  usePropriedades: () => ({ data: [{ id: 14, nome: "Boa Esperança" }, { id: 25, nome: "Vale Verde" }], loading: false }),
}));

const estoque = vi.hoisted(() => ({ modo: "POR_SITIO" as "POR_SITIO" | "UNICO" }));
vi.mock("../estoque/useConfiguracaoEstoque", () => ({
  useConfiguracaoEstoque: () => ({ dados: { modo: estoque.modo, versao: "1", impedimentos: [] }, recarregar: vi.fn() }),
}));

beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); vi.clearAllMocks(); estoque.modo = "POR_SITIO"; });
afterEach(cleanup);

it("espera a seleção do sítio no consolidado e salva os nomes apenas na propriedade escolhida", async () => {
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: ["Sicredi"] });
  vi.mocked(atualizarConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: ["Banco do Brasil"] });
  const onSalvo = vi.fn();
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={onSalvo} />, { wrapper: ToastProvider });
  expect(obterConfiguracaoGastos).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Salvar configuração" })).toBeNull();
  await alterarControle(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "25" } });
  const modo = await screen.findByRole("combobox", { name: "Modo de operação" });
  fireEvent.click(modo);
  const opcoes = within(await screen.findByRole("listbox"));
  expect(opcoes.getAllByRole("option")).toHaveLength(2);
  expect(opcoes.queryByRole("searchbox")).toBeNull();
  fireEvent.click(opcoes.getByRole("option", { name: "Gastos" }));
  const campo = await screen.findByRole("textbox", { name: /Bancos usados pelo sítio/ });
  fireEvent.click(screen.getByRole("button", { name: "Remover Sicredi" }));
  fireEvent.change(campo, { target: { value: "Banco do Brasil" } });
  expect(screen.getByRole("button", { name: "Remover Banco do Brasil" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  expect(obterConfiguracaoGastos).toHaveBeenCalledWith(25, expect.any(AbortSignal));
  expect(atualizarConfiguracaoGastos).toHaveBeenCalledWith({ versaoEsperada: "v1", modo: "GASTOS", bancos: ["Banco do Brasil"] }, 25);
});

it("atualiza a etiqueta durante a digitação, aceita Enter e Adicionar e remove pelo nome", async () => {
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: ["Sicoob"] });
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={vi.fn()} />, { wrapper: ToastProvider });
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
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: ["Sicredi"] });
  vi.mocked(atualizarConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: [] });
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={vi.fn()} />, { wrapper: ToastProvider });
  await alterarControle(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "25" } });
  fireEvent.click(await screen.findByRole("button", { name: "Remover Sicredi" }));
  fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
  await within(screen.getByRole("region", { name: "Notificações" })).findByText("Configuração salva para Vale Verde.");
  expect(atualizarConfiguracaoGastos).toHaveBeenCalledWith({ versaoEsperada: "v1", modo: "GASTOS", bancos: [] }, 25);
});

it("preserva a edição em conflito e exige comparação antes de salvar sobre a versão atual", async () => {
  const inicial = { modo: "GASTOS" as const, bancos: ["Sicredi"], versao: "v1" };
  const atual = { ...inicial, bancos: ["Sicredi", "Caixa"], versao: "v2" };
  vi.mocked(obterConfiguracaoGastos).mockResolvedValueOnce(inicial).mockResolvedValueOnce(atual);
  vi.mocked(atualizarConfiguracaoGastos).mockRejectedValueOnce(new ApiError("A configuração mudou.", 409))
    .mockResolvedValueOnce({ ...atual, bancos: ["Sicredi", "Inter"], versao: "v3" });
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={vi.fn()} />, { wrapper: ToastProvider });
  await alterarControle(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "25" } });
  const campo = await screen.findByRole<HTMLInputElement>("textbox", { name: /Bancos usados pelo sítio/ });
  const salvar = screen.getByRole<HTMLButtonElement>("button", { name: "Salvar configuração" });
  expect(salvar.disabled).toBe(true);
  fireEvent.change(campo, { target: { value: "Inter" } });
  fireEvent.click(salvar);
  const comparar = await screen.findByRole("button", { name: "Comparar com a configuração salva" });
  expect(campo.value).toBe("Inter");
  expect(salvar.disabled).toBe(true);
  fireEvent.click(comparar);
  await screen.findByText("Gastos · Sicredi, Caixa");
  expect(campo.value).toBe("Inter");
  fireEvent.click(screen.getByRole("button", { name: "Salvar minha edição" }));
  await within(screen.getByRole("region", { name: "Notificações" })).findByText("Configuração salva para Vale Verde.");
  expect(atualizarConfiguracaoGastos).toHaveBeenLastCalledWith({ modo: "GASTOS", bancos: ["Sicredi", "Inter"], versaoEsperada: "v2" }, 25);
});

it("com estoque único fixa o modo Gastos na fazenda, sem pedir sítio, e salva em todos", async () => {
  estoque.modo = "UNICO";
  vi.mocked(obterConfiguracaoGastos).mockImplementation(async (id) => id === 14
    ? { versao: "a", modo: "CONTAS", bancos: [] }
    : { versao: "b", modo: "GASTOS", bancos: ["Sicredi"] });
  vi.mocked(atualizarConfiguracaoGastos).mockResolvedValue({ versao: "c", modo: "CONTAS", bancos: [] });
  const onSalvo = vi.fn();
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={onSalvo} />, { wrapper: ToastProvider });
  expect(screen.getByRole("heading", { name: "Modo de operação da fazenda" })).toBeTruthy();
  expect(screen.queryByRole("combobox", { name: "Sítio" })).toBeNull();
  const atual = await screen.findByRole("list", { name: "Modo atual de cada sítio" });
  expect(within(atual).getByText("Vale Verde").parentElement?.textContent).toContain("Gastos");
  const modo = await screen.findByRole("combobox", { name: "Modo de operação" });
  expect(modo.hasAttribute("disabled") || modo.getAttribute("aria-disabled") === "true" || modo.hasAttribute("data-disabled")).toBe(true);
  expect(modo.textContent).toContain("Gastos");
  expect(screen.getByTestId("modo-gastos-estoque-unico").textContent).toBe("O estoque único usa o modo Gastos em todos os sítios.");
  fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  expect(atualizarConfiguracaoGastos).toHaveBeenCalledWith(expect.objectContaining({ modo: "GASTOS", versaoEsperada: "a" }), 14);
  expect(atualizarConfiguracaoGastos).toHaveBeenCalledWith(expect.objectContaining({ modo: "GASTOS", versaoEsperada: "b" }), 25);
});

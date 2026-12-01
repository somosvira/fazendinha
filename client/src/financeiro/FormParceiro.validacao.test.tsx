// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormParceiro } from "./FormParceiro";
import { ApiError, atualizarParceiro, criarParceiro, type Parceiro } from "./novo-api";
vi.mock("./novo-api", async (importOriginal) => ({ ...await importOriginal<typeof import("./novo-api")>(), criarParceiro: vi.fn(), atualizarParceiro: vi.fn() }));
const rolar = vi.fn();
const rolagemOriginal = HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = rolar;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => setTimeout(() => fn(0), 0));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); HTMLElement.prototype.scrollIntoView = rolagemOriginal; });
const abrir = () => render(<FormParceiro parceiro={null} aberto onSalvo={vi.fn()} onFechar={vi.fn()} />);
function escolherPapel(papel: string) {
  fireEvent.click(screen.getByRole("button", { name: "Papéis do parceiro" }));
  fireEvent.click(screen.getByRole("option", { name: papel }));
  fireEvent.keyDown(screen.getByPlaceholderText("Buscar papel…"), { key: "Escape" });
}
it("mostra a validação no rodapé e leva foco ao primeiro campo, sem enviar", async () => {
  abrir();
  fireEvent.click(screen.getByRole("button", { name: "Criar parceiro" }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Nome / razão social" })));
  await waitFor(() => expect(rolar).toHaveBeenCalled());
  expect(document.querySelector('[data-slot="dialog-footer"] [role="alert"]')?.textContent).toBeTruthy();
  expect(criarParceiro).not.toHaveBeenCalled();
});
it("preserva dados e aponta CPF/CNPJ quando a API recusa duplicidade", async () => {
  vi.mocked(criarParceiro).mockRejectedValue(new ApiError("Já existe um parceiro com este CPF/CNPJ", 409, "CONFLITO", "documento"));
  abrir();
  fireEvent.change(screen.getByRole("textbox", { name: "Nome / razão social" }), { target: { value: "Cliente teste" } });
  fireEvent.change(screen.getByRole("textbox", { name: "CPF/CNPJ" }), { target: { value: "12345678901" } });
  escolherPapel("Cliente");
  fireEvent.click(screen.getByRole("button", { name: "Criar parceiro" }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "CPF/CNPJ" })));
  expect(document.querySelector('[data-slot="dialog-footer"] [role="alert"]')?.textContent).toBe("Já existe um parceiro com este CPF/CNPJ");
  expect((screen.getByRole("textbox", { name: "Nome / razão social" }) as HTMLInputElement).value).toBe("Cliente teste");
  expect(rolar).toHaveBeenCalled();
});
it("abre endereço recolhido e focaliza o CEP inválido", async () => {
  abrir();
  fireEvent.change(screen.getByRole("textbox", { name: "Nome / razão social" }), { target: { value: "Cliente teste" } });
  escolherPapel("Cliente");
  fireEvent.click(screen.getByRole("switch", { name: "Informar endereço" }));
  fireEvent.change(screen.getByRole("combobox", { name: "CEP" }), { target: { value: "123" } });
  fireEvent.click(screen.getByRole("switch", { name: "Informar endereço" }));
  fireEvent.click(screen.getByRole("button", { name: "Criar parceiro" }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "CEP" })));
  expect(document.querySelector('[data-slot="dialog-footer"] [role="alert"]')?.textContent).toBe("Informe um CEP com 8 dígitos");
  expect(criarParceiro).not.toHaveBeenCalled();
});

it("aplica sugestão sem apagar campos que não vieram nela", async () => {
  vi.spyOn(await import("./novo-api"), "buscarCep").mockResolvedValue({ origem: "viacep", sugestoes: [{ cep: "01001000", cidade: "São Paulo", uf: "SP" }] });
  abrir();
  fireEvent.click(screen.getByRole("switch", { name: "Informar endereço" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Logradouro" }), { target: { value: "Rua existente" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Número" }), { target: { value: "42" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Complemento" }), { target: { value: "Fundos" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Referência" }), { target: { value: "Igreja" } });
  fireEvent.change(screen.getByRole("combobox", { name: "CEP" }), { target: { value: "01001000" } });
  fireEvent.click(await screen.findByRole("option"));
  expect((screen.getByRole("textbox", { name: "Logradouro" }) as HTMLInputElement).value).toBe("Rua existente");
  expect((screen.getByRole("textbox", { name: "Número" }) as HTMLInputElement).value).toBe("42");
  expect((screen.getByRole("textbox", { name: "Complemento" }) as HTMLInputElement).value).toBe("Fundos");
  expect((screen.getByRole("textbox", { name: "Referência" }) as HTMLInputElement).value).toBe("Igreja");
  expect((screen.getByRole("textbox", { name: "Cidade" }) as HTMLInputElement).value).toBe("São Paulo");
});

it("recolhe as sugestões no primeiro Escape e só depois confirma a saída", async () => {
  vi.spyOn(await import("./novo-api"), "buscarCep").mockResolvedValue({ origem: "viacep", sugestoes: [{ cep: "01001000", cidade: "São Paulo", uf: "SP" }] });
  const onFechar = vi.fn();
  render(<FormParceiro parceiro={null} aberto onSalvo={vi.fn()} onFechar={onFechar} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Nome / razão social" }), { target: { value: "Cliente teste" } });
  fireEvent.click(screen.getByRole("switch", { name: "Informar endereço" }));
  const campo = screen.getByRole("combobox", { name: "CEP" });
  campo.focus();
  fireEvent.change(campo, { target: { value: "01001000" } });
  await screen.findByRole("option");
  fireEvent.keyDown(campo, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("listbox", { name: "Sugestões de CEP" })).toBeNull());
  expect(screen.queryByText("Descartar alterações?")).toBeNull();
  expect(document.activeElement).toBe(campo);
  expect((campo as HTMLInputElement).value).toBe("01001000");
  expect((screen.getByRole("textbox", { name: "Nome / razão social" }) as HTMLInputElement).value).toBe("Cliente teste");
  expect(onFechar).not.toHaveBeenCalled();
  fireEvent.keyDown(campo, { key: "Escape" });
  expect(await screen.findByText("Descartar alterações?")).toBeTruthy();
  expect(onFechar).not.toHaveBeenCalled();
});

it("protege o endereço preenchido pela sugestão sem digitação e permite salvá-lo", async () => {
  const parceiro: Parceiro = { id: "p1", nome: "Cliente teste", tipo: "CLIENTE", documento: null, telefone: null, email: null, ativo: true, referencias: 0, cep: "01001000" };
  vi.spyOn(await import("./novo-api"), "buscarCep").mockResolvedValue({ origem: "viacep", sugestoes: [{ cep: "01001000", logradouro: "Praça da Sé", cidade: "São Paulo", uf: "SP" }] });
  vi.mocked(atualizarParceiro).mockResolvedValue(parceiro);
  const onFechar = vi.fn();
  const onSalvo = vi.fn();
  render(<FormParceiro parceiro={parceiro} aberto onSalvo={onSalvo} onFechar={onFechar} />);
  const campo = screen.getByRole("combobox", { name: "CEP" });
  campo.focus();
  await screen.findByRole("option");
  fireEvent.keyDown(campo, { key: "Enter" });
  expect((screen.getByRole("textbox", { name: "Logradouro" }) as HTMLInputElement).value).toBe("Praça da Sé");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(await screen.findByText("Descartar alterações?")).toBeTruthy();
  expect(onFechar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
  expect((screen.getByRole("textbox", { name: "Logradouro" }) as HTMLInputElement).value).toBe("Praça da Sé");
  fireEvent.click(screen.getByRole("button", { name: "Salvar parceiro" }));
  await waitFor(() => expect(atualizarParceiro).toHaveBeenCalledWith("p1", expect.objectContaining({ logradouro: "Praça da Sé", cidade: "São Paulo", uf: "SP" })));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
});

it("não pede descarte quando a sugestão mantém o endereço original", async () => {
  const parceiro: Parceiro = { id: "p1", nome: "Cliente teste", tipo: "CLIENTE", documento: null, telefone: null, email: null, ativo: true, referencias: 0, cep: "01001000", cidade: "São Paulo", uf: "SP" };
  vi.spyOn(await import("./novo-api"), "buscarCep").mockResolvedValue({ origem: "viacep", sugestoes: [{ cep: "01001000", cidade: "São Paulo", uf: "SP" }] });
  const onFechar = vi.fn();
  render(<FormParceiro parceiro={parceiro} aberto onSalvo={vi.fn()} onFechar={onFechar} />);
  const campo = screen.getByRole("combobox", { name: "CEP" });
  campo.focus();
  await screen.findByRole("option");
  fireEvent.keyDown(campo, { key: "Enter" });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(onFechar).toHaveBeenCalledOnce();
  expect(screen.queryByText("Descartar alterações?")).toBeNull();
});

it("recolher o endereço preserva os dados e não marca o formulário como alterado por si só", () => {
  const parceiro: Parceiro = { id: "p1", nome: "Cliente teste", tipo: "CLIENTE", documento: null, telefone: null, email: null, ativo: true, referencias: 0, logradouro: "Rua existente" };
  const onFechar = vi.fn();
  render(<FormParceiro parceiro={parceiro} aberto onSalvo={vi.fn()} onFechar={onFechar} />);
  const exibirEndereco = screen.getByRole("switch", { name: "Informar endereço" });
  fireEvent.click(exibirEndereco);
  expect(screen.queryByRole("combobox", { name: "CEP" })).toBeNull();
  fireEvent.click(exibirEndereco);
  expect((screen.getByRole("textbox", { name: "Logradouro" }) as HTMLInputElement).value).toBe("Rua existente");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(onFechar).toHaveBeenCalledOnce();
});

it("protege alterações feitas apenas pelo multisseletor", async () => {
  const onFechar = vi.fn();
  render(<FormParceiro parceiro={null} aberto onSalvo={vi.fn()} onFechar={onFechar} />);
  escolherPapel("Cliente");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(await screen.findByText("Descartar alterações?")).toBeTruthy();
  expect(onFechar).not.toHaveBeenCalled();
});

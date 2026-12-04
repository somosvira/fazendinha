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
  vi.mocked(atualizarConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: ["Banco do Brasil", "Sicredi"] });
  const onSalvo = vi.fn();
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={onSalvo} />);
  expect(obterConfiguracaoGastos).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Salvar configuração" })).toBeNull();
  await alterarControle(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "25" } });
  fireEvent.change(await screen.findByLabelText("Bancos de referência"), { target: { value: "Banco do Brasil, Sicredi" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  expect(obterConfiguracaoGastos).toHaveBeenCalledWith(25, expect.any(AbortSignal));
  expect(atualizarConfiguracaoGastos).toHaveBeenCalledWith({ modo: "GASTOS", bancos: ["Banco do Brasil", "Sicredi"] }, 25);
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { obterConfiguracaoPrevisaoParto, salvarConfiguracaoPrevisaoParto } from "./api";
import { ConfiguracaoPrevisaoParto } from "./ConfiguracaoPrevisaoParto";

vi.mock("./api", () => ({
  obterConfiguracaoPrevisaoParto: vi.fn().mockResolvedValue({ duracaoGestacaoDias: 283, idadeEmbriaoReferenciaDias: 7 }),
  salvarConfiguracaoPrevisaoParto: vi.fn().mockResolvedValue({ duracaoGestacaoDias: 280, idadeEmbriaoReferenciaDias: 8 }),
}));

const duracao = "Prazo após a transferência de embrião (dias)";
const idade = "Idade de referência do embrião na transferência (dias)";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("salva os parâmetros no sítio consultado", async () => {
  render(<ConfiguracaoPrevisaoParto propriedadeId={5} podeLancar />);
  const campo = await screen.findByRole("spinbutton", { name: duracao });
  expect(campo).toHaveProperty("value", "276");
  expect(screen.getByRole("spinbutton", { name: idade })).toHaveProperty("value", "7");
  expect(obterConfiguracaoPrevisaoParto).toHaveBeenCalledWith(5, expect.anything());
  fireEvent.change(campo, { target: { value: "" } });
  expect(screen.getByRole("spinbutton", { name: duracao })).toBe(campo);
  fireEvent.change(campo, { target: { value: "272" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: idade }), { target: { value: "8" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar parâmetros" }));
  await waitFor(() => expect(salvarConfiguracaoPrevisaoParto).toHaveBeenCalledWith(
    5, { duracaoGestacaoDias: 280, idadeEmbriaoReferenciaDias: 8 },
  ));
  expect(await screen.findByText("Parâmetros salvos.")).toBeTruthy();
});

it("mantém o formulário em leitura quando o perfil não pode lançar", async () => {
  render(<ConfiguracaoPrevisaoParto propriedadeId={7} podeLancar={false} />);
  const campo = await screen.findByRole("spinbutton", { name: duracao });
  expect(campo.matches(":disabled")).toBe(true);
  expect(screen.queryByRole("button", { name: "Salvar parâmetros" })).toBeNull();
  expect(salvarConfiguracaoPrevisaoParto).not.toHaveBeenCalled();
});

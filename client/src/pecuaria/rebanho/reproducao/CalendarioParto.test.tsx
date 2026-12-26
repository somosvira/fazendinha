// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PlanilhaPartoColetivo } from "./ModalPartoManejo";

vi.mock("./maternidade-api", async importar => ({
  ...(await importar<typeof import("./maternidade-api")>()),
  consultarContextoParto: async () => ({ situacao: "DESCONHECIDA", tentativas: [] }),
  listarPartosDeclarados: async () => [],
}));
vi.mock("../api", async importar => ({ ...(await importar<typeof import("../api")>()), listarLotes: async () => [] }));
vi.mock("../../../api/propriedadesConhecidas", () => ({ usePropriedadesConhecidas: () => [] }));
vi.mock("../components/CampoResponsavel", async importar => ({ ...(await importar<typeof import("../components/CampoResponsavel")>()), CampoResponsavel: () => null }));
vi.mock("../bezerreiro/useSugestaoBezerreiro", () => ({ useSugestaoBezerreiro: () => ({ perfis: [], carregando: false, erro: "" }), AjudaDestinoBezerreiro: () => null }));
vi.mock("../../../lib/hoje", async importar => ({ ...(await importar<typeof import("../../../lib/hoje")>()), getHojeISO: () => "2026-12-19" }));

afterEach(cleanup);

async function datas() {
  const animais = [{ animalId: "a", brinco: "A-01" }, { animalId: "b", brinco: "B-02" }];
  await act(async () => { render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>); });
  return screen.getAllByLabelText("Data desta matriz");
}

it("Enter abre no dia da matriz, Escape volta ao campo e a seta continua navegando entre linhas", async () => {
  const [primeira, segunda] = await datas();
  act(() => primeira.focus());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fireEvent.keyDown(primeira, { key: "Enter" })).toBe(false);
  const dia = await screen.findByRole("button", { name: "19 de dezembro de 2026" });
  expect(document.activeElement).toBe(dia);
  fireEvent.keyDown(dia, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(primeira);
  fireEvent.keyDown(primeira, { key: "ArrowDown" });
  expect(document.activeElement).toBe(segunda);
  fireEvent.keyDown(segunda, { key: "Enter", shiftKey: true });
  expect(document.activeElement).toBe(primeira);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("uma data incompleta gera pendência e Limpar recupera a data comum", async () => {
  const [primeira] = await datas();
  fireEvent.change(primeira, { target: { value: "12/1" } });
  expect(primeira).toHaveProperty("value", "12/1");
  expect(screen.getByRole("button", { name: "Pendência de A-01" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
  expect(primeira).toHaveProperty("value", "19/12/2026");
  expect(primeira).toHaveProperty("validity", expect.objectContaining({ valid: true }));
  expect(screen.queryByRole("button", { name: "Pendência de A-01" })).toBeNull();
});

it("abre na área livre da célula e permite colar duas datas sem alterar a data comum", async () => {
  const [primeira, segunda] = await datas();
  fireEvent.click(primeira.closest("td")!);
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(document.activeElement).toBe(primeira);
  await act(async () => {
    fireEvent.paste(primeira, { clipboardData: { getData: () => "17/12/2026\n18/12/2026" } });
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(primeira).toHaveProperty("value", "17/12/2026");
  expect(segunda).toHaveProperty("value", "18/12/2026");
  expect(screen.getByLabelText("Data comum")).toHaveProperty("value", "19/12/2026");
  fireEvent.mouseDown(segunda, { shiftKey: true });
  fireEvent.click(segunda, { shiftKey: true });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("2 células selecionadas")).toBeTruthy();
});

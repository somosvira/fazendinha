// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RebanhoContent } from "./RebanhoContent";

const carregou = vi.hoisted(() => vi.fn());
vi.mock("./telas/VisaoGeral", () => ({ VisaoGeral: () => null }));
vi.mock("./telas/ListaAnimais", () => ({
  ListaAnimais: ({ onNovoAnimal }: { onNovoAnimal: () => void }) => <>
    <input aria-label="Busca da lista" />
    <button onClick={onNovoAnimal}>Novo animal</button>
  </>,
}));
vi.mock("./telas/NovoAnimal", () => {
  carregou("cadastro");
  return { NovoAnimal: () => <div role="dialog">Cadastro</div> };
});
vi.mock("./telas/DetalheAnimal", () => {
  carregou("ficha");
  return { DetalheAnimal: ({ id, podeLancar }: { id: string; podeLancar: boolean }) =>
    <p>{id} · {podeLancar ? "Edição" : "Consulta"}</p> };
});
afterEach(() => { cleanup(); history.replaceState(null, "", "/"); });

it("abre o cadastro sob demanda sem desmontar a consulta que lhe deu origem", async () => {
  history.replaceState(null, "", "/pecuaria/rebanho/animais?pagina=3");
  render(<RebanhoContent />);
  expect(carregou).not.toHaveBeenCalledWith("cadastro");
  const busca = screen.getByLabelText("Busca da lista");
  fireEvent.change(busca, { target: { value: "Mimosa" } });
  fireEvent.click(screen.getByRole("button", { name: "Novo animal" }));
  expect(screen.getByRole("status", { name: "Carregando cadastro do animal" })).toBeTruthy();
  expect(screen.getByLabelText("Busca da lista")).toBe(busca);
  expect(await screen.findByRole("dialog")).toBeTruthy();
  expect(screen.getByLabelText("Busca da lista")).toHaveProperty("value", "Mimosa");
  expect(carregou).toHaveBeenCalledWith("cadastro");
});

it("só carrega a ficha ao navegar e mantém consulta sem permissão de edição", async () => {
  history.replaceState(null, "", "/pecuaria/rebanho/animais");
  render(<RebanhoContent podeLancar={false} />);
  expect(carregou).not.toHaveBeenCalledWith("ficha");
  const id = "00000000-0000-4000-8000-000000000001";
  history.pushState(null, "", "/pecuaria/rebanho/animais/" + id + "#reproducao");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("status", { name: "Carregando rebanho" })).toBeTruthy();
  expect(await screen.findByText(id + " · Consulta")).toBeTruthy();
  expect(location.hash).toBe("#reproducao");
});

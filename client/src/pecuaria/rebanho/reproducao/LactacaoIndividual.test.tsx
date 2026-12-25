// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { obterReproducao, type PainelReprodutivo } from "./api";
import { LactacaoIndividual, type LactacaoIndividualProps } from "./LactacaoIndividual";

vi.mock("./api", () => ({ obterReproducao: vi.fn() }));
vi.mock("./AcoesReprodutivas", () => ({
  AcoesReprodutivas: ({ painel }: { painel: PainelReprodutivo }) => <button>Secar {painel.animais[0].brinco}</button>,
}));
const painel = (brinco: string) => ({ animais: [{ brinco }] }) as PainelReprodutivo;
const props: LactacaoIndividualProps = {
  animalId: "matriz", propriedadeId: 2, podeLancar: true,
  renderFicha: (_, aviso) => <>{aviso}</>,
};
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("descarta o estado consolidado ao trocar só o sítio de consulta", async () => {
  vi.mocked(obterReproducao).mockResolvedValueOnce(painel("antiga")).mockImplementationOnce(() => new Promise(() => {}));
  const { rerender } = render(<LactacaoIndividual {...props} propriedadeConsulta={null}/>);
  await screen.findByText("Secar antiga");
  rerender(<LactacaoIndividual {...props} propriedadeConsulta={2}/>);
  expect(obterReproducao).toHaveBeenLastCalledWith("matriz", 2);
  expect(screen.queryByText("Secar antiga")).toBeNull();
  expect(screen.getByLabelText("Carregando lactação")).toBeTruthy();
});

it("uma falha ao atualizar não deixa ações da lactação anterior disponíveis e permite repetir", async () => {
  vi.mocked(obterReproducao).mockResolvedValueOnce(painel("antiga"))
    .mockRejectedValueOnce(new Error("Consulta de lactação indisponível")).mockResolvedValueOnce(painel("atual"));
  const { rerender } = render(<LactacaoIndividual {...props}/>);
  await screen.findByText("Secar antiga");
  rerender(<LactacaoIndividual {...props} recarregarToken={1}/>);
  await screen.findByText("Consulta de lactação indisponível");
  expect(screen.queryByText("Secar antiga")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tentar carregar lactação novamente" }));
  await screen.findByText("Secar atual");
});

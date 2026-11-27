// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RegistrarPartoConferido } from "./RegistrarPartoConferido";
import {
  consultarContextoParto,
  listarPartosDeclarados,
} from "./maternidade-api";
import { registrarParto } from "./api";

vi.mock("./maternidade-api", () => ({
  consultarContextoParto: vi.fn(),
  listarPartosDeclarados: vi.fn(),
}));
vi.mock("./api", async (importar) => ({
  ...(await importar<typeof import("./api")>()),
  registrarParto: vi.fn(),
}));
vi.mock("./FormReproducao", () => ({
  FormReproducao: ({
    conteudoExtra,
    onRegistrar,
  }: {
    conteudoExtra: React.ReactNode;
    onRegistrar: typeof registrarParto;
  }) => (
    <div>
      <h2>Parto e pós-parto</h2>
      {conteudoExtra}
      <button
        onClick={() =>
          void onRegistrar({
            animalId: "receptora",
            propriedadeId: 1,
            data: "2026-11-27",
            chave: "parto",
            crias: [],
          })
        }
      >
        Salvar teste
      </button>
    </div>
  ),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("só abre o parto após confirmação e grava a tentativa selecionada", async () => {
  const contexto = {
    situacao: "GESTANTE",
    gestacao: { id: "g", tentativaId: "t", previsaoParto: "2026-11-26" },
    tentativas: [
      {
        id: "t",
        data: "2026-02-26",
        tipo: "TE",
        geneticaSnapshot: {
          mae: { nome: "Aurora", id: "a", externo: false },
          pai: { nome: "Atlas", id: "b", externo: true },
          material: {
            id: "m",
            tipo: "EMBRIAO",
            produtoId: "p",
            nomeProduto: "Embrião Aurora × Atlas",
          },
        },
      },
    ],
  };
  vi.mocked(consultarContextoParto).mockResolvedValue(contexto);
  vi.mocked(listarPartosDeclarados).mockResolvedValue([]);
  render(
    <RegistrarPartoConferido
      animalInicial="receptora"
      propriedadeId={1}
      painel={{
        animais: [
          {
            animalId: "receptora",
            brinco: "FM-03",
            nome: "Estrela",
            situacao: "GESTANTE",
            partos: 0,
            tentativasCiclo: 1,
            gestacao: null,
            restricoes: [],
          },
        ],
        tentativas: [],
        partos: [],
        avaliacoes: [],
        restricoes: [],
      }}
      onSalvo={vi.fn()}
      onFechar={vi.fn()}
    />,
  );
  expect(screen.queryByText("Parto e pós-parto")).toBeNull();
  expect(await screen.findByText("26/11/2026")).toBeTruthy();
  expect(screen.getByText("Aurora")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Confirmar tentativa e continuar" }),
  );
  expect(await screen.findByText("Parto e pós-parto")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Salvar teste" }));
  await vi.waitFor(() =>
    expect(registrarParto).toHaveBeenCalledWith(
      expect.objectContaining({
        tentativaConfirmadaId: "t",
        gestacaoId: "g",
        data: "2026-11-27",
        animalId: "receptora",
      }),
    ),
  );
});

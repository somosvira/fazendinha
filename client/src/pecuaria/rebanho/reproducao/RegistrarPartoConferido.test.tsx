// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RegistrarPartoConferido } from "./RegistrarPartoConferido";
import {
  consultarContextoParto,
  listarPartosDeclarados,
} from "./maternidade-api";
import { registrarParto } from "./api";
import { RebanhoApiError } from "../api";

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
            iniciarLactacao: false,
            crias: [],
          }).catch(() => {})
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

function abrir() {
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
}

it("só abre o parto após confirmação e grava a tentativa selecionada", async () => {
  abrir();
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

it("repete o mesmo envio após perder a resposta sem descartar a confirmação", async () => {
  vi.mocked(registrarParto).mockRejectedValueOnce(new TypeError("Conexão interrompida")).mockResolvedValue({ id: "parto", animalId: "receptora", data: "2026-11-27" });
  abrir();
  await screen.findByText("Aurora");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar tentativa e continuar" }));
  const salvar = await screen.findByRole("button", { name: "Salvar teste" });
  fireEvent.click(salvar);
  await vi.waitFor(() => expect(registrarParto).toHaveBeenCalledTimes(1));
  fireEvent.click(salvar);
  await vi.waitFor(() => expect(registrarParto).toHaveBeenCalledTimes(2));
  expect(vi.mocked(registrarParto).mock.calls[1]).toEqual(vi.mocked(registrarParto).mock.calls[0]);
  expect(consultarContextoParto).toHaveBeenCalledTimes(1);
});

it("reconfere uma tentativa invalidada no servidor mantendo o rascunho e a matriz", async () => {
  vi.mocked(registrarParto).mockRejectedValueOnce(new RebanhoApiError("Gestação revista", 409, "CONFLITO", "gestacaoId")).mockResolvedValue({ id: "parto", animalId: "receptora", data: "2026-11-27" });
  abrir();
  await screen.findByText("Aurora");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar tentativa e continuar" }));
  const salvar = await screen.findByRole("button", { name: "Salvar teste" });
  vi.mocked(consultarContextoParto).mockResolvedValue({ situacao: "DESCONHECIDA", gestacao: null, tentativas: [] });
  fireEvent.click(salvar);
  const continuar = await screen.findByRole("button", { name: "Continuar sem tentativa" });
  expect(screen.getByText("Gestação revista")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Salvar teste", hidden: true })).toBe(salvar);
  fireEvent.click(continuar);
  fireEvent.click(salvar);
  await vi.waitFor(() => expect(registrarParto).toHaveBeenLastCalledWith(expect.objectContaining({
    semTentativa: true, animalId: "receptora", chave: "parto", tentativaConfirmadaId: undefined,
  })));
});

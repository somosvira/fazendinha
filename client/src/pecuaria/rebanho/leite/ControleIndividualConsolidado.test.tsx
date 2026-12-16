// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FolhaLeite } from "./types";

const { pedirTrocaSitio, obterFolha } = vi.hoisted(() => ({ pedirTrocaSitio: vi.fn(), obterFolha: vi.fn() }));
vi.mock("../../../propriedadeScope", () => ({ pedirTrocaSitio, getPropriedadeAtiva: () => null }));
vi.mock("../../../api/propriedades", () => ({ listarPropriedades: async () => [
  { id: 1, nome: "Sítio principal", apelido: null, ativo: true, ordem: 1, principal: true, cidade: null, uf: null },
  { id: 2, nome: "Sítio arrendado", apelido: null, ativo: true, ordem: 2, principal: false, cidade: null, uf: null },
] }));
vi.mock("./api", () => ({ obterFolha }));

import { ControleIndividualConsolidado } from "./ControleIndividualConsolidado";

const totais = (litros: number | null, extra: Partial<FolhaLeite["totais"]> = {}) => ({ litros, esperadas: 2, medidas: 2, naoOrdenhadas: 0, pendentes: 0, resolvidas: 2, completa: true, ...extra });
const animal = (id: string, nome: string, manha: number | null, tarde: number | null, posicoes: [string, string]) => ({
  participanteId: null, animalId: id, brinco: `B-${id}`, nome, finalidade: {} as never, lactacaoId: null, localizacaoId: "l", pendencias: [], excluidoEm: null, motivoExclusao: null,
  medicoes: [
    { id: null, posicaoId: posicoes[0], estado: manha == null ? "PENDENTE" as const : "MEDIDO" as const, litros: manha, motivo: null, versao: 1 },
    { id: null, posicaoId: posicoes[1], estado: tarde == null ? "NAO_ORDENHADO" as const : "MEDIDO" as const, litros: tarde, motivo: null, versao: 1 },
  ],
  totais: totais((manha ?? 0) + (tarde ?? 0)),
});
const folha = (propriedadeId: number, posicoes: [string, string], animais: ReturnType<typeof animal>[], litros: number): FolhaLeite => ({
  id: null, propriedadeId, dataOperacional: "2026-12-04", versao: 1, congelada: false, configuracao: {} as never,
  sessoes: [{ posicaoId: posicoes[0], nome: "Manhã", ordem: 1, id: null, versao: 1, totais: totais(null) }, { posicaoId: posicoes[1], nome: "Tarde", ordem: 2, id: null, versao: 1, totais: totais(null) }],
  animais, animaisExcluidos: [], impedimentos: [], totais: totais(litros, { esperadas: animais.length * 2, medidas: animais.length * 2 }),
});

afterEach(cleanup);

beforeEach(() => {
  history.replaceState(null, "", "/pecuaria/leite?leiteModo=individual&dataOperacional=2026-12-04");
  pedirTrocaSitio.mockReset();
  obterFolha.mockReset().mockImplementation(async (_data: string, id: number) => id === 1
    ? folha(1, ["p1m", "p1t"], [animal("a1", "Mimosa", 10, 12, ["p1m", "p1t"])], 22)
    : folha(2, ["p2m", "p2t"], [animal("a2", "Estrela", 8, null, ["p2m", "p2t"])], 8));
});

it("reúne a folha do dia de todos os sítios, separada por sítio, com ordenhas alinhadas pelo nome", async () => {
  render(<ControleIndividualConsolidado />);
  expect(await screen.findByText("30 L")).toBeTruthy();
  expect(obterFolha).toHaveBeenCalledWith("2026-12-04", 1);
  expect(obterFolha).toHaveBeenCalledWith("2026-12-04", 2);
  const tabela = screen.getByRole("table", { name: "Medições por animal" });
  expect(within(tabela).getByText("1 animal · 22 L")).toBeTruthy();
  expect(within(tabela).getByText("1 animal · 8 L")).toBeTruthy();
  const estrela = within(tabela).getByText("Estrela").closest("tr")!;
  expect(within(estrela).getAllByText("8 L")).toHaveLength(2); // manhã e total
  expect(within(estrela).getByText("Não ordenhado")).toBeTruthy();
});

it("a linha abre a folha do sítio do animal no mesmo dia", async () => {
  render(<ControleIndividualConsolidado />);
  fireEvent.click((await screen.findAllByLabelText("Abrir Estrela na folha de Sítio arrendado"))[0]);
  expect(pedirTrocaSitio).toHaveBeenCalledWith(2);
  expect(new URLSearchParams(location.search).get("leiteAnimalId")).toBe("a2");
  expect(new URLSearchParams(location.search).get("leiteSitioId")).toBe("2");
  expect(new URLSearchParams(location.search).get("dataOperacional")).toBe("2026-12-04");
});

it("a busca filtra por nome ou brinco em todos os sítios", async () => {
  history.replaceState(null, "", "/pecuaria/leite?leiteModo=individual&dataOperacional=2026-12-04&leiteBusca=b-a2");
  render(<ControleIndividualConsolidado />);
  expect((await screen.findAllByText("Estrela")).length).toBeGreaterThan(0);
  expect(screen.queryAllByText("Mimosa")).toHaveLength(0);
});

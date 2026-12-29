// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { GraficoProducaoLeite } from "./GraficoProducaoLeite";
import { HistoricoParametrosQualidade } from "./HistoricoParametrosQualidade";
import { RitmoLeite } from "./RitmoLeite";
import { consultarLeite } from "./operacoes-api";
import { selecionarCampoLeite } from "./select-campo-teste";

const carregar = vi.hoisted(() => vi.fn((nome: string) => {
  throw new Error(`Gráfico indisponível: ${nome}`);
}));
vi.mock("./BarrasProducaoLeite", () => carregar("producao"));
vi.mock("./BarrasRitmoLeite", () => carregar("ritmo"));
vi.mock("./LinhaParametroQualidade", () => carregar("qualidade"));
vi.mock("./operacoes-api", () => ({ consultarLeite: vi.fn() }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("só solicita o desenho quando há volume e conserva o texto acessível se o download falhar", async () => {
  const dia = { periodo: "2026-10-01", litros: null, completa: false };
  const { rerender } = render(<GraficoProducaoLeite grupos={[dia]} />);
  expect(screen.getByText("Nenhum volume aferido neste período")).toBeTruthy();
  expect(carregar).not.toHaveBeenCalled();
  rerender(<GraficoProducaoLeite grupos={[dia, { periodo: "2026-10-02", litros: 0, completa: true }]} />);
  expect(await screen.findByText(/Não foi possível carregar o gráfico/)).toBeTruthy();
  expect(carregar).toHaveBeenCalledWith("producao");
  const lista = within(screen.getByRole("list", { name: "Valores do gráfico" }));
  expect(lista.getByText(/2026-10-01: Não aferido/)).toBeTruthy();
  expect(lista.getByText(/2026-10-02: 0 L/)).toBeTruthy();
});

it("mantém a tabela de cobertura do relatório disponível quando o gráfico diário falha", async () => {
  const { rerender } = render(<RitmoLeite dias={[]} />);
  expect(carregar).not.toHaveBeenCalled();
  rerender(<RitmoLeite dias={[{ data: "2026-10-03", litros: 8, estado: "PARCIAL", esperadas: 2, resolvidas: 1, pendentes: 1 }]} />);
  expect(await screen.findByText(/Não foi possível carregar o gráfico/)).toBeTruthy();
  expect(carregar).toHaveBeenCalledWith("ritmo");
  fireEvent.click(screen.getByRole("button", { name: "Conferir cobertura de cada dia" }));
  const tabela = within(screen.getByRole("table", { name: "Produção e cobertura diárias" }));
  expect(tabela.getByText("8 L")).toBeTruthy();
  expect(tabela.getByText("1 de 2 resolvidas")).toBeTruthy();
});

it("espera uma série numérica antes de carregar o gráfico e mantém os resultados consultáveis se falhar", async () => {
  const formatos = [{ id: "f", nome: "Laudo", ativo: true, versaoFormato: 1, versaoAnteriorId: null,
    formatoExameHash: "a", formatoBloqueado: true, campos: [{ codigo: "NU", rotulo: "Nitrogênio", tipo: "NUMERO" as const, obrigatorio: false }] }];
  const item = { amostraId: "a", dataAmostra: "2026-10-01", registradoEm: "2026-10-03T12:00:00Z",
    serie: "tanque", rotulo: "Nitrogênio", valor: 12, unidade: "mg/dL", sujeito: { tipo: "COLETIVO", origem: "Tanque A" },
    formato: { nome: "Laudo", versao: 1 }, versaoAmostra: 2 };
  vi.mocked(consultarLeite).mockResolvedValue({ itens: [item], total: 1, tamanho: 20, pagina: 1, serieCompleta: true, serieItens: [item] });
  render(<HistoricoParametrosQualidade sitio={2} formatos={formatos} data="2026-10-21" revisao={0} />);
  expect(carregar).not.toHaveBeenCalled();
  await selecionarCampoLeite("Parâmetro do laudo", "NU");
  expect(await screen.findByText(/Não foi possível carregar o gráfico/)).toBeTruthy();
  expect(carregar).toHaveBeenCalledWith("qualidade");
  expect(screen.getByRole("combobox", { name: "Série comparável" })).toBeTruthy();
  expect(screen.getByText("12 mg/dL")).toBeTruthy();
});

// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConsultasProducaoLeite } from "./ConsultasProducaoLeite";
import { consultarLeite } from "./operacoes-api";
vi.mock("./operacoes-api", () => ({ consultarLeite: vi.fn() }));
vi.mock("../../../propriedadeScope", () => ({ getPropriedadeAtiva: () => 2 }));
const producao = { grupos: [{ periodo: "2026-10", litros: 10, completa: false, turnos: [{ posicaoId: "t", litros: 10 }, { posicaoId: "n", litros: null }] }], ordenhas: [{ posicaoId: "t", nome: "Tarde" }, { posicaoId: "n", nome: "Noturna" }], coberturaCompleta: false, mesEmAndamento: true };
beforeEach(() => { localStorage.clear(); localStorage.setItem("terrano:leite:sessao:producaoVisualizacao", "tabela"); HTMLElement.prototype.scrollIntoView = vi.fn(); HTMLElement.prototype.hasPointerCapture = vi.fn(() => false); HTMLElement.prototype.releasePointerCapture = vi.fn(); vi.mocked(consultarLeite).mockImplementation(async caminho => caminho.startsWith("/controles-historicos") ? { propriedadeId: 2, periodo: { inicio: "2026-10-01", fim: "2026-10-31" }, itens: [], total: 0, pagina: 1, tamanho: 20 } : caminho.startsWith("/custos") ? { consolidado: { situacao: "OCULTO", motivos: [] }, porClassificacao: [] } : producao); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); history.replaceState(null, "", "/"); });
it("consulta produção e custos no mesmo recorte com turnos históricos e ausência distinta de zero", async () => {
  history.replaceState(null, "", "/?leiteSecao=producao&producaoData=2026-10-31&producaoVisao=mes");
  render(<ConsultasProducaoLeite podeExportar />);
  expect(screen.getByRole("status", { name: "Consultando produção" }).getAttribute("aria-busy")).toBe("true");
  await screen.findByRole("table", { name: "Volumes de produção" });
  expect(screen.queryByRole("status", { name: "Consultando produção" })).toBeNull();
  expect(consultarLeite).toHaveBeenCalledWith(expect.stringContaining("agrupamento=MES"), 2);
  expect(consultarLeite).toHaveBeenCalledWith("/custos?inicio=2026-10-01&fim=2026-10-31&formato=resumo", 2);
  expect(screen.getAllByText("Noturna")[0]).toBeTruthy();
  const produzido = within(screen.getByRole("article", { name: "Leite produzido" }));
  expect(produzido.getByText("Não apurado")).toBeTruthy();
  expect(produzido.getByText("Não apurada")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Exportar/ })).toBeNull();
});
it("cancelar edição de filtros não consulta; aplicar muda os dois recortes e preserva URL externa", async () => {
  history.replaceState(null, "", "/?leiteSecao=producao&producaoData=2026-10-31&producaoVisao=mes");
  render(<ConsultasProducaoLeite />); await screen.findByRole("table");
  const chamadas = vi.mocked(consultarLeite).mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  fireEvent.change(screen.getByLabelText("Data de produção"), { target: { value: "2026-09-15" } });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(consultarLeite).toHaveBeenCalledTimes(chamadas);
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  expect((screen.getByLabelText("Data de produção") as HTMLInputElement).value).toBe("31/10/2026");
  fireEvent.change(screen.getByLabelText("Data de produção"), { target: { value: "2026-09-15" } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  await waitFor(() => expect(consultarLeite).toHaveBeenCalledWith("/custos?inicio=2026-09-01&fim=2026-09-30&formato=resumo", 2));
  expect(location.search).toContain("leiteSecao=producao");
});
it("separa classificação pendente das três naturezas e envia o contrato legado", async () => {
  render(<ConsultasProducaoLeite />); await screen.findByRole("table");
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Classificação/ }));
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  await waitFor(() => expect(consultarLeite).toHaveBeenCalledWith(expect.stringContaining("natureza=A_CLASSIFICAR"), 2));
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Natureza" }));
  expect(screen.queryByRole("option", { name: "A classificar" })).toBeNull();
  fireEvent.click(await screen.findByRole("option", { name: "Não comercial" }));
  expect((screen.getByRole("checkbox", { name: /Classificação/ }) as HTMLInputElement).checked).toBe(false);
});
it("pagina os grupos completos sem refazer consulta do servidor", async () => {
  vi.mocked(consultarLeite).mockImplementation(async caminho => caminho.startsWith("/controles-historicos") ? { propriedadeId: 2, periodo: { inicio: "2026-10-01", fim: "2026-10-31" }, itens: [], total: 0, pagina: 1, tamanho: 20 } : caminho.startsWith("/custos") ? { consolidado: { situacao: "OCULTO", motivos: [] } } : { ...producao, grupos: Array.from({ length: 31 }, (_, i) => ({ ...producao.grupos[0], periodo: `2026-10-${String(i + 1).padStart(2, "0")}` })) });
  render(<ConsultasProducaoLeite />); await screen.findByRole("navigation", { name: "Paginação da produção" });
  const chamadas = vi.mocked(consultarLeite).mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(screen.getByText("16–30 de 31 períodos")).toBeTruthy();
  expect(consultarLeite).toHaveBeenCalledTimes(chamadas);
});
it("agrupamento direto Dia/Mês conserva o intervalo, os filtros e a leitura dos custos", async () => {
  history.replaceState(null, "", "/pecuaria/leite?leiteSecao=producao&inicio=2026-10-01&fim=2026-10-26&natureza=COLOSTRO");
  render(<ConsultasProducaoLeite />);
  await screen.findByRole("table", { name: "Volumes de produção" });
  expect(consultarLeite).toHaveBeenCalledWith("/consultas-producao?inicio=2026-10-01&fim=2026-10-26&agrupamento=DIA&natureza=COLOSTRO", 2);
  const custosAntes = vi.mocked(consultarLeite).mock.calls.filter(([c]) => c.startsWith("/custos")).length;
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Mês" }), { button: 0, ctrlKey: false });
  await waitFor(() => expect(consultarLeite).toHaveBeenCalledWith("/consultas-producao?inicio=2026-10-01&fim=2026-10-26&agrupamento=MES&natureza=COLOSTRO", 2));
  expect(new URLSearchParams(location.search).get("inicio")).toBe("2026-10-01");
  expect(new URLSearchParams(location.search).get("fim")).toBe("2026-10-26");
  expect(vi.mocked(consultarLeite).mock.calls.filter(([c]) => c.startsWith("/custos")).length).toBe(custosAntes);
});

it("a análise com apenas a planilha mostra volume declarado e média do plantel sem inventar turnos", async () => {
  history.replaceState(null, "", "/pecuaria/leite?leiteSecao=producao&producaoVisao=dia&producaoData=2026-10-31");
  const consulta = {
    ordenhas: [], grupos: [{
      periodo: "2026-10-31", litros: null, litrosDeclarados: 80, turnos: [], completa: false,
      vacasLactantes: 4, mediaPorVaca: 20,
      plantel: { litrosPlantel: 80, vacasDia: 4, diasValidos: 1, diasConsultados: 1, horarioEstimado: false, emRevisao: false },
    }],
  };
  vi.mocked(consultarLeite).mockImplementation(async caminho => caminho.startsWith("/consultas-producao?")
    ? consulta : caminho.startsWith("/custos") ? { consolidado: { situacao: "OCULTO", motivos: [] } }
      : { itens: [], dias: [], total: 0, pagina: 1, tamanho: 20 });
  render(<ConsultasProducaoLeite />);
  const produzido = within(await screen.findByRole("article", { name: "Leite produzido" }));
  expect(produzido.getByText("20 L/vaca/dia")).toBeTruthy();
  expect(produzido.getByText("80 L")).toBeTruthy();
  const tabela = within(screen.getByRole("table", { name: "Volumes de produção" }));
  expect(tabela.getByText("Total declarado")).toBeTruthy();
  expect(tabela.getByText("80 L")).toBeTruthy();
  expect(tabela.queryByText("Sem registros")).toBeNull();
  fireEvent.click(produzido.getByRole("button", { name: "Consultar produção" }));
  expect(await screen.findByText("Total declarado na planilha")).toBeTruthy();
});

it("distingue cobertura parcial de medições pendentes na produção por sítio", async () => {
  const original = vi.mocked(consultarLeite).getMockImplementation()!;
  vi.mocked(consultarLeite).mockImplementation(async (caminho, sitio) => caminho.startsWith("/consultas-producao") ? {
    ...producao, consolidado: true, porSitio: [
      { propriedadeId: 2, nome: "Sede", completa: false, litros: 12, pendentes: 0 },
      { propriedadeId: 3, nome: "Arrendado", completa: false, litros: 15, pendentes: 2 },
    ],
  } : original(caminho, sitio));
  render(<ConsultasProducaoLeite />);
  const tabela = within(await screen.findByRole("table", { name: "Produção por sítio" }));
  expect(tabela.getByText("Parcial")).toBeTruthy();
  expect(tabela.getByText("Parcial · 2 pendentes")).toBeTruthy();
  expect(tabela.queryByText(/0 pendentes/)).toBeNull();
});

it("consulta o mês corrente até hoje no horário da fazenda, sem antecipar pendências de produção e custo", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T01:00:00Z"));
  history.replaceState(null, "", "/pecuaria/leite?leiteSecao=producao");
  render(<ConsultasProducaoLeite />);
  await screen.findByRole("table", { name: "Volumes de produção" });
  expect(consultarLeite).toHaveBeenCalledWith("/consultas-producao?inicio=2026-12-01&fim=2026-12-15&agrupamento=DIA", 2);
  expect(consultarLeite).toHaveBeenCalledWith("/custos?inicio=2026-12-01&fim=2026-12-15&formato=resumo", 2);
  expect(new URLSearchParams(location.search).get("fim")).toBe("2026-12-15");
});

it.each(["cancelar", "aplicar"])("respeita o recorte explícito na URL até %s o atalho Mês atual", async acao => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
  history.replaceState(null, "", "/pecuaria/leite?leiteSecao=producao&inicio=2026-12-03&fim=2026-12-10&producaoVisao=mes");
  render(<ConsultasProducaoLeite />);
  await screen.findByRole("table", { name: "Volumes de produção" });
  expect(consultarLeite).toHaveBeenCalledWith("/custos?inicio=2026-12-03&fim=2026-12-10&formato=resumo", 2);
  const chamadas = vi.mocked(consultarLeite).mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  fireEvent.click(screen.getByRole("button", { name: /^Período da produção:/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Mês atual" }));
  expect((screen.getByLabelText("Data de produção") as HTMLInputElement).value).toBe("01/12/2026");
  expect(consultarLeite).toHaveBeenCalledTimes(chamadas);
  if (acao === "cancelar") {
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(consultarLeite).toHaveBeenCalledTimes(chamadas);
    expect(screen.getByText("Período da produção: 03/12/2026 a 10/12/2026")).toBeTruthy();
    return;
  }
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  await waitFor(() => expect(consultarLeite).toHaveBeenCalledWith("/consultas-producao?inicio=2026-12-01&fim=2026-12-15&agrupamento=MES", 2));
  expect(consultarLeite).toHaveBeenCalledWith("/custos?inicio=2026-12-01&fim=2026-12-15&formato=resumo", 2);
});

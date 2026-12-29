// @vitest-environment jsdom
import { dimensionarGraficos } from "../lib/graficos.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PrivacidadeFinanceiraContexto, useCoberturaFinanceira } from "./privacidadeFinanceira";
import { RelatorioFinanceiroDetalhe } from "./RelatorioFinanceiroDetalhe";
import { EVENTO_CONFIGURACAO_GASTOS, obterCoberturaModosFinanceiros, obterRelatorioFinanceiro, salvarPdfRelatorioFinanceiro, type RelatorioFinanceiroDetalhe as Detalhe } from "./novo-api";
import { uid } from "../lib/uid.fixture";

vi.mock("./novo-api", () => ({ EVENTO_CONFIGURACAO_GASTOS: "terrano:configuracao-gastos-atualizada", obterCoberturaModosFinanceiros: vi.fn(), obterRelatorioFinanceiro: vi.fn(), salvarPdfRelatorioFinanceiro: vi.fn() }));
beforeEach(dimensionarGraficos);
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}`);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const configuracao = { nome: "Pecuária — agosto", dataInicio: "2026-08-01", dataFim: "2026-08-31", regime: "ambos" as const, tipos: [], status: ["CONFIRMADA"], centroCustoIds: [uid(1)], parceiroIds: [], categoriaIds: [uid(4)], grupoIds: [] };
const detalhe: Detalhe = {
  id: uid(12), nome: "Pecuária — agosto", status: "CONCLUIDO", parametros: configuracao, propriedadeId: 1, propriedade: "Fazenda Rio Novo",
  autor: "Rafael", geradoEm: "2026-09-14T12:00:00Z", concluidoEm: "2026-09-14T12:00:01Z", erro: null,
  snapshot: {
    versao: 2, nome: "Pecuária — agosto", geradoEm: "2026-09-14T12:00:00Z", autor: "Rafael", propriedade: { id: 1, nome: "Fazenda Rio Novo" }, configuracao,
    filtros: { tipos: [], status: ["Confirmada"], centrosCusto: ["Pecuária"], parceiros: [], categorias: ["Benfeitorias (nome da emissão)"], grupos: ["Investimentos (nome da emissão)"] },
    gerencial: {
      meta: { geradoEm: "2026-09-14T12:00:00Z", propriedade: { id: 1, nome: "Fazenda Rio Novo" }, periodo: { inicio: "2026-08-01", fim: "2026-08-31" }, regime: "ambos", hoje: "2026-09-14" },
      resumo: { entradas: 0, saidas: 500, resultado: -500, saldoContasFinal: 1000, nLancamentos: 1, aPagar: 0, aReceber: 0 },
      saldoContas: null, entradasSaidas: null, resultado: null, compromissos: null, categorias: { itens: [{ categoria: "Benfeitorias", total: 500, pct: 100 }], centros: [{ centro: "Pecuária", total: 500, pct: 100 }] }, operacoes: [],
      rastreabilidade: { totalLancamentos: 1, estornados: 0, comDocumento: 0, semDocumento: 1, comNotaFiscal: 0, semNotaFiscal: 1, semCentroCusto: 0, mesesFechados: [], mesesAbertos: ["2026-08"] },
    },
    composicao: {
      linhas: [{ operacaoId: uid(7), operacaoNumero: null, data: "2026-08-03", tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", descricao: "Compra mista", item: "Mourões", quantidade: "50", unidade: "un", parceiro: "Agropecuária Boa Vista", categoriaId: uid(4), categoria: "Benfeitorias", centroCusto: "Pecuária", grupo: "Investimentos", valor: "500.00" }],
      totalLinhas: 1, truncado: false,
      porTipo: [{ tipo: "COMPRA_ESTOQUE", rotulo: "Compra para estoque", operacoes: 1, total: "500.00" }],
      despesas: { total: "500.00", porGrupo: [{ nome: "Investimentos", total: "500.00", pct: 100 }], porCategoria: [{ nome: "Benfeitorias", total: "500.00", pct: 100 }], porCentro: [{ nome: "Pecuária", total: "500.00", pct: 100 }] },
    },
  },
};

describe("detalhe do relatório emitido", () => {
  it("mostra o recorte congelado e a composição por categoria, centro e item", async () => {
    vi.mocked(obterRelatorioFinanceiro).mockResolvedValue(detalhe);
    render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
    // A consulta começa sem esperar a visualização. O primeiro teste também
    // confere o conteúdo real assim que o módulo assíncrono estiver disponível.
    expect(obterRelatorioFinanceiro).toHaveBeenCalledWith(uid(12));
    await act(async () => { await vi.dynamicImportSettled(); });
    await screen.findByRole("tab", { name: "Resumo" });
    fireEvent.click(screen.getByRole("button", { name: "Informações do relatório" }));
    expect(screen.getByText("Benfeitorias (nome da emissão)")).toBeTruthy();
    expect(screen.getByText("Grupos de categorias")).toBeTruthy();
    expect(screen.getByText("Investimentos (nome da emissão)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fechar informações" }));
    expect(screen.getByRole("region", { name: "Compras por categoria" }).textContent).toContain("Benfeitorias");
    expect(screen.getByRole("region", { name: "Compras por centro de custo" }).textContent).toContain("Pecuária");
    fireEvent.mouseDown(screen.getByRole("tab", { name: /^Itens/ }));
    const itens = screen.getAllByRole("table", { name: "Itens das operações" })[0].textContent;
    expect(itens).toContain("Mourões");
    expect(itens).toContain("Grupo");
    expect(itens).toContain("Investimentos");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Documento" }));
  });

  it("baixa o PDF do relatório concluído", async () => {
    vi.mocked(obterRelatorioFinanceiro).mockResolvedValue(detalhe);
    vi.mocked(salvarPdfRelatorioFinanceiro).mockResolvedValue(undefined);
    render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: /Baixar PDF/ }));
    await waitFor(() => expect(salvarPdfRelatorioFinanceiro).toHaveBeenCalledWith(detalhe, expect.any(Function)));
  });

  it("relatório que falhou mostra o motivo e não oferece download", async () => {
    vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, status: "FALHOU", snapshot: null, erro: "Não foi possível montar o relatório. Tente gerar novamente." });
    render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível montar");
    expect(screen.queryByRole("button", { name: /Baixar PDF/ })).toBeNull();
  });
});


it("pagina os itens salvos sem alterar os totais do snapshot", async () => {
  const snapshot = detalhe.snapshot!;
  const linhas = Array.from({ length: 31 }, (_, i) => ({ ...snapshot.composicao.linhas[0], item: `Item salvo ${i + 1}` }));
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, composicao: { ...snapshot.composicao, linhas, totalLinhas: 31 } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /^Itens/ }));
  const tabela = within(screen.getByRole("table", { name: "Itens das operações" }));
  expect(tabela.getAllByRole("row")).toHaveLength(16);
  expect(tabela.queryByText("Item salvo 16")).toBeNull();
  fireEvent.click(within(screen.getByRole("navigation", { name: "Paginação dos itens do relatório" })).getByRole("button", { name: "Próxima" }));
  expect(tabela.getByText("Item salvo 16")).toBeTruthy();
  expect(tabela.queryByText("Item salvo 1")).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Resumo" }));
  expect(screen.getByRole("region", { name: "Compras e serviços" }).textContent).toContain("500,00");
  fireEvent.mouseDown(screen.getByRole("tab", { name: /^Itens/ }));
  expect(screen.getByRole("table", { name: "Itens das operações" }).textContent).toContain("Item salvo 16");
});

it("breadcrumb identifica a página e retorna à origem sem nova emissão", async () => {
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue(detalhe);
  const voltar = vi.fn();
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={voltar} />);
  const caminho = within(await screen.findByRole("navigation", { name: "Caminho da página" }));
  expect(caminho.getByText(detalhe.nome).getAttribute("aria-current")).toBe("page");
  fireEvent.click(caminho.getByRole("link", { name: "Relatórios" }));
  expect(voltar).toHaveBeenCalledTimes(1);
  expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(1);
});

it("recolhe detalhes e critérios vazios e distingue compras de caixa", async () => {
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue(detalhe);
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar={false} onVoltar={vi.fn()} />);
  await screen.findByRole("tab", { name: "Resumo" });
  expect(screen.getByRole("button", { name: "Informações do relatório" }).getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByText("Rafael")).toBeNull();
  expect(screen.queryByText("Todos")).toBeNull();
  expect(screen.queryByRole("table", { name: "Itens das operações" })).toBeNull();
  expect(screen.getByRole("region", { name: "Compras e serviços" }).textContent).toContain("Investimentos");
  expect(screen.getByRole("region", { name: "Saídas realizadas" }).textContent).toContain("500,00");
  expect(screen.queryByText(/não devem ser somados/)).toBeNull();
  expect(screen.queryByText("Relatório salvo na emissão")).toBeNull();
  expect(screen.queryByRole("button", { name: /composição por classificação/ })).toBeNull();
  expect(screen.getByRole("region", { name: "Compras por categoria" }).textContent).toContain("100%");
  fireEvent.click(screen.getByRole("button", { name: "Informações do relatório" }));
  expect(screen.getByText("Rafael")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Baixar PDF/ })).toBeNull();
});

it("preserva a aba no histórico e informa truncamento dos itens", async () => {
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}?aba=itens&origem=historico`);
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...detalhe.snapshot!, composicao: { ...detalhe.snapshot!.composicao, truncado: true, totalLinhas: 2000 } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  expect(await screen.findByRole("table", { name: "Itens das operações" })).toBeTruthy();
  expect(screen.getByText(/As primeiras 1 de 2000/)).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Documento" }));
  expect(new URLSearchParams(window.location.search).get("origem")).toBe("historico");
  expect(new URLSearchParams(window.location.search).get("aba")).toBe("documento");
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}?aba=resumo`);
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("tab", { name: "Resumo" }).getAttribute("aria-selected")).toBe("true");
});

it("mantém a leitura de compromissos e valores sem grupo do snapshot", async () => {
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial, resumo: { ...snapshot.gerencial.resumo, saidas: null, aPagar: 125 } }, composicao: { ...snapshot.composicao, despesas: { ...snapshot.composicao.despesas, porGrupo: [...snapshot.composicao.despesas.porGrupo, { nome: "Sem grupo", total: "75.00", pct: 13 }] } } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  const pendente = await screen.findByRole("region", { name: "A pagar" });
  expect(pendente.textContent).toContain("125,00");
  expect(screen.getByRole("region", { name: "Saídas realizadas" }).textContent).toContain("Não incluído nesta leitura");
  const compras = screen.getByRole("region", { name: "Compras e serviços" });
  expect(compras.textContent).toContain("Sem grupo");
  expect(compras.textContent).toContain("75,00");
  expect(compras.textContent).toContain("500,00");
});

it("omite filtros vazios nas informações e conserva a leitura da emissão", async () => {
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, filtros: { tipos: [], status: [], centrosCusto: [], parceiros: [], categorias: [], grupos: [] } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Informações do relatório" }));
  const info = screen.getByRole("dialog", { name: "Informações do relatório" });
  expect(info.textContent).toContain("Realizado + compromissos");
  expect(info.textContent).toContain("Rafael");
  expect(within(info).queryByText("Filtros utilizados")).toBeNull();
});


it("distingue resultado do caixa, saldo inicial e valor das operações, incluindo meses zerados", async () => {
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial,
    resumo: { ...snapshot.gerencial.resumo, entradas: 0, saidas: 0, resultado: 0, saldoContasFinal: 127500 },
    saldoContas: { contas: [{ id: uid(2), nome: "Conta histórica inativa", banco: "Banco preservado", saldoInicial: 127500, entradas: 0, saidas: 0, saldoFinal: 127500 }], total: { saldoInicial: 127500, entradas: 0, saidas: 0, saldoFinal: 127500 } },
    entradasSaidas: { meses: [{ mes: "2026-08", entradas: 0, saidas: 0, resultado: 0 }], total: { entradas: 0, saidas: 0, resultado: 0 } },
  } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  expect((await screen.findByRole("region", { name: "Resultado do caixa" })).textContent).toContain("0,00");
  expect(screen.getByRole("region", { name: "Saldo final das contas" }).textContent).toContain("127.500,00");
  expect(screen.getByRole("region", { name: "Saldo por conta" }).textContent).toContain("Conta histórica inativa");
  expect(screen.getByRole("table", { name: "Dados da evolução mensal do caixa" }).textContent).toContain("Ago/2026");
  expect(screen.getByRole("region", { name: "Compras e serviços" }).textContent).toContain("500,00");
  fireEvent.click(screen.getByRole("button", { name: "Ver análise por categoria" }));
  expect(screen.getByRole("tab", { name: "Análises" }).getAttribute("aria-selected")).toBe("true");
  const porGrupo = screen.getByRole("table", { name: "Compras por grupo de categorias" });
  expect(porGrupo.textContent).toContain("Investimentos");
  expect(porGrupo.textContent).toContain("500,00");
  const porCategoria = screen.getByRole("table", { name: "Compras por categoria" });
  expect(porCategoria.textContent).toContain("Benfeitorias");
  expect(porCategoria.textContent).toContain("500,00");
  fireEvent.click(screen.getByRole("button", { name: "Informações: Dados das contas" }));
  expect(screen.getByRole("dialog", { name: "Dados das contas" }).textContent).toContain("Banco preservado");
  fireEvent.click(screen.getByRole("button", { name: "Fechar informações" }));
  expect(screen.getByRole("region", { name: "Auditoria" }).textContent).toContain("Sem nota fiscal");
  expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(1);
});

it("abre Análises pela URL e mantém os limites do regime previsto", async () => {
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}?aba=analises&origem=historico`);
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial,
    meta: { ...snapshot.gerencial.meta, regime: "previsto" },
    resumo: { entradas: null, saidas: null, resultado: null, saldoContasFinal: null, nLancamentos: null, aPagar: 125, aReceber: 0 },
    compromissos: { hoje: "2026-09-14", aPagar: { total: 125, vencido: 125, aVencer: 0, quantidade: 2, itens: [{ id: uid(9), descricao: "Parcela histórica", fornecedor: "Parceiro preservado", categoria: "Benfeitorias", valor: 125, dataVencimento: "2026-08-03", diasAtraso: 42, vencido: true }] }, aReceber: { total: 0, vencido: 0, aVencer: 0, quantidade: 0, itens: [] } },
  } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  expect((await screen.findByRole("region", { name: "Compromissos" })).textContent).toContain("Parcela histórica");
  expect(screen.getByText(/Exibindo 1 de 2 títulos salvos/)).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Pagamentos realizados por categoria" })).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Resumo" }));
  expect(screen.getByRole("region", { name: "A pagar" }).textContent).toContain("125,00");
  expect(screen.getByRole("region", { name: "A receber" }).textContent).toContain("0,00");
  expect(screen.getByRole("region", { name: "Resultado do caixa" }).textContent).toContain("Não incluído nesta leitura");
  expect(screen.queryByRole("region", { name: "Saldo por conta" })).toBeNull();
  expect(new URLSearchParams(window.location.search).get("origem")).toBe("historico");
});


it("o atalho e o índice posicionam o foco no compromisso depois de montar Análises", async () => {
  const snapshot = detalhe.snapshot!;
  const bloco = { total: 0, vencido: 0, aVencer: 0, quantidade: 0, itens: [] };
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial, compromissos: { hoje: "2026-09-14", aPagar: bloco, aReceber: bloco } } } });
  const rolar = vi.fn();
  const anterior = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = rolar;
  try {
    render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver compromissos" }));
    const titulo = await screen.findByRole("heading", { name: "Compromissos" });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(rolar).toHaveBeenCalledWith({ block: "start" });
    fireEvent.click(within(screen.getByRole("navigation", { name: "Seções das análises" })).getByRole("button", { name: "Compras e despesas" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Compras e despesas" }));
  } finally { HTMLElement.prototype.scrollIntoView = anterior; }
});

it("esclarece aportes nas análises sem alterar valores e vocabulário do documento salvo", async () => {
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial,
    resultado: { receita: 60000, despesa: 500, resultado: 59500, porAtividade: [{ atividade: "outros", receita: 60000, despesa: 500, resultado: 59500 }] },
    operacoes: [{ tipo: "receita", quantidade: 1, valor: 60000, entraNoTotal: true }],
  } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "Análises" }));
  const atividade = screen.getByRole("region", { name: "Entradas e despesas por atividade" });
  fireEvent.click(screen.getByRole("button", { name: "Informações: Entradas e despesas por atividade" }));
  expect(screen.getByRole("dialog", { name: "Entradas e despesas por atividade" }).textContent).toContain("não representa lucro");
  fireEvent.click(screen.getByRole("button", { name: "Fechar informações" }));
  expect(atividade.textContent).toContain("60.000,00");
  expect(within(atividade).getByRole("columnheader", { name: "Entradas" })).toBeTruthy();
  expect(screen.getByRole("region", { name: "Movimentações de caixa por tipo" }).textContent).toContain("Entradas de caixa (inclui aportes)");
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Documento" }));
  expect(screen.getByRole("region", { name: "Resultado do período" }).textContent).toContain("60.000,00");
  expect(screen.getByRole("region", { name: "Operações por tipo" }).textContent).toContain("Receitas");
  expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(1);
});


it("mantém atividades zeradas acessíveis, totais autoritativos e meses preservados", async () => {
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}?aba=analises`);
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial,
    resultado: { receita: 60000, despesa: 500, resultado: 59500, porAtividade: [
      { atividade: "leite", receita: 0, despesa: 0, resultado: 0 },
      { atividade: "cafe", receita: 0, despesa: 0, resultado: 0 },
      { atividade: "outros", receita: 60000, despesa: 500, resultado: 59500 },
    ] },
    rastreabilidade: { ...snapshot.gerencial.rastreabilidade, semCentroCusto: 1, mesesAbertos: ["2026-08", "2026-09"], mesesFechados: ["2026-10"] },
  } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  const tabela = await screen.findByRole("table", { name: "Entradas e despesas por atividade" });
  expect(within(tabela).getByRole("columnheader", { name: "Despesas" })).toBeTruthy();
  expect(within(tabela).queryByText("Leite")).toBeNull();
  const totalAntes = tabela.querySelector("tfoot")!.textContent;
  fireEvent.click(screen.getByRole("button", { name: "Mostrar sem movimentação (2)" }));
  expect(within(tabela).getByText("Leite")).toBeTruthy();
  expect(within(tabela).getByText("Café")).toBeTruthy();
  expect(tabela.querySelector("tfoot")!.textContent).toBe(totalAntes);
  fireEvent.click(screen.getByRole("button", { name: "Ocultar sem movimentação (2)" }));
  expect(within(tabela).queryByText("Leite")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Ver meses" }));
  const periodos = screen.getByRole("region", { name: "Períodos" });
  expect(periodos.textContent).toContain("Ago/2026, Set/2026");
  expect(periodos.textContent).toContain("Out/2026");
  expect(screen.getByRole("region", { name: "Auditoria" }).textContent).toContain("Sem centro de custo1");
  expect(screen.queryByText("Sem centro de custo (transferências)")).toBeNull();
  expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(1);
});

it("separa compras e pagamentos parciais sem somar leituras nem inventar totais", async () => {
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}?aba=analises`);
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial,
    resumo: { ...snapshot.gerencial.resumo, saidas: 125 },
    categorias: { itens: [{ categoria: "Benfeitorias", total: 125, pct: 100 }], centros: [{ centro: "Pecuária", total: 125, pct: 100 }] },
  } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  const compras = await screen.findByRole("region", { name: "Compras por grupo de categorias" });
  expect(compras.textContent).toContain("Pela data da operação");
  expect(compras.querySelector("tfoot")!.textContent).toContain("500,00");
  expect(screen.getByText("Pela data do pagamento")).toBeTruthy();
  const pagos = screen.getByRole("region", { name: "Pagamentos realizados por categoria" });
  expect(pagos.querySelector("tfoot")!.textContent).toContain("125,00");
  expect(pagos.textContent).not.toContain("500,00");
  expect(screen.getByRole("region", { name: "Pagamentos realizados por centro de custo" }).querySelector("tfoot")!.textContent).toContain("125,00");
});

it("mantém totais e atraso de compromissos mesmo quando a lista salva está truncada", async () => {
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}?aba=analises`);
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: { ...snapshot.gerencial,
    compromissos: { hoje: "2026-09-14", aPagar: { total: 250, vencido: 125, aVencer: 125, quantidade: 2, itens: [{ id: uid(9), descricao: "Parcela salva", fornecedor: "Fornecedor histórico", categoria: "Benfeitorias", valor: 125, dataVencimento: "2026-08-03", diasAtraso: 42, vencido: true }] }, aReceber: { total: 0, vencido: 0, aVencer: 0, quantidade: 0, itens: [] } },
  } } });
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  const sintese = await screen.findByRole("table", { name: "Síntese dos compromissos" });
  expect(within(sintese).getByRole("row", { name: /A pagar/ }).textContent).toContain("250,00");
  expect(screen.getByText("Posição em 14/09/2026")).toBeTruthy();
  expect(screen.getByRole("region", { name: "A pagar" }).textContent).toContain("Vencido há 42 dias");
  expect(screen.getByText(/Exibindo 1 de 2 títulos salvos/)).toBeTruthy();
  expect(screen.queryByRole("region", { name: "A receber" })).toBeNull();
});

it("amplia a prévia sem buscar novamente o relatório e permite ajustar à largura", async () => {
  window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}?aba=documento`);
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue(detalhe);
  render(<RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} />);
  await screen.findByRole("heading", { name: "Prévia gerencial" });
  const ampliacao = screen.getByLabelText("Ampliação atual");
  const inicial = ampliacao.textContent;
  fireEvent.click(screen.getByRole("button", { name: "Aumentar ampliação" }));
  expect(ampliacao.textContent).not.toBe(inicial);
  fireEvent.click(screen.getByRole("button", { name: "Ajustar à largura" }));
  expect(ampliacao.textContent).toBe(inicial);
  expect(screen.getByRole("region", { name: "Documento gerencial ampliável" }).textContent).toContain("Benfeitorias");
  expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(1);
});

it.each([null, 0])("distingue saldo oculto de saldo conhecido no resumo e no documento (%s)", async saldo => {
  const snapshot = detalhe.snapshot!;
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue({ ...detalhe, snapshot: { ...snapshot, gerencial: {
    ...snapshot.gerencial, resumo: { ...snapshot.gerencial.resumo, saldoContasFinal: saldo },
    saldoContas: saldo === null ? null : { somenteSitiosModoContas: true, nomesSitiosComContas: ["Sede"], contas: [],
      total: { entradas: 0, saidas: 0, saldoFinal: 0, saldoInicial: 0 } },
  } } });
  render(<RelatorioFinanceiroDetalhe id={detalhe.id} podeExportar onVoltar={vi.fn()} />);
  const documento = await screen.findByRole("tab", { name: "Documento" });
  if (saldo === null) expect(screen.queryByText(/^Saldo final das contas$/)).toBeNull();
  else expect(screen.getByRole("region", { name: /Saldo dos sítios com contas · Sede/ }).textContent).toMatch(/R\$\s*0,00/);
  fireEvent.mouseDown(documento);
  const conteudo = await screen.findByRole("region", { name: "Documento gerencial ampliável" });
  if (saldo === null) expect(conteudo.textContent).not.toMatch(/Saldo das contas no fim do período/);
  else expect(conteudo.textContent).toContain("Saldo dos sítios com contas · Sede");
});

it("oculta o saldo de uma resposta antiga quando o sítio já usa Gastos", async () => {
  vi.mocked(obterRelatorioFinanceiro).mockResolvedValue(detalhe);
  render(<PrivacidadeFinanceiraContexto.Provider value={{
    usuario: "usuario", modos: { 1: "GASTOS" }, verificando: false,
    revisao: 0, revisoesPorSitio: {}, revisoesCatalogos: {}, pendentes: [], errosPorSitio: {},
  }}><RelatorioFinanceiroDetalhe id={uid(12)} podeExportar onVoltar={vi.fn()} /></PrivacidadeFinanceiraContexto.Provider>);

  await screen.findByRole("tab", { name: "Resumo" });
  expect(screen.queryByText("Saldo final das contas")).toBeNull();
  expect(screen.queryByText(/1\.000,00/)).toBeNull();
  expect(screen.getByText("Saídas realizadas")).toBeTruthy();
});

describe("privacidade do relatório de um sítio inativo", () => {
  const contas = { modosPorPropriedade: { 2: "GASTOS" }, modosHistoricos: { 1: "CONTAS" } } as const;
  const gastos = { modosPorPropriedade: { 2: "CONTAS" }, modosHistoricos: { 1: "GASTOS" } } as const;
  function Tela({ usuario = "usuario", podeExportar = true, acesso = true }) {
    const privacidade = useCoberturaFinanceira(usuario, 0, acesso);
    return <PrivacidadeFinanceiraContexto.Provider value={privacidade}>
      {acesso && <RelatorioFinanceiroDetalhe id={detalhe.id} podeExportar={podeExportar} onVoltar={vi.fn()} />}
    </PrivacidadeFinanceiraContexto.Provider>;
  }
  beforeEach(() => {
    vi.mocked(obterRelatorioFinanceiro).mockResolvedValue(detalhe);
    vi.mocked(salvarPdfRelatorioFinanceiro).mockResolvedValue(undefined);
    vi.mocked(obterCoberturaModosFinanceiros).mockResolvedValue(contas);
  });

  it("espera a cobertura lenta, abre o histórico e cancela o PDF se perder a permissão", async () => {
    let responder!: (dados: typeof contas) => void;
    vi.mocked(obterCoberturaModosFinanceiros).mockImplementationOnce(() => new Promise(resolve => { responder = resolve; }));
    const tela = render(<Tela />);
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(screen.queryByText(/1\.000,00/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => responder(contas));
    expect(await screen.findByText("Saldo final das contas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Baixar PDF/ }));
    const verificar = vi.mocked(salvarPdfRelatorioFinanceiro).mock.calls[0][1]!;
    expect(verificar()).toBe(true);
    tela.rerender(<Tela podeExportar={false} />);
    expect(screen.queryByRole("button", { name: /Baixar PDF/ })).toBeNull();
    expect(verificar()).toBe(false);
    tela.rerender(<Tela />);
    expect(verificar()).toBe(false);
  });

  it("descarta o detalhe antigo que chegou após o modo do sítio inativo mudar para Gastos", async () => {
    let responder!: (dados: Detalhe) => void;
    vi.mocked(obterRelatorioFinanceiro).mockImplementationOnce(() => new Promise(resolve => { responder = resolve; }));
    vi.mocked(obterCoberturaModosFinanceiros).mockResolvedValueOnce(contas).mockResolvedValueOnce(gastos);
    render(<Tela />);
    await act(async () => { await vi.dynamicImportSettled(); });
    await act(async () => { window.dispatchEvent(new Event("terrano:propriedades-mudaram")); });
    await act(async () => responder(detalhe));
    await screen.findByRole("tab", { name: "Resumo" });
    expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/1\.000,00/)).toBeNull();
    expect(screen.getByText("Saídas realizadas")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Documento" }));
    const documento = await screen.findByRole("region", { name: "Documento gerencial ampliável" });
    expect(documento.textContent).not.toMatch(/Saldo das contas no fim do período|1\.000,00/);
  });

  it("encerra o carregamento sem liberar o PDF quando o sítio não consta em nenhuma cobertura", async () => {
    vi.mocked(obterCoberturaModosFinanceiros).mockResolvedValueOnce({ modosPorPropriedade: { 2: "CONTAS" } });
    render(<Tela />);
    expect(await screen.findByText(/Não foi possível confirmar o modo financeiro/)).toBeTruthy();
    expect(screen.queryByText(/1\.000,00/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Baixar PDF/ })).toBeNull();
  });

  it("encerra a espera de todos os sítios se falhar a conferência de duas mudanças consecutivas", async () => {
    vi.mocked(obterCoberturaModosFinanceiros).mockResolvedValueOnce(contas)
      .mockImplementationOnce(() => new Promise(() => {})).mockRejectedValueOnce(new Error("rede")).mockResolvedValue(gastos);
    render(<Tela />);
    await screen.findByText("Saldo final das contas");
    await act(async () => {
      window.dispatchEvent(new CustomEvent(EVENTO_CONFIGURACAO_GASTOS, { detail: { propriedadeId: 1, modo: "GASTOS" } }));
      window.dispatchEvent(new CustomEvent(EVENTO_CONFIGURACAO_GASTOS, { detail: { propriedadeId: 2, modo: "CONTAS" } }));
    });
    expect(await screen.findByText(/Não foi possível consultar o modo financeiro/)).toBeTruthy();
    expect(screen.queryByText(/1\.000,00/)).toBeNull();
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    await screen.findByRole("tab", { name: "Resumo" });
    expect(screen.queryByText(/1\.000,00/)).toBeNull();
  });

  it("ignora a resposta da sessão anterior e refaz a cobertura se recuperar acesso", async () => {
    let responder!: (dados: Detalhe) => void;
    vi.mocked(obterRelatorioFinanceiro).mockImplementationOnce(() => new Promise(resolve => { responder = resolve; }));
    vi.mocked(obterCoberturaModosFinanceiros).mockResolvedValueOnce(contas).mockResolvedValue(gastos);
    const tela = render(<Tela />);
    tela.rerender(<Tela usuario="outro" />);
    await screen.findByRole("tab", { name: "Resumo" });
    await act(async () => responder({ ...detalhe, nome: "Sessão anterior" }));
    expect(screen.queryByText("Sessão anterior")).toBeNull();
    expect(screen.queryByText(/1\.000,00/)).toBeNull();
    tela.rerender(<Tela usuario="outro" acesso={false} />);
    expect(screen.queryByRole("tab", { name: "Resumo" })).toBeNull();
    tela.rerender(<Tela usuario="outro" />);
    await screen.findByRole("tab", { name: "Resumo" });
    expect(obterCoberturaModosFinanceiros).toHaveBeenCalledTimes(4);
    expect(screen.queryByText(/1\.000,00/)).toBeNull();
  });
});

import { preferirTabelas } from "@/lib/visualizacao.fixture";
import { alterarControle, alterarFiltroAdicional, abrirFiltrosConsulta, aplicarFiltrosConsulta } from "../lib/controles.fixture";
// @vitest-environment jsdom
import { baseFinanceiraVazia } from "./dashboard.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ContasFinanceiras } from "./ContasFinanceiras";
import { CompromissosFinanceiros } from "./CompromissosFinanceiros";
import { VisaoGeralFinanceira } from "./VisaoGeralFinanceira";
import { liquidarCompromisso, listarCompromissos, obterConfiguracoesFinanceiras, obterDashboardFinanceiro, obterExtratoConta, obterExtratoGeral, type Compromisso, type Conta, type MovimentoGeral } from "./novo-api";
import { uid } from "../lib/uid.fixture";

vi.mock("./novo-api", async importOriginal => ({
  ...(await importOriginal<typeof import("./novo-api")>()),
  obterConfiguracoesFinanceiras: vi.fn(), obterExtratoConta: vi.fn(), obterExtratoGeral: vi.fn(),
  obterDashboardFinanceiro: vi.fn(), listarCompromissos: vi.fn(), liquidarCompromisso: vi.fn(),
}));

const contas: Conta[] = [
  { id: uid(1), nome: "Banco", tipo: "BANCO", instituicao: "Sicoob", identificacao: null, saldoAbertura: "0", dataSaldoAbertura: "2026-09-01", saldoAtual: "120", incluirNoSaldoGeral: true, ativo: true, temMovimentos: true },
  { id: uid(2), nome: "Caixa", tipo: "CAIXA", instituicao: null, identificacao: null, saldoAbertura: "0", dataSaldoAbertura: "2026-09-01", saldoAtual: "0", incluirNoSaldoGeral: false, ativo: false, temMovimentos: true },
];
function movimento(id: number, contaId: number, valor: string, direcao: "ENTRADA" | "SAIDA", tipo: string, extra: Partial<MovimentoGeral["transacao"]> = {}): MovimentoGeral {
  return { id: uid(id), seq: id, contaId: uid(contaId), conta: contas[contaId - 1], valor, direcao, transacao: { id: uid(id), seq: id, tipo, status: "CONFIRMADA", data: "2026-09-14", descricao: `Movimento ${id}`, operacao: null, parceiro: null, formaPagamento: null, ...extra } };
}
const operacaoTransferencia = { id: uid(123), numero: 123, tipo: "TRANSFERENCIA_FINANCEIRA", descricao: "Transferência" };
const movimentos = [
  movimento(1, 1, "120", "ENTRADA", "RECEBIMENTO"),
  movimento(2, 2, "25", "SAIDA", "PAGAMENTO"),
  movimento(3, 1, "50", "SAIDA", "TRANSFERENCIA", { operacao: operacaoTransferencia, status: "REVERTIDA" }),
  movimento(4, 2, "50", "ENTRADA", "TRANSFERENCIA", { operacao: operacaoTransferencia, status: "REVERTIDA" }),
  movimento(5, 1, "50", "ENTRADA", "REVERSAO", { operacao: operacaoTransferencia, reversaoDe: { tipo: "TRANSFERENCIA" } }),
  movimento(6, 2, "50", "SAIDA", "REVERSAO", { operacao: operacaoTransferencia, reversaoDe: { tipo: "TRANSFERENCIA" } }),
  movimento(7, 1, "40", "SAIDA", "PAGAMENTO", { status: "REVERTIDA" }),
  movimento(8, 1, "40", "ENTRADA", "REVERSAO", { reversaoDe: { tipo: "PAGAMENTO" } }),
];
const compromisso = (id: number, extra: Partial<Compromisso> = {}): Compromisso => ({
  id: uid(id), seq: id, tipo: "PAGAR", status: "PENDENTE", valorOriginal: "100", valorLiquidado: "0", saldoPendente: "100", dataVencimento: "2026-09-14", numeroParcela: 1, totalParcelas: 1, vencido: false, parceiro: null,
  operacao: { id: uid(id), numero: id, tipo: "SERVICO", descricao: `Compromisso ${id}` }, ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-14T12:00:00Z"));
  window.history.replaceState(null, "", "/financeiro/contas");
  vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({ contas, parceiros: [], categorias: [], centrosCusto: [], produtos: [] });
  vi.mocked(obterExtratoGeral).mockResolvedValue(movimentos);
  vi.mocked(obterExtratoConta).mockImplementation(async id => movimentos.filter(m => m.contaId === id));
  vi.mocked(liquidarCompromisso).mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const total = (titulo: string) => screen.getByText(titulo).parentElement!.textContent!.replace(/\s/g, " ");

describe("visualizações financeiras integradas", () => {
  it("mantém o gráfico geral independente dos filtros das duas tabelas", async () => {
    render(<ContasFinanceiras onNav={vi.fn()} />);
    await screen.findByRole("region", { name: "Contas" });
    await alterarFiltroAdicional("Filtrar tipo de conta", "CAIXA", screen.getByRole("region", {name:"Contas"}));
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Análise" }));
    await waitFor(() => expect(total("Entradas no período")).toContain("R$ 160,00"));
    expect(total("Saídas no período")).toContain("R$ 65,00");
    fireEvent.click(screen.getByRole("radio", { name: "Barras" }));
    expect(screen.getByRole("radio", { name: "Barras" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Extrato geral" }));
    expect(screen.getByRole("button", { name: /^Período do extrato geral:/ }).textContent).toContain("Ano atual");
    await alterarFiltroAdicional("Filtrar por instituição", "__sem__", screen.getByRole("region", { name: "Extrato geral" }));
    expect(within(screen.getByRole("table", { name: "Extrato geral" })).queryByText("Movimento 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Período do extrato geral:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Período personalizado" }));
    await alterarControle(screen.getByLabelText("Data inicial"), { target: { value: "2026-09-15" } });
    await alterarControle(screen.getByLabelText("Data final"), { target: { value: "2026-09-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar período" }));
    expect(within(screen.getByRole("region", {name:"Extrato geral"})).getByText("Nenhuma movimentação encontrada para os filtros selecionados.")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Análise" }));
    expect(total("Entradas no período")).toContain("R$ 160,00");
    expect(total("Saídas no período")).toContain("R$ 65,00");
    expect(screen.getByRole("radio", {name:"Barras"}).getAttribute("aria-checked")).toBe("true");
    expect(obterExtratoGeral).toHaveBeenCalledOnce();
  });

  it("mantém um único seletor de período no detalhe da conta, ligado ao gráfico e ao extrato", async () => {
    window.history.replaceState(null, "", `/financeiro/contas/${uid(1)}`);
    render(<ContasFinanceiras onNav={vi.fn()} />);
    await waitFor(() => expect(total("Entradas no período")).toContain("R$ 210,00"));
    const controles = screen.getAllByRole("button", { name: /^Período do extrato da conta:/ });
    expect(controles).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Período:/ })).toBeNull();
  });

  it.each([1, 2])("o detalhe da conta %s usa somente seu extrato e liga a transferência à operação", async id => {
    window.history.replaceState(null, "", `/financeiro/contas/${uid(id)}`);
    const onNav = vi.fn();
    render(<ContasFinanceiras onNav={onNav} />);
    await waitFor(() => expect(total("Entradas no período")).toContain(id === 1 ? "R$ 210,00" : "R$ 50,00"));
    expect(total("Saídas no período")).toContain(id === 1 ? "R$ 90,00" : "R$ 75,00");
    expect(screen.queryByRole("button", { name: "Gerenciar contas" })).toBeNull();
    expect(obterExtratoGeral).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("link", { name: "OP-0123" })[0]);
    expect(window.location.pathname).toBe(`/financeiro/operacoes/${uid(123)}`);
  });

  it("mostra todos os pendentes no calendário da visão geral, além dos cinco itens da lista", async () => {
    vi.mocked(listarCompromissos).mockResolvedValue([
      ...Array.from({ length: 6 }, (_, indice) => compromisso(indice + 1)),
      compromisso(7, { status: "LIQUIDADO" }), compromisso(8, { status: "CANCELADO" }),
    ]);
    vi.mocked(obterDashboardFinanceiro).mockResolvedValue({ periodo: { inicio: "2026-09-01", fim: "2026-09-30" }, saldoGeral: "120", contas, realizado: { entradas: "120", saidas: "25", resultado: "95" }, fluxo: [{ data: "2026-09-14", entradas: "120", saidas: "25" }], compromissos: { aPagar: "600", aReceber: "0" }, despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: Array.from({ length: 6 }, (_, index) => compromisso(index + 1)) });
    const onNav = vi.fn();
    render(<VisaoGeralFinanceira onNav={onNav} />);
    await screen.findAllByText("Compromisso 1");
    expect(within(screen.getByRole("radiogroup", { name: "Tipo do gráfico de receitas e despesas" })).getByRole("radio", { name: "Linhas" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: /Compromisso 6, a pagar/ })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Registrar pagamento" })[0]);
    expect(screen.getByRole("dialog", { name: "Registrar pagamento" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByRole("button", { name: "Expandir calendário" }));
    expect(screen.getAllByRole("button", { name: /Compromisso \d, a pagar/ })).toHaveLength(6);
    expect(obterDashboardFinanceiro).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByRole("heading", { name: "Outubro de 2026" })).toBeTruthy();
    expect(obterDashboardFinanceiro).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Compromisso \d, a pagar/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento" }));
    expect(screen.getByRole("dialog", { name: "Registrar pagamento" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByRole("button", { name: "Expandir calendário" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver 6 compromissos" }));
    const dia = screen.getByRole("dialog", { name: "Compromissos de 14/09/2026" });
    expect(dia.querySelectorAll("li button")).toHaveLength(6);
    fireEvent.click(within(dia).getByRole("button", { name: "Fechar" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Calendário de compromissos" })).getByRole("button", { name: "Fechar" }));
    // "Ver todos" preserva o período do topo na URL — não navega só pela aba.
    const linkTodos = screen.getByRole("link", { name: "Ver todos" });
    expect(linkTodos.getAttribute("href")).toBe("/financeiro/compromissos?inicio=2026-01-01&fim=2026-12-31");
    fireEvent.click(linkTodos);
    expect(window.location.pathname + window.location.search).toBe("/financeiro/compromissos?inicio=2026-01-01&fim=2026-12-31");
    expect(onNav).not.toHaveBeenCalled();
    window.history.replaceState(null, "", "/financeiro");
    fireEvent.click(screen.getByRole("button", { name: /^Período:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ano anterior" }));
    await waitFor(() => expect(obterDashboardFinanceiro).toHaveBeenLastCalledWith("2025-01-01", expect.stringContaining("2025-12-31")));
    fireEvent.click(screen.getByRole("button", { name: /^Período:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ano atual" }));
    await waitFor(() => expect(obterDashboardFinanceiro).toHaveBeenLastCalledWith("2026-01-01", expect.stringContaining("2026-12-31")));
  });

  it("mantém a visão geral somente para consulta sem a permissão de lançar", async () => {
    vi.mocked(listarCompromissos).mockResolvedValue([compromisso(1)]);
    vi.mocked(obterDashboardFinanceiro).mockResolvedValue({ periodo: { inicio: "2026-09-01", fim: "2026-09-30" }, saldoGeral: "120", contas, realizado: { entradas: "120", saidas: "25", resultado: "95" }, fluxo: [], compromissos: { aPagar: "100", aReceber: "0" }, despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [compromisso(1)] });
    render(<VisaoGeralFinanceira onNav={vi.fn()} podeLancar={false} />);

    await screen.findAllByText("Compromisso 1");
    expect(screen.queryByRole("button", { name: "Nova operação" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Registrar pagamento" })).toBeNull();
    // A análise por categorias consulta as opções de filtro; a visão geral não
    // deve fazer uma segunda consulta para preparar a liquidação sem permissão.
    expect(obterConfiguracoesFinanceiras).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Expandir calendário" }));
    fireEvent.click(screen.getByRole("button", { name: /Compromisso 1, a pagar/ }));
    expect(screen.getByRole("dialog", { name: "Detalhes do compromisso" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Registrar pagamento" })).toBeNull();
  });

  it("recarrega dashboard e compromissos após liquidar pela visão geral", async () => {
    const parcelaDoSitio = compromisso(1, { propriedadeId: 7, modoFinanceiro: "CONTAS" });
    vi.mocked(listarCompromissos).mockResolvedValue([parcelaDoSitio]);
    vi.mocked(obterDashboardFinanceiro).mockResolvedValue({ periodo: { inicio: "2026-09-01", fim: "2026-09-30" }, saldoGeral: "120", contas, realizado: { entradas: "120", saidas: "25", resultado: "95" }, fluxo: [], compromissos: { aPagar: "100", aReceber: "0" }, despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [parcelaDoSitio] });
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "Registrar pagamento" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Conta" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: /Banco/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar liquidação" }));

    await waitFor(() => expect(liquidarCompromisso).toHaveBeenCalledWith(uid(1), expect.objectContaining({ contaId: uid(1), valor: 100, chave: expect.any(String) }), 7));
    await waitFor(() => expect(obterDashboardFinanceiro).toHaveBeenCalledTimes(2));
    expect(listarCompromissos).not.toHaveBeenCalled();
  });

  it("fecha a liquidação concluída mesmo quando a atualização da tela falha", async () => {
    vi.mocked(listarCompromissos).mockResolvedValue([compromisso(1)]);
    vi.mocked(obterDashboardFinanceiro)
      .mockResolvedValueOnce({ periodo: { inicio: "2026-09-01", fim: "2026-09-30" }, saldoGeral: "120", contas, realizado: { entradas: "120", saidas: "25", resultado: "95" }, fluxo: [], compromissos: { aPagar: "100", aReceber: "0" }, despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [compromisso(1)] })
      .mockRejectedValueOnce(new Error("Falha ao atualizar painel"));
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "Registrar pagamento" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Conta" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: /Banco/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar liquidação" }));

    await waitFor(() => expect(liquidarCompromisso).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog", { name: "Registrar pagamento" })).toBeNull();
    expect(await screen.findByText("Falha ao atualizar painel")).toBeTruthy();
  });

  it("aplica a seleção múltipla e o filtro de vencidos ao calendário e mantém a liquidação disponível", async () => {
    vi.mocked(listarCompromissos).mockResolvedValue([
      compromisso(1, { vencido: true, status: "PARCIAL", saldoPendente: "50", valorLiquidado: "50", numeroParcela: 1, totalParcelas: 2 }),
      compromisso(2), compromisso(3, { tipo: "RECEBER" }), compromisso(4, { status: "LIQUIDADO", saldoPendente: "0" }), compromisso(5, { status: "CANCELADO" }),
    ]);
    render(<CompromissosFinanceiros onNav={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Calendário" }));
    expect(screen.getAllByRole("button", { name: /Compromisso \d, a pagar/ })).toHaveLength(2);
    await abrirFiltrosConsulta();
    fireEvent.click(screen.getByRole("checkbox", { name: "Mostrar somente vencidos" }));
    await aplicarFiltrosConsulta();
    expect(screen.queryByRole("button", { name: /Compromisso 2, a pagar/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Compromisso 1, a pagar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento" }));
    expect(screen.getByRole("dialog", { name: "Registrar pagamento" }).textContent).toContain("(1/2) Compromisso 1");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await abrirFiltrosConsulta();
    fireEvent.click(screen.getByRole("checkbox", { name: "Mostrar somente vencidos" }));
    await aplicarFiltrosConsulta();
    fireEvent.click(within(screen.getByRole("group", { name: "Tipo de compromisso" })).getByRole("button", {name:"A receber"}));
    expect(screen.getByRole("button", { name: /Compromisso 3, a receber/ })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "Tipo de compromisso" })).getByRole("button", {name:"A pagar"}));
    await abrirFiltrosConsulta();
    fireEvent.click(screen.getByRole("button", { name: "Situação dos compromissos" }));
    fireEvent.click(screen.getByRole("option", { name: "Pendente" }));
    fireEvent.click(screen.getByRole("option", { name: "Parcial" }));
    fireEvent.click(screen.getByRole("option", { name: "Liquidado" }));
    fireEvent.keyDown(screen.getAllByRole("dialog").at(-1)!, { key: "Escape" });
    await aplicarFiltrosConsulta();
    expect(screen.getByRole("button", { name: /Compromisso 4, a pagar/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Compromisso 5/ })).toBeNull();
  });

  it("mantém compromissos somente para consulta sem a permissão de lançar", async () => {
    vi.mocked(listarCompromissos).mockResolvedValue([compromisso(1)]);
    render(<CompromissosFinanceiros onNav={vi.fn()} podeLancar={false} />);

    await screen.findAllByText("Compromisso 1");
    expect(screen.queryByRole("button", { name: "Criar a receber" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Criar a pagar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Registrar pagamento" })).toBeNull();
    expect(obterConfiguracoesFinanceiras).not.toHaveBeenCalled();
  });
});

it("o acesso pela rastreabilidade preserva o período e mostra também compromissos cancelados", async () => {
  window.history.replaceState(null, "", "/financeiro/compromissos?inicio=2026-09-12&fim=2026-09-15&situacao=todos");
  vi.mocked(listarCompromissos).mockResolvedValue([compromisso(1), compromisso(2, { status: "CANCELADO" }), compromisso(3, { dataVencimento: "2026-10-15" })]);
  render(<CompromissosFinanceiros onNav={vi.fn()} />);
  await screen.findAllByText("Compromisso 2");
  expect(listarCompromissos).toHaveBeenCalledWith();
  expect(screen.getByRole("button", { name: /^Período de vencimento:/ }).textContent).toContain("12–15 set/26");
  expect(within(screen.getByRole("table", { name: "Compromissos financeiros" })).queryByText("Compromisso 3")).toBeNull();
  const cancelado = within(screen.getByRole("table", {name:"Compromissos financeiros"})).getByText("Compromisso 2").closest("tr")!;
  expect(cancelado.querySelectorAll("td")[4]?.textContent?.replace(/\s/g," ")).toContain("100,00");
  expect(cancelado.querySelectorAll("td")[5]?.textContent?.replace(/\s/g," ")).toContain("0,00");
  expect(within(screen.getByRole("table", { name: "Compromissos financeiros" })).getAllByRole("button", { name: "Registrar pagamento" })).toHaveLength(1);
  expect(screen.getAllByText("Total a pagar")[0].parentElement?.textContent).toContain("100,00");
});


it("paginar o extrato mantém os totais e o gráfico do período completo", async () => {
  vi.mocked(obterExtratoGeral).mockResolvedValue(Array.from({ length: 31 }, (_, i) => movimento(100 + i, 1, "120", "ENTRADA", "RECEBIMENTO")));
  render(<ContasFinanceiras onNav={vi.fn()} />);
  fireEvent.mouseDown(await screen.findByRole("tab", {name:"Análise"}));
  await waitFor(() => expect(total("Entradas no período")).toContain("R$ 3.720,00"));
  fireEvent.mouseDown(screen.getByRole("tab", {name:"Extrato geral"}));
  fireEvent.click(within(screen.getByRole("navigation", { name: "Paginação do extrato geral" })).getByRole("button", { name: "Próxima" }));
  fireEvent.mouseDown(screen.getByRole("tab", {name:"Análise"}));
  expect(total("Entradas no período")).toContain("R$ 3.720,00");
  fireEvent.mouseDown(screen.getByRole("tab", {name:"Extrato geral"}));
  expect(within(screen.getByRole("table", { name: "Extrato geral" })).getAllByRole("row")).toHaveLength(16);
});


it("organiza a visão geral móvel por agenda, análises e contas sem cortar valores", async () => {
  const largura = window.innerWidth;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 391 });
  try {
    vi.mocked(listarCompromissos).mockResolvedValue([compromisso(1)]);
    vi.mocked(obterDashboardFinanceiro).mockResolvedValue({ periodo: { inicio: "2026-09-01", fim: "2026-09-30" }, saldoGeral: "120", contas, realizado: { entradas: "120", saidas: "25", resultado: "95" }, fluxo: [{ data: "2026-09-14", entradas: "120", saidas: "25" }], compromissos: { aPagar: "100", aReceber: "0" }, despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [compromisso(1)] });
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);
    expect(await screen.findByRole("list", { name: "Compromissos prioritários" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Contas e disponibilidade" })).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Análises" }), { button: 0, ctrlKey: false });
    expect(screen.getByRole("heading", { name: "Despesas por categoria" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Tipo do gráfico de receitas e despesas" })).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Contas" }), { button: 0, ctrlKey: false });
    expect(screen.getByRole("heading", { name: "Contas e disponibilidade" })).toBeTruthy();
  } finally { Object.defineProperty(window, "innerWidth", { configurable: true, value: largura }); }
});

it("abre diretamente cada conta, inclusive fora do saldo, e reserva o botão geral para a lista", async () => {
  vi.mocked(obterDashboardFinanceiro).mockResolvedValueOnce({ periodo: { inicio: "2026-01-01", fim: "2026-12-31" }, saldoGeral: "120", contas, realizado: { entradas: "0", saidas: "0", resultado: "0" }, fluxo: [], compromissos: { aPagar: "0", aReceber: "0" }, despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [] });
  const onNav = vi.fn();
  render(<VisaoGeralFinanceira onNav={onNav} />);
  fireEvent.click(await screen.findByRole("button", { name: /Banco.*120,00/ }));
  expect(window.location.pathname).toBe(`/financeiro/contas/${contas[0].id}`);
  expect(new URLSearchParams(window.location.search).get("inicio")).toBe("2026-01-01");
  expect(new URLSearchParams(window.location.search).get("fim")).toBe("2026-12-31");
  expect(onNav).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /1 conta fora do saldo/ }));
  fireEvent.click(screen.getByRole("button", { name: /Caixa.*0,00/ }));
  expect(window.location.pathname).toBe(`/financeiro/contas/${contas[1].id}`);
  fireEvent.click(screen.getByRole("button", { name: "Ver contas e extratos" }));
  expect(onNav).toHaveBeenCalledWith("caixinha");
});

// A consulta continua disponível em tabela; estes cenários verificam suas colunas e comandos.
beforeEach(preferirTabelas);

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { baseFinanceiraVazia } from "./dashboard.fixture";
import { VisaoGeralFinanceira } from "./VisaoGeralFinanceira";
import { descartarRascunhoOperacao, listarLancamentosRealizados, obterConfiguracoesFinanceiras, obterRascunhoOperacao } from "./novo-api";
import { uid } from "../lib/uid.fixture";
import { setPropriedadeAtiva } from "../propriedadeScope";

vi.mock("./novo-api", () => ({
  obterDashboardFinanceiro: vi.fn().mockResolvedValue({
    periodo: { inicio: "2026-09-01", fim: "2026-09-30" }, saldoGeral: "0", contas: [],
    realizado: { entradas: "0", saidas: "0", resultado: "0" }, fluxo: [], compromissos: { aPagar: "0", aReceber: "0" }, despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [],
  }),
  listarCompromissos: vi.fn().mockResolvedValue([]),
  listarLancamentosRealizados: vi.fn().mockResolvedValue([]),
  obterConfiguracoesFinanceiras: vi.fn().mockResolvedValue({ categorias: [], modosPorPropriedade: {} }),
  listarOperacoes: vi.fn().mockResolvedValue([]),
  obterAnaliseCategorias: vi.fn().mockResolvedValue({ total: "0", categorias: [], linhas: [] }),
  obterRascunhoOperacao: vi.fn(),
  descartarRascunhoOperacao: vi.fn().mockResolvedValue(undefined),
}));

const rascunho = { id: uid(8), versao: 1, updatedAt: "2026-09-14T12:00:00Z", documentos: [], dados: {} };

beforeEach(() => {
  window.history.replaceState(null, "", "/financeiro");
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("VisaoGeralFinanceira — nova operação", () => {
  it("abre o formulário direto quando não existe rascunho", async () => {
    vi.mocked(obterRascunhoOperacao).mockResolvedValue(null);
    const onNav = vi.fn();
    render(<VisaoGeralFinanceira onNav={onNav} />);

    fireEvent.click(await screen.findByRole("button", { name: "Nova operação" }));

    await waitFor(() => expect(onNav).toHaveBeenCalledWith("lancar"));
    expect(window.location.pathname).toBe("/financeiro/operacoes/nova");
    expect(screen.queryByRole("heading", { name: "Criar uma nova operação?" })).toBeNull();
  });

  it("pede confirmação e oferece voltar ao rascunho atual sem descartá-lo", async () => {
    vi.mocked(obterRascunhoOperacao).mockResolvedValue(rascunho);
    const onNav = vi.fn();
    render(<VisaoGeralFinanceira onNav={onNav} />);

    fireEvent.click(await screen.findByRole("button", { name: "Nova operação" }));
    expect(await screen.findByRole("heading", { name: "Criar uma nova operação?" })).toBeTruthy();
    expect(onNav).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ver rascunho atual" }));
    expect(onNav).toHaveBeenCalledWith("lancar");
    expect(window.location.pathname).toBe("/financeiro/operacoes/nova");
    expect(descartarRascunhoOperacao).not.toHaveBeenCalled();
  });

  it("descarta o rascunho só depois de confirmado", async () => {
    vi.mocked(obterRascunhoOperacao).mockResolvedValue(rascunho);
    const onNav = vi.fn();
    render(<VisaoGeralFinanceira onNav={onNav} />);

    fireEvent.click(await screen.findByRole("button", { name: "Nova operação" }));
    fireEvent.click(await screen.findByRole("button", { name: "Criar mesmo assim" }));

    await waitFor(() => expect(descartarRascunhoOperacao).toHaveBeenCalledOnce());
    await waitFor(() => expect(onNav).toHaveBeenCalledWith("lancar"));
  });
});

import { obterDashboardFinanceiro, listarOperacoes, type DashboardFinanceiro } from "./novo-api";
import { act } from "@testing-library/react";

describe("Visão geral — período global", () => {
  it("preserva o sítio e o contrato reduzido das opções no pedido HTTP", async () => {
    const api = await vi.importActual<typeof import("./novo-api")>("./novo-api");
    const dados = { categorias: [{ id: uid(1), nome: "Insumos" }], modosPorPropriedade: { 7: "CONTAS" } };
    const pedido = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(dados));
    const controle = new AbortController();
    try {
      const resposta = await api.obterConfiguracoesFinanceiras(7, controle.signal, "visao-geral");
      expect(pedido).toHaveBeenCalledWith("/api/financeiro/configuracoes?visao=geral&produtos=nenhum",
        expect.objectContaining({ signal: controle.signal, headers: expect.objectContaining({ "X-Propriedade-Id": "7" }) }));
      expect(resposta).toEqual(dados);
    } finally { pedido.mockRestore(); }
  });
  it("pede apenas opções da visão geral e cancela a consulta ao sair", async () => {
    const { unmount } = render(<VisaoGeralFinanceira onNav={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compromissos" });
    expect(obterConfiguracoesFinanceiras).toHaveBeenCalledWith(undefined, expect.any(AbortSignal), "visao-geral");
    const sinal = vi.mocked(obterConfiguracoesFinanceiras).mock.calls[0][1];
    expect(sinal?.aborted).toBe(false);
    unmount();
    expect(sinal?.aborted).toBe(true);
  });
  it("uma falha das categorias não impede liquidar com as contas ativas do sítio da parcela", async () => {
    // O seletor nativo do Radix rola até a opção ativa ao abrir no navegador.
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.mocked(obterConfiguracoesFinanceiras).mockRejectedValueOnce(new Error("Categorias indisponíveis"));
    const conta = {
      nome: "Caixa da sede", tipo: "CAIXA" as const, instituicao: null, identificacao: null,
      saldoAbertura: "20", dataSaldoAbertura: "2026-01-01", saldoAtual: "20", ativo: true, incluirNoSaldoGeral: false, temMovimentos: false,
    };
    vi.mocked(obterDashboardFinanceiro).mockResolvedValueOnce({
      periodo: { inicio: "2026-01-01", fim: "2026-12-31" }, saldoGeral: "0",
      contas: [{ ...conta, id: uid(1), propriedadeId: 1 }, { ...conta, id: uid(2), nome: "Outra fazenda", propriedadeId: 2 }],
      realizado: { entradas: "0", saidas: "0", resultado: "0" }, fluxo: [], compromissos: { aPagar: "10", aReceber: "0" },
      despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [{
        id: uid(3), seq: 3, tipo: "PAGAR", propriedadeId: 1, modoFinanceiro: "CONTAS", status: "PENDENTE", valorOriginal: "10",
        saldoPendente: "10", valorLiquidado: "0", vencido: true, dataVencimento: "2026-09-01", numeroParcela: 1, totalParcelas: 1, parceiro: null,
        operacao: { id: uid(4), numero: 4, tipo: "SERVICO", descricao: "Manutenção" },
      }],
    });
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);
    expect(await screen.findByText("Categorias indisponíveis")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar pagamento" }));
    fireEvent.keyDown(await screen.findByRole("combobox", { name: "Conta" }), { key: "Enter" });
    expect(await screen.findByRole("option", { name: /Caixa da sede/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Outra fazenda/ })).toBeNull();
    expect(obterConfiguracoesFinanceiras).toHaveBeenCalledOnce();
  });
  it("preserva o recorte da fonte do assistente ao abrir e ao navegar na mesma tela", async () => {
    window.history.replaceState(null, "", "/financeiro?inicio=2026-09-01&fim=2026-09-30");
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);
    await waitFor(() => expect(obterDashboardFinanceiro).toHaveBeenCalledWith("2026-09-01", "2026-09-30", { base: false }));
    act(() => { window.history.pushState(null, "", "/financeiro?inicio=2026-08-01&fim=2026-08-31"); window.dispatchEvent(new PopStateEvent("popstate")); });
    await waitFor(() => expect(obterDashboardFinanceiro).toHaveBeenCalledWith("2026-08-01", "2026-08-31", { base: false }));
  });
  it("recarrega toda a visão em uma consulta, preserva os dados anteriores durante a atualização e ignora respostas atrasadas", async () => {
    const snapshot = (total: string): DashboardFinanceiro => ({ periodo: { inicio: "2026-01-01", fim: "2026-12-31" }, saldoGeral: "0", contas: [], realizado: { entradas: total, saidas: "0", resultado: total }, fluxo: [], compromissos: { aPagar: "0", aReceber: "0" }, despesasPorCategoria: [], proximosCompromissos: [], base: { ...baseFinanceiraVazia(), volumeEconomico: total, porTipo: [{ tipo: "VENDA", valor: total }] } });
    vi.mocked(obterDashboardFinanceiro).mockResolvedValueOnce(snapshot("321"));
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compromissos" });
    expect(screen.queryByRole("heading", { name: "Despesas realizadas" })).toBeNull();
    expect(listarOperacoes).not.toHaveBeenCalled();
    const headings = Array.from(document.querySelectorAll("h2")).map(h => h.textContent);
    expect(headings.filter(h => ["Compromissos", "Recebimentos e pagamentos", "Contas e disponibilidade", "Despesas por categoria"].includes(h!))).toEqual(["Contas e disponibilidade", "Recebimentos e pagamentos", "Compromissos", "Despesas por categoria"]);
    let resolveOld!: (value: DashboardFinanceiro) => void;
    vi.mocked(obterDashboardFinanceiro).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: /^Período:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ano anterior" }));
    expect(screen.getAllByText("R$ 321,00").length).toBeGreaterThan(0);
    expect(screen.getByText(/Atualizando… Os dados anteriores/)).toBeTruthy();
    expect(document.querySelector("[aria-busy=true][inert]")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Base financeira" })).toBeNull();
    vi.mocked(obterDashboardFinanceiro).mockResolvedValueOnce(snapshot("876"));
    fireEvent.click(screen.getByRole("button", { name: /^Período:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Mês atual" }));
    await screen.findAllByText("R$ 876,00");
    await act(async () => resolveOld(snapshot("999")));
    expect(screen.queryByText("R$ 999,00")).toBeNull();
    expect(screen.getAllByText("R$ 876,00").length).toBeGreaterThan(0);
    expect(obterDashboardFinanceiro).toHaveBeenCalledTimes(3);
  });
  it("mostra erro e permite tentar novamente sem restaurar o período antigo", async () => {
    vi.mocked(obterDashboardFinanceiro).mockRejectedValueOnce(new Error("Falha de rede"));
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Falha de rede");
    expect(screen.queryByRole("heading", { name: "Base financeira" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await screen.findByRole("heading", { name: "Compromissos" });
  });
});


describe("Visão geral — grid operacional", () => {
  it("remove rastreabilidade e volume e abre calendário em modal", async () => {
    render(<VisaoGeralFinanceira onNav={vi.fn()} podeLancar={false} />);
    await screen.findByRole("heading", { name: "Compromissos" });
    expect(screen.queryByText("Rastreabilidade e integridade")).toBeNull();
    expect(screen.queryByText("Sem movimento de conta")).toBeNull();
    expect(screen.queryByText("Volume por tipo de operação")).toBeNull();
    expect(screen.queryByRole("button", { name: "Nova operação" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expandir calendário" }));
    expect(screen.getByRole("dialog", { name: "Calendário de compromissos" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("soma vencidos além das cinco linhas visíveis e usa resultado líquido da API", async () => {
    const compromisso = (i: number) => ({ id: uid(i + 100), seq: i, tipo: "PAGAR" as const, status: "PARCIAL", saldoPendente: "0.10", valorOriginal: "20", valorLiquidado: "19.90", dataVencimento: "2026-01-01", numeroParcela: 1, totalParcelas: 1, vencido: true, parceiro: null, operacao: { id: uid(i + 200), numero: i, tipo: "SERVICO", descricao: `Serviço ${i}` } });
    vi.mocked(obterDashboardFinanceiro).mockResolvedValueOnce({ periodo: { inicio: "2026-01-01", fim: "2026-12-31" }, saldoGeral: "0", contas: [], realizado: { entradas: "10", saidas: "12.33", resultado: "-2.33" }, fluxo: [], compromissos: { aPagar: "0.60", aReceber: "0" }, despesasPorCategoria: [], proximosCompromissos: Array.from({ length: 6 }, (_, i) => compromisso(i)), base: baseFinanceiraVazia() });
    render(<VisaoGeralFinanceira onNav={vi.fn()} />);
    expect(await screen.findByText(/Vencido:.*0,60.*6 itens/)).toBeTruthy();
    expect(screen.getByText(/-R\$.*2,33/)).toBeTruthy();
    expect(screen.getByRole("table", { name: "Compromissos do período" }).querySelectorAll("tbody tr")).toHaveLength(5);
    expect(screen.queryByRole("tab", { name: /Próximos 7 dias/ })).toBeNull();
  });
});

it("indica saldo parcial apenas no consolidado que combina Gastos e Contas", async () => {
  const aviso = "Saldo apenas dos sítios que usam Contas e extratos.";
  const cobertura = { modosPorPropriedade: { 1: "CONTAS", 2: "GASTOS" } } as const;
  try {
    for (const sitio of [null, 1, 2, null]) {
      setPropriedadeAtiva(sitio);
      vi.mocked(obterDashboardFinanceiro).mockResolvedValueOnce({
        periodo: { inicio: "2026-12-01", fim: "2026-12-31" }, saldoGeral: sitio === 2 ? null : "3200",
        contas: sitio === 2 ? [] : [{ id: uid(1), nome: "Conta da sede", propriedadeId: 1, tipo: "BANCO", instituicao: null, identificacao: null,
          saldoAbertura: "3200", dataSaldoAbertura: "2026-12-01", saldoAtual: "3200", incluirNoSaldoGeral: true, ativo: true, temMovimentos: false }],
        realizado: { entradas: "0", saidas: "0", resultado: "0" }, fluxo: [], compromissos: { aPagar: "0", aReceber: "0" },
        despesasPorCategoria: [], base: baseFinanceiraVazia(), proximosCompromissos: [],
      });
      const { unmount } = render(<VisaoGeralFinanceira onNav={vi.fn()} mostraContas={sitio !== 2} cobertura={cobertura} />);
      await screen.findByRole("button", { name: "Ver a pagar" });
      expect(Boolean(screen.queryByText(aviso))).toBe(sitio == null);
      expect(Boolean(screen.queryByText("Contas e disponibilidade"))).toBe(sitio !== 2);
      expect(screen.queryAllByText(/R\$\s*3\.200,00/)).toHaveLength(sitio === 2 ? 0 : 2);
      unmount();
    }
    setPropriedadeAtiva(null);
    render(<VisaoGeralFinanceira onNav={vi.fn()} cobertura={{ modosPorPropriedade: { 1: "CONTAS" } }} />);
    await screen.findByText("Contas e disponibilidade");
    expect(screen.queryByText(aviso)).toBeNull();
  } finally {
    setPropriedadeAtiva(null);
  }
});

it("reúne os indicadores realizados no topo e abre a lista de compromissos sem navegar", async () => {
  render(<VisaoGeralFinanceira onNav={vi.fn()} />);
  const pagar = await screen.findByRole("button", { name: "Ver a pagar" });
  expect(screen.queryByText(/^Saldo disponível ·/)).toBeNull();
  const recebimentos = screen.getByRole("button", { name: "Ver recebimentos" });
  const pagamentos = screen.getByRole("button", { name: "Ver pagamentos" });
  const resumo = recebimentos.parentElement;
  expect(resumo).toBe(pagamentos.parentElement);
  expect(recebimentos.compareDocumentPosition(screen.getByRole("heading", { name: "Recebimentos e pagamentos" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const caminho = window.location.pathname;
  fireEvent.click(pagar);
  expect(await screen.findByRole("dialog", { name: "Compromissos a pagar" })).toBeTruthy();
  expect(window.location.pathname).toBe(caminho);
});

it.each(["CONTAS", "GASTOS"] as const)("abre o mesmo detalhe de pagamentos com as datas do painel em %s", async modo => {
  window.history.replaceState(null, "", "/financeiro?inicio=2026-10-01&fim=2026-10-31");
  render(<VisaoGeralFinanceira onNav={vi.fn()} mostraContas={modo === "CONTAS"} cobertura={{ modosPorPropriedade: { 2: modo } }} />);
  fireEvent.click(await screen.findByRole("button", { name: "Ver pagamentos" }));
  expect(await screen.findByRole("dialog", { name: "Últimos pagamentos" })).toBeTruthy();
  expect(listarLancamentosRealizados).toHaveBeenCalledWith("2026-10-01", "2026-10-31");
});


it.each([true, false])("exibe somente as abas disponíveis no celular (Contas: %s)", async mostraContas => {
  const largura = window.innerWidth;
  window.innerWidth = 390;
  try {
    render(<VisaoGeralFinanceira onNav={vi.fn()} podeLancar={false} mostraContas={mostraContas} />);
    const abas = within(await screen.findByRole("tablist", { name: "Seções da visão geral" }));
    expect(abas.getAllByRole("tab").map(aba => aba.textContent)).toEqual(mostraContas ? ["Agenda", "Análises", "Contas"] : ["Agenda", "Análises"]);
    expect(screen.queryByRole("button", { name: "Nova operação" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Período:/ })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Ver recebimentos" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Ver pagamentos" })).toHaveLength(1);
  } finally {
    window.innerWidth = largura;
  }
});

it("abre a Agenda se a aba Contas ficar indisponível no celular e preserva a seleção de Análises", async () => {
  const largura = window.innerWidth;
  window.innerWidth = 390;
  try {
    const onNav = vi.fn();
    const tela = (mostraContas: boolean) => <VisaoGeralFinanceira onNav={onNav} mostraContas={mostraContas} />;
    const { rerender } = render(tela(true));
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Contas" }));
    expect(screen.getByRole("tab", { name: "Contas", selected: true })).toBeTruthy();
    expect(screen.getByText("Contas e disponibilidade")).toBeTruthy();

    rerender(tela(false));
    expect(screen.queryByRole("tab", { name: "Contas" })).toBeNull();
    expect(screen.queryByText("Contas e disponibilidade")).toBeNull();
    expect(screen.getByRole("tab", { name: "Agenda", selected: true })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Compromissos" })).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Análises" }));
    rerender(tela(true));
    expect(screen.getByRole("tab", { name: "Análises", selected: true })).toBeTruthy();
  } finally {
    window.innerWidth = largura;
  }
});

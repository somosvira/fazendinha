import { guardarPropriedadesConhecidas } from "../api/propriedadesConhecidas";
import { preferirTabelas } from "@/lib/visualizacao.fixture";
import { alterarControle, alterarFiltroAdicional, opcoesDoCampo } from "../lib/controles.fixture";
// @vitest-environment jsdom
import { dimensionarGraficos } from "../lib/graficos.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { ContasFinanceiras } from "./ContasFinanceiras";
import { EVENTO_CONFIGURACAO_GASTOS, obterCoberturaModosFinanceiros, obterConfiguracoesFinanceiras, obterExtratoConta, obterExtratoGeral, transferir } from "./novo-api";
import { PrivacidadeFinanceiraContexto, useCoberturaFinanceira } from "./privacidadeFinanceira";
import { uid } from "../lib/uid.fixture";
import { periodoDoAnoAtual } from "./lib/periodo";

vi.mock("./novo-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./novo-api")>()),
  obterConfiguracoesFinanceiras: vi.fn(),
  obterCoberturaModosFinanceiros: vi.fn(),
  obterExtratoConta: vi.fn(),
  obterExtratoGeral: vi.fn().mockResolvedValue([]),
  transferir: vi.fn(),
}));

beforeEach(dimensionarGraficos);
beforeEach(() => {
  window.history.replaceState(null, "", "/financeiro/contas");
  vi.clearAllMocks();
  vi.mocked(obterExtratoConta).mockResolvedValue([]);
  vi.mocked(obterExtratoGeral).mockResolvedValue([]);
  vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({
    contas: [
      { id: uid(1), nome: "Banco principal", tipo: "BANCO", instituicao: "Banco A", identificacao: "001", saldoAbertura: "100", dataSaldoAbertura: "2026-09-01", saldoAtual: "100", incluirNoSaldoGeral: true, ativo: true, temMovimentos: false },
      { id: uid(2), nome: "Caixa auxiliar", tipo: "CAIXA", instituicao: null, identificacao: null, saldoAbertura: "50", dataSaldoAbertura: "2026-09-01", saldoAtual: "50", incluirNoSaldoGeral: true, ativo: true, temMovimentos: false },
      { id: uid(3), nome: "Conta inativa", tipo: "APLICACAO", instituicao: null, identificacao: null, saldoAbertura: "20", dataSaldoAbertura: "2026-09-01", saldoAtual: "20", incluirNoSaldoGeral: true, ativo: false, temMovimentos: false },
    ],
    parceiros: [], categorias: [], centrosCusto: [], produtos: [],
  });
});

afterEach(() => { cleanup(); guardarPropriedadesConhecidas([]); });

describe("ContasFinanceiras — cadastros ativos", () => {
  it("no celular resume a conta, preserva os avisos e abre o extrato ao tocar no saldo", async () => {
    vi.stubGlobal("innerWidth", 320);
    try {
      const config = await obterConfiguracoesFinanceiras();
      config.contas[0] = { ...config.contas[0], saldoAtual: "-125.50", incluirNoSaldoGeral: false };
      vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue(config);
      render(<ContasFinanceiras onNav={vi.fn()} />);
      const lista = within(await screen.findByRole("list", { name: "Contas financeiras" }));
      const banco = within(lista.getByRole("button", { name: /Banco principal/ }).closest("li")!);
      expect(banco.getByText("Banco A")).toBeTruthy();
      expect(banco.getByText("Fora do saldo geral")).toBeTruthy();
      expect(lista.getByText("Inativa")).toBeTruthy();
      expect(lista.queryByText("Sem movimentações")).toBeNull();
      fireEvent.click(banco.getByText(/-R\$\s*125,50/));
      await waitFor(() => expect(obterExtratoConta).toHaveBeenLastCalledWith(uid(1)));
      expect(window.location.pathname).toBe(`/financeiro/contas/${uid(1)}`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("não oferece conta inativa na transferência", async () => {
    render(<ContasFinanceiras onNav={vi.fn()} />);

    expect((await screen.findAllByText("Banco principal")).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Ver conta Conta inativa" })[0]).toBeTruthy();
    expect(obterExtratoConta).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Transferir" }));
    expect(await screen.findByRole("heading", { name: "Nova transferência" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Conta de origem"));
    expect(screen.getAllByRole("option", { name: /Banco principal/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("option", { name: /Caixa auxiliar/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("option", { name: /Conta inativa/ })).toBeNull();
  });
  it("permite consultar o histórico de uma conta inativa", async () => {
    render(<ContasFinanceiras onNav={vi.fn()} />);
    fireEvent.click((await screen.findAllByRole("link", { name: "Ver conta Conta inativa" }))[0]);
    expect(window.location.pathname).toBe(`/financeiro/contas/${uid(3)}`);
    await waitFor(() => expect(obterExtratoConta).toHaveBeenLastCalledWith(uid(3)));
    expect(screen.getAllByRole("heading", { name: "Conta inativa" })).toBeTruthy();
  });

  it("filtra a tabela de contas por busca, tipo, instituição e situação", async () => {
    render(<ContasFinanceiras onNav={vi.fn()} />);
    const secao = await screen.findByRole("region", { name: "Contas" });
    const tabela = () => within(secao).queryByRole("table", { name: "Contas financeiras" });
    await alterarControle(within(secao).getByLabelText("Buscar conta"), { target: { value: "001" } });
    expect(within(tabela()!).getByText("Banco principal")).toBeTruthy();
    expect(within(tabela()!).queryByText("Caixa auxiliar")).toBeNull();
    await alterarControle(within(secao).getByLabelText("Buscar conta"), { target: { value: "" } });
    await alterarFiltroAdicional("Filtrar tipo de conta", "CAIXA", secao);
    expect(within(tabela()!).getByText("Caixa auxiliar")).toBeTruthy();
    await alterarFiltroAdicional("Filtrar tipo de conta", "", secao);
    await alterarFiltroAdicional("Filtrar por instituição", "Banco A", secao);
    expect(within(tabela()!).getByText("Banco principal")).toBeTruthy();
    await alterarFiltroAdicional("Filtrar situação da conta", "INATIVA", secao);
    expect(within(secao).getByText("Nenhuma conta encontrada para os filtros selecionados.")).toBeTruthy();
  });
});

it("abre uma conta diretamente e não substitui uma conta inexistente", async () => {
  window.history.replaceState(null, "", `/financeiro/contas/${uid(2)}`);
  render(<ContasFinanceiras onNav={vi.fn()} />);
  await waitFor(() => expect(obterExtratoConta).toHaveBeenLastCalledWith(uid(2)));
  fireEvent.click(screen.getByRole("link", { name: /Voltar para contas/ }));
  expect(window.location.pathname).toBe("/financeiro/contas");
  expect(screen.getAllByRole("link", { name: "Ver conta Banco principal" })[0]).toBeTruthy();
  cleanup();
  vi.mocked(obterExtratoConta).mockClear();
  window.history.replaceState(null, "", `/financeiro/contas/${uid(999)}`);
  render(<ContasFinanceiras onNav={vi.fn()} />);
  expect(await screen.findByText("Esta conta não está disponível na fazenda selecionada.")).toBeTruthy();
  expect(obterExtratoConta).not.toHaveBeenCalled();
});

it("localiza o movimento do endereço depois de carregar o extrato", async () => {
  const scroll = vi.fn();
  const originalScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  const rects = vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  window.history.replaceState(null, "", `/financeiro/contas/${uid(1)}#movimento-${uid(42)}`);
  vi.mocked(obterExtratoConta).mockResolvedValue([{ id: uid(42), seq: 42, direcao: "ENTRADA", valor: "10", transacao: { id: uid(4), seq: 4, tipo: "RECEBIMENTO", status: "CONFIRMADA", data: "2026-09-13", descricao: "Movimento alvo", formaPagamento: null, parceiro: null, operacao: null } }]);
  try {
    render(<ContasFinanceiras onNav={vi.fn()} />);
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "center" }));
    expect(document.activeElement?.getAttribute("data-ancora")).toBe(`movimento-${uid(42)}`);
  } finally { rects.mockRestore(); HTMLElement.prototype.scrollIntoView = originalScroll; }
});

it("reabre um movimento de outro ano pelo histórico sem ignorar um período explícito", async () => {
  const base = `/financeiro/contas/${uid(1)}`;
  const alvo = `#movimento-${uid(42)}`;
  const antigo = Number(periodoDoAnoAtual().inicio.slice(0, 4)) - 1;
  vi.mocked(obterExtratoConta).mockResolvedValue([{ id: uid(42), seq: 42, direcao: "ENTRADA", valor: "10",
    transacao: { id: uid(4), seq: 4, tipo: "RECEBIMENTO", status: "CONFIRMADA", data: `${antigo}-09-13`,
      descricao: "Recebimento histórico", formaPagamento: null, parceiro: null, operacao: null } }]);
  window.history.replaceState(null, "", base);
  render(<ContasFinanceiras onNav={vi.fn()} />);
  await screen.findByText("Nenhum movimento desta conta no período selecionado.");
  const linha = () => document.querySelector(`[data-ancora="movimento-${uid(42)}"]`);
  expect(linha()).toBeNull();
  const navegar = (sufixo: string) => act(() => {
    window.history.replaceState(null, "", base + sufixo);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  navegar(alvo);
  await waitFor(() => expect(linha()).toBeTruthy());
  navegar(`?inicio=${antigo}-01-01${alvo}`);
  expect(linha()).toBeNull();
  navegar(`?inicio=invalido&fim=${antigo}-09-30${alvo}`);
  expect(linha()).toBeNull();
  navegar("#movimento-a");
  expect(linha()).toBeNull();
  navegar(`?inicio=${antigo}-01-01&fim=${antigo}-01-31${alvo}`);
  expect(linha()).toBeNull();
  navegar(`?inicio=&fim=${alvo}`);
  expect(linha()).toBeTruthy();
  navegar("");
  expect(linha()).toBeNull();
});

it("identifica no extrato que a reversão veio do cancelamento de uma operação e linka de volta", async () => {
  window.history.replaceState(null, "", `/financeiro/contas/${uid(1)}?inicio=2026-09-01&fim=2026-09-30`);
  vi.mocked(obterExtratoConta).mockResolvedValue([
    { id: uid(50), seq: 50, direcao: "ENTRADA", valor: "60", transacao: { id: uid(9), seq: 9, tipo: "REVERSAO", status: "CONFIRMADA", data: "2026-09-20", descricao: "Cancelamento da operação #5: fornecedor errado", formaPagamento: null, parceiro: null, operacao: { id: uid(5), numero: 5, descricao: "Compra de ração", tipo: "COMPRA_ESTOQUE" }, reversaoDe: { tipo: "PAGAMENTO" } } },
  ]);
  render(<ContasFinanceiras onNav={vi.fn()} />);
  expect((await screen.findAllByText(/Estorno pelo cancelamento da OP-0005/)).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("link", { name: "OP-0005" }).length).toBeGreaterThan(0);
});


it("abre a página que contém o movimento indicado no endereço", async () => {
  const scroll = vi.fn();
  const originalScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  const rects = vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  const itens = Array.from({ length: 20 }, (_, i) => ({ id: uid(100 + i), seq: i + 1, direcao: "ENTRADA" as const, valor: "10", transacao: { id: uid(200 + i), seq: i + 1, tipo: "RECEBIMENTO", status: "CONFIRMADA", data: "2026-09-13", descricao: `Movimento paginado ${i + 1}`, formaPagamento: null, parceiro: null, operacao: null } }));
  vi.mocked(obterExtratoConta).mockResolvedValue(itens);
  window.history.replaceState(null, "", `/financeiro/contas/${uid(1)}#movimento-${itens[17].id}`);
  try {
    render(<ContasFinanceiras onNav={vi.fn()} />);
    await waitFor(() => expect(document.activeElement?.getAttribute("data-ancora")).toBe(`movimento-${itens[17].id}`));
    const tabela = within(screen.getByRole("table", { name: "Extrato de Banco principal" }));
    expect(tabela.getAllByRole("row")).toHaveLength(6);
    expect(tabela.queryByText("Movimento paginado 1")).toBeNull();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Paginação do extrato da conta" })).getByRole("button", { name: "Anterior" }));
    expect(tabela.getByText("Movimento paginado 1")).toBeTruthy();
  } finally { rects.mockRestore(); HTMLElement.prototype.scrollIntoView = originalScroll; }
});


it("pagina contas e busca em todos os registros antes de paginar", async () => {
  const cfg = await obterConfiguracoesFinanceiras();
  vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({ ...cfg, contas: Array.from({ length: 17 }, (_, i) => ({ ...cfg.contas[0], id: uid(i + 1), nome: `Conta ${String(i + 1).padStart(2, "0")}` })) });
  render(<ContasFinanceiras onNav={vi.fn()} />);
  const tabela = within(await screen.findByRole("table", { name: "Contas financeiras" }));
  expect(tabela.getAllByRole("row")).toHaveLength(16);
  fireEvent.click(within(screen.getByRole("navigation", { name: "Paginação das contas" })).getByRole("button", { name: "Próxima" }));
  expect(tabela.getByText("Conta 17")).toBeTruthy();
  expect(tabela.queryByText("Conta 01")).toBeNull();
  await alterarControle(screen.getByLabelText("Buscar conta"), { target: { value: "Conta 01" } });
  expect(tabela.getByText("Conta 01")).toBeTruthy();
  expect(screen.queryByRole("navigation", { name: "Paginação das contas" })).toBeNull();
  expect(screen.getByText(/Saldo da consulta · 1 conta$/)).toBeTruthy();
});


it("mantém fluxo consolidado independente dos filtros dentro do extrato", async () => {
  const transacao = { id: uid(70), seq: 70, tipo: "RECEBIMENTO", status: "CONFIRMADA", data: periodoDoAnoAtual().inicio, descricao: "Recebimento no banco", formaPagamento: null, parceiro: null, operacao: null };
  const config = await obterConfiguracoesFinanceiras();
  vi.mocked(obterExtratoGeral).mockResolvedValue([
    { id: uid(71), seq: 71, contaId: uid(1), conta: config.contas[0], direcao: "ENTRADA", valor: "25", transacao },
    { id: uid(72), seq: 72, contaId: uid(2), conta: config.contas[1], direcao: "ENTRADA", valor: "10", transacao: { ...transacao, id: uid(73), descricao: "Recebimento no caixa" } },
  ]);
  render(<ContasFinanceiras onNav={vi.fn()} />);
  await screen.findByRole("region", { name: "Contas" });
  expect(obterExtratoGeral).not.toHaveBeenCalled();
  expect(screen.queryByRole("region", { name: "Gráfico de entradas e saídas" })).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Análise" }));
  const grafico = await screen.findByRole("region", { name: "Gráfico de entradas e saídas" });
  fireEvent.click(screen.getByText("Barras"));
  expect(screen.queryByRole("button", { name: "Mostrar receitas e despesas" })).toBeNull();
  expect(screen.queryByText(/Todas as contas da fazenda; inclui contas/)).toBeNull();
  const abrirValores = screen.getByRole("button", { name: "Ver valores por mês" });
  abrirValores.focus();
  fireEvent.click(abrirValores);
  const modalValores = await screen.findByRole("dialog", { name: "Valores por mês" });
  expect(within(modalValores).getByRole("table", { name: "Valores de entradas e saídas por mês" })).toBeTruthy();
  fireEvent.keyDown(modalValores, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Valores por mês" })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(abrirValores));
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Extrato geral" }));
  expect(grafico.isConnected).toBe(false);
  const secaoExtrato = document.getElementById("extrato-geral")!;
  await alterarFiltroAdicional("Filtrar por conta", uid(1), secaoExtrato);
  const extrato = within(screen.getByRole("table", { name: "Extrato geral" }));
  expect(extrato.queryByText("Recebimento no caixa")).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Análise" }));
  const reaberto = await screen.findByRole("region", { name: "Gráfico de entradas e saídas" });
  expect(obterExtratoGeral).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Barras").getAttribute("data-state")).toBe("on");
  expect(within(reaberto).getByRole("list", { name: "Valores do gráfico" }).textContent).toContain("35,00");
  fireEvent.click(screen.getByText("Linhas"));
  await waitFor(() => expect(within(reaberto).getByRole("list", { name: "Totais acumulados do gráfico" }).textContent).toContain("35,00"));
  fireEvent.mouseDown(screen.getByRole("tab", { name: /^Contas$/ }));
  expect(screen.queryByRole("navigation", { name: "Paginação das contas" })).toBeNull();
});

it("breadcrumb mantém o período ao abrir a conta e retornar ao consolidado", async () => {
  window.history.replaceState(null, "", "/financeiro/contas?inicio=2026-09-01&fim=2026-09-30");
  render(<ContasFinanceiras onNav={vi.fn()} />);
  fireEvent.click((await screen.findAllByRole("link", { name: "Ver conta Banco principal" }))[0]);
  await waitFor(() => expect(obterExtratoConta).toHaveBeenLastCalledWith(uid(1)));
  expect(screen.getByRole("navigation", { name: "Caminho da página" }).textContent).toContain("Banco principal");
  expect(screen.getByRole("link", { name: "Voltar para contas" }).getAttribute("href")).toBe("/financeiro/contas?inicio=2026-09-01&fim=2026-09-30");
  fireEvent.click(screen.getByRole("link", { name: "Voltar para contas" }));
  expect(window.location.search).toBe("?inicio=2026-09-01&fim=2026-09-30");
});


it("identifica homônimas por sítio e descarta o destino ao trocar a origem de sítio", async () => {
  const config = await obterConfiguracoesFinanceiras();
  const [banco, caixa] = config.contas;
  config.contas = [
    { ...banco, propriedadeId: 1 },
    { ...caixa, propriedadeId: 1, temMovimentos: true },
    { ...banco, id: uid(4), propriedadeId: 2 },
  ];
  vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue(config);
  guardarPropriedadesConhecidas([
    { id: 1, nome: "Sede", ativo: true, principal: true },
    { id: 2, nome: "Serra", ativo: true, principal: false },
  ]);
  render(<ContasFinanceiras onNav={vi.fn()} />);
  const tabela = within(await screen.findByRole("table", { name: "Contas financeiras" }));
  expect(tabela.getByText("Banco principal · Sede")).toBeTruthy();
  expect(tabela.getByText("Banco principal · Serra")).toBeTruthy();
  expect(tabela.getByText("Descrição indisponível")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Transferir" }));
  const modal = within(screen.getByRole("dialog", { name: "Nova transferência" }));
  const origem = modal.getByLabelText("Conta de origem");
  const destino = modal.getByLabelText("Conta de destino");
  await alterarControle(origem, { target: { value: uid(1) } });
  expect(opcoesDoCampo(destino).filter(o => o !== "Selecione")).toEqual(["Caixa auxiliar · Sede"]);
  await alterarControle(destino, { target: { value: uid(2) } });
  await alterarControle(origem, { target: { value: uid(4) } });
  expect(destino.textContent).not.toContain("Caixa auxiliar");
  expect(destino.hasAttribute("disabled")).toBe(true);
  expect(modal.getByText("Não há outra conta ativa neste sítio.")).toBeTruthy();
  expect(transferir).not.toHaveBeenCalled();
});

it("confirma a transferência pelo rodapé associado ao formulário", async () => {
  vi.mocked(transferir).mockResolvedValue({ id: uid(90) });
  render(<ContasFinanceiras onNav={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Transferir" }));
  const dialogo = screen.getByRole("dialog", { name: "Nova transferência" });
  await alterarControle(within(dialogo).getByRole("combobox", { name: "Conta de origem" }), { target: { value: uid(1) } });
  await alterarControle(within(dialogo).getByRole("combobox", { name: "Conta de destino" }), { target: { value: uid(2) } });
  fireEvent.change(within(dialogo).getByLabelText("Valor"), { target: { value: "25" } });
  fireEvent.change(within(dialogo).getByLabelText("Data da transferência"), { target: { value: "2026-09-10" } });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar transferência" }));
  await waitFor(() => expect(transferir).toHaveBeenCalledWith({
    chave: expect.any(String), contaOrigemId: uid(1), contaDestinoId: uid(2), valor: 25, data: "2026-09-10", descricao: "Transferência entre contas",
  }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nova transferência" })).toBeNull());
  expect(obterExtratoGeral).not.toHaveBeenCalled();
});

it("após gravar, uma falha ao reler saldos pede só a consulta e esconde valores antigos", async () => {
  vi.mocked(transferir).mockResolvedValue({ id: uid(90) });
  render(<ContasFinanceiras onNav={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Transferir" }));
  const modal = within(screen.getByRole("dialog", { name: "Nova transferência" }));
  await alterarControle(modal.getByLabelText("Conta de origem"), { target: { value: uid(1) } });
  await alterarControle(modal.getByLabelText("Conta de destino"), { target: { value: uid(2) } });
  fireEvent.change(modal.getByLabelText("Valor"), { target: { value: "25" } });
  vi.mocked(obterConfiguracoesFinanceiras).mockRejectedValueOnce(new Error("Offline"));
  fireEvent.click(modal.getByRole("button", { name: "Registrar transferência" }));
  await screen.findByText("Transferência registrada. Não foi possível atualizar os saldos.");
  expect(screen.queryByRole("region", { name: "Saldo geral atual" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Transferir" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByRole("region", { name: "Saldo geral atual" });
  expect(obterConfiguracoesFinanceiras).toHaveBeenCalledTimes(3);
  expect(transferir).toHaveBeenCalledTimes(1);
  expect(obterExtratoGeral).not.toHaveBeenCalled();
});

it("repete a chave se perder a resposta e cria outra para uma transferência deliberada igual", async () => {
  vi.mocked(transferir).mockRejectedValueOnce(new Error("Resposta perdida")).mockResolvedValue({ id: uid(90) });
  render(<ContasFinanceiras onNav={vi.fn()} />);
  const preencher = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Transferir" }));
    const modal = within(screen.getByRole("dialog", { name: "Nova transferência" }));
    await alterarControle(modal.getByLabelText("Conta de origem"), { target: { value: uid(1) } });
    await alterarControle(modal.getByLabelText("Conta de destino"), { target: { value: uid(2) } });
    fireEvent.change(modal.getByLabelText("Valor"), { target: { value: "1000" } });
    return modal.getByRole("button", { name: "Registrar transferência" });
  };
  const confirmar = await preencher();
  fireEvent.click(confirmar);
  await waitFor(() => expect((confirmar as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(confirmar);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(await preencher());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const chamadas = vi.mocked(transferir).mock.calls.map(([dados]) => dados as { chave: string });
  expect(chamadas).toHaveLength(3);
  expect(chamadas[0].chave).toBeTruthy();
  expect(chamadas[1]).toEqual(chamadas[0]);
  expect(chamadas[2].chave).not.toBe(chamadas[0].chave);
});

it("mantém o saldo geral independente da consulta e preserva busca ao alternar abas", async () => {
  render(<ContasFinanceiras onNav={vi.fn()} />);
  const saldo = await screen.findByRole("region", { name: "Saldo geral atual" });
  expect(saldo.textContent).toContain("150,00");
  expect(screen.queryByText(/^Saldo da consulta/)).toBeNull();
  await alterarControle(screen.getByLabelText("Buscar conta"), { target: { value: "Caixa" } });
  expect(screen.getByText("Saldo da consulta · 1 conta").parentElement?.textContent).toContain("50,00");
  expect(saldo.textContent).toContain("150,00");
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Extrato geral" }));
  expect(new URLSearchParams(window.location.search).get("aba")).toBe("extrato");
  expect(screen.queryByRole("region", { name: "Contas" })).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: /^Contas$/ }));
  expect((screen.getByLabelText("Buscar conta") as HTMLInputElement).value).toBe("Caixa");
  expect(screen.getByText("Saldo da consulta · 1 conta")).toBeTruthy();
});

it("abre links de natureza no extrato e acompanha a aba no histórico", async () => {
  window.history.replaceState(null, "", "/financeiro/contas?natureza=pagamentos&inicio=&fim=");
  render(<ContasFinanceiras onNav={vi.fn()} />);
  await screen.findByRole("heading", { name: "Contas e extratos" });
  expect(screen.getByRole("tab", { name: "Extrato geral" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Análise" }));
  expect(new URLSearchParams(window.location.search).get("natureza")).toBe("pagamentos");
  expect(new URLSearchParams(window.location.search).get("inicio")).toBe("");
  window.history.replaceState(null, "", "/financeiro/contas?aba=contas");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("tab", { name: /^Contas$/ }).getAttribute("aria-selected")).toBe("true");
});

it("retorna à aba do extrato com período e movimento preservados", async () => {
  window.history.replaceState(null, "", "/financeiro/contas?aba=extrato&inicio=2026-09-01&fim=2026-09-30");
  const config = await obterConfiguracoesFinanceiras();
  const movimento = { id: uid(81), seq: 81, direcao: "ENTRADA" as const, valor: "25", transacao: { id: uid(80), seq: 80, tipo: "RECEBIMENTO", status: "CONFIRMADA", data: "2026-09-13", descricao: "Movimento da consulta geral", formaPagamento: null, parceiro: null, operacao: null } };
  vi.mocked(obterExtratoGeral).mockResolvedValue([{ ...movimento, contaId: uid(1), conta: config.contas[0] }]);
  vi.mocked(obterExtratoConta).mockResolvedValue([movimento]);
  render(<ContasFinanceiras onNav={vi.fn()} />);
  const tabela = await screen.findByRole("table", { name: "Extrato geral" });
  fireEvent.click(within(tabela).getByText("Movimento da consulta geral"));
  await waitFor(() => expect(obterExtratoConta).toHaveBeenLastCalledWith(uid(1)));
  expect(window.location.hash).toBe(`#movimento-${uid(81)}`);
  expect(new URLSearchParams(window.location.search).get("inicio")).toBe("2026-09-01");
  fireEvent.click(screen.getByRole("link", { name: "Voltar para contas" }));
  expect(screen.getByRole("tab", { name: "Extrato geral" }).getAttribute("aria-selected")).toBe("true");
});

// A consulta continua disponível em tabela; estes cenários verificam suas colunas e comandos.
beforeEach(preferirTabelas);

it("oculta o sítio alterado no Consolidado enquanto mantém o outro e ignora a resposta antiga", async () => {
  const config = await obterConfiguracoesFinanceiras();
  config.contas = config.contas.slice(0, 2).map((conta, indice) => ({ ...conta, propriedadeId: indice + 1 }));
  config.contas[1].ultimaOperacao = { tipo: "PAGAMENTO", descricao: "Último pagamento cruzado", data: "2026-12-05", propriedadeId: 1 };
  vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue(config);
  const modosIniciais = { modosPorPropriedade: { 1: "CONTAS", 2: "CONTAS" } } as const;
  const modosAtualizados = { modosPorPropriedade: { 1: "GASTOS", 2: "CONTAS" } } as const;
  let responderAntiga!: (dados: typeof modosIniciais) => void;
  let responderAtual!: (dados: typeof modosAtualizados) => void;
  vi.mocked(obterCoberturaModosFinanceiros)
    .mockResolvedValueOnce(modosIniciais)
    .mockImplementationOnce(() => new Promise(resolve => { responderAntiga = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { responderAtual = resolve; }));

  function Tela() {
    const privacidade = useCoberturaFinanceira("usuario", 0);
    return <PrivacidadeFinanceiraContexto.Provider value={privacidade}><ContasFinanceiras onNav={vi.fn()} /></PrivacidadeFinanceiraContexto.Provider>;
  }

  render(<Tela />);
  const saldo = () => within(screen.getByRole("region", { name: "Saldo geral atual" }));
  const contaA = () => screen.queryAllByRole("link", { name: /^Ver conta Banco principal/ })[0] ?? null;
  const contaB = () => screen.queryAllByRole("link", { name: /^Ver conta Caixa auxiliar/ })[0] ?? null;
  await waitFor(() => expect(contaA()).toBeTruthy());
  expect(contaB()).toBeTruthy();
  expect(saldo().getByText(/150,00/)).toBeTruthy();
  expect(screen.queryAllByText("Último pagamento cruzado").length).toBeGreaterThan(0);

  const secao = screen.getByRole("region", { name: "Contas" });
  await alterarFiltroAdicional("Filtrar por instituição", "Banco A", secao);
  expect(within(secao).getByText("Instituição: Banco A")).toBeTruthy();

  // Uma consulta anterior à mudança pode concluir depois do aviso.
  act(() => window.dispatchEvent(new CustomEvent(EVENTO_CONFIGURACAO_GASTOS, { detail: { propriedadeId: 1, modo: "CONTAS" } })));
  act(() => window.dispatchEvent(new StorageEvent("storage", {
    key: EVENTO_CONFIGURACAO_GASTOS,
    newValue: JSON.stringify({ propriedadeId: 1, modo: "GASTOS" }),
  })));
  expect(contaA()).toBeNull();
  expect(contaB()).toBeTruthy();
  expect(saldo().getByText(/50,00/)).toBeTruthy();
  expect(screen.queryAllByText("Último pagamento cruzado")).toHaveLength(0);
  expect(within(secao).queryByText("Instituição: Banco A")).toBeNull();

  await act(async () => responderAtual(modosAtualizados));
  await act(async () => responderAntiga(modosIniciais));

  expect(contaA()).toBeNull();
  expect(contaB()).toBeTruthy();
  expect(saldo().queryByText(/150,00/)).toBeNull();
  expect(screen.queryAllByText("Último pagamento cruzado")).toHaveLength(0);
  expect(saldo().getByText(/50,00/)).toBeTruthy();
  expect(vi.mocked(obterCoberturaModosFinanceiros).mock.calls[1]?.[0]?.aborted).toBe(true);
});

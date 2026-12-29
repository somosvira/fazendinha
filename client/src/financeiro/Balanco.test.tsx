// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Balanco from "./Balanco";
import { listarPropriedades } from "../api/propriedades";
import { descricaoLancamento } from "./balanco-calculos";
import { listarLancamentosBalanco, obterDetalheLancamentoBalanco, type ConsultaBalanco, type LancamentoBalanco } from "./novo-api";

vi.mock("../api/propriedades", () => ({ listarPropriedades: vi.fn() }));
vi.mock("./novo-api", () => ({ listarLancamentosBalanco: vi.fn(), obterDetalheLancamentoBalanco: vi.fn() }));
vi.mock("recharts", async importar => {
  const recharts = await importar<typeof import("recharts")>();
  // O DOM de teste não mede a caixa. A série e os rótulos acessíveis seguem reais.
  return { ...recharts, ResponsiveContainer: () => null };
});

const PORTA_DESKTOP = 1280;
const URL_BALANCO = "/financeiro/balanco?inicio=2026-12-01&fim=2026-12-31";

beforeEach(() => {
  window.history.replaceState(null, "", URL_BALANCO);
  vi.stubGlobal("innerWidth", PORTA_DESKTOP);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

const registro = (seq: number, campos: Partial<LancamentoBalanco> = {}): LancamentoBalanco => ({
  id: `l${seq}`, seq, data: "2026-12-04T00:00:00.000Z", tipo: "PAGAMENTO",
  status: "CONFIRMADA", campo: "saidas", valorRealizado: "0.20", propriedadeId: 1,
  descricao: `Lançamento ${seq}`, bancoReferencia: null, parceiro: null, operacao: null,
  reversaoDeId: null, parcelas: [], ...campos,
});

const consultaBalanco = (itens: LancamentoBalanco[], campos: Partial<ConsultaBalanco> = {}): ConsultaBalanco => ({
  itens, total: itens.length, pagina: 1, porPagina: 15, totalPeriodo: itens.length,
  bancos: [], totais: { entradas: "0", saidas: "0" }, serie: [], ...campos,
});

const operacao = { id: "op1", numero: 20, descricao: "Compra de ração", tipo: "COMPRA_ESTOQUE", valorTotal: "900.00" };
const totaisOperacao = { ...operacao, status: "CONFIRMADA", valorRealizado: "100.20", saldoPendente: "799.80" } as const;

async function voltarNoHistorico() {
  await act(async () => {
    const voltou = new Promise(resolve => window.addEventListener("popstate", resolve, { once: true }));
    window.history.back();
    await voltou;
  });
}

it("exibe valores em centavos, os estornos na data do evento e zeros nas lacunas da série diária", async () => {
  vi.mocked(listarLancamentosBalanco).mockResolvedValue(consultaBalanco([
    registro(4, { campo: "entradas", tipo: "REVERSAO", valorRealizado: "-0.10", data: "2026-12-09", descricao: "Estorno do leite" }),
    registro(3, { tipo: "REVERSAO", valorRealizado: "-0.10", data: "2026-12-08", descricao: "Estorno do frete" }),
    registro(2, { descricao: "Frete", status: "REVERTIDA" }),
    registro(1, { campo: "entradas", tipo: "RECEBIMENTO", valorRealizado: "0.30", descricao: "Leite" }),
  ], {
    totais: { entradas: "0.20", saidas: "0.10" },
    serie: [
      { data: "2026-12-04", entradas: "0.30", saidas: "0.20" },
      { data: "2026-12-08", entradas: "0", saidas: "-0.10" },
      { data: "2026-12-09", entradas: "-0.10", saidas: "0" },
    ],
  }));
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  const tabela = await screen.findByRole("table", { name: "Lançamentos do balanço" });
  expect(within(tabela).getByText("Estorno de recebimento")).toBeTruthy();
  expect(within(tabela).getByText("Estorno de pagamento")).toBeTruthy();
  expect(within(tabela).getByText(/Estornado/)).toBeTruthy();
  const totais = screen.getByLabelText("Totais do período");
  expect(within(totais).getByText(/^R\$\s0,20$/)).toBeTruthy();
  expect(within(totais).getByText(/^R\$\s0,10$/)).toBeTruthy();
  expect(within(totais).getByText(/^\+R\$\s0,10$/)).toBeTruthy();

  const serie = screen.getByRole("list", { name: "Totais acumulados do gráfico" });
  expect(within(serie).getByText(/09\/12\/2026.*Entradas: R\$ 0,20.*Saídas: R\$ 0,10/)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Barras" }));
  expect(screen.getByRole("heading", { name: "Entradas e saídas por dia" })).toBeTruthy();
  const barras = screen.getByRole("list", { name: "Valores do gráfico" });
  expect(within(barras).getByText(/09\/12\/2026.*Entradas: −R\$ 0,10.*Saídas: R\$ 0,00/)).toBeTruthy();
  expect(within(barras).getByText(/07\/12\/2026.*Entradas: R\$ 0,00.*Saídas: R\$ 0,00/)).toBeTruthy();
  expect(listarLancamentosBalanco).toHaveBeenCalledWith("2026-12-01", "2026-12-31", 1, expect.objectContaining({ pagina: 1 }), expect.any(AbortSignal));
});

it("consulta páginas no servidor, preserva gráfico e totais e envia busca e filtros ao servidor", async () => {
  const cafe = registro(17, { bancoReferencia: "Sicoob", descricao: "Venda de café", tipo: "RECEBIMENTO", campo: "entradas", data: "2026-12-06" });
  const frete = registro(18, { bancoReferencia: "Sicoob", descricao: "Frete", data: "2026-12-07" });
  const bancos = ["sem-banco", "banco:Sicoob"];
  const periodo = {
    total: 18, totalPeriodo: 18, bancos, totais: { entradas: "0.20", saidas: "3.40" },
    serie: [
      { data: "2026-12-04", entradas: "0", saidas: "3.20" },
      { data: "2026-12-06", entradas: "0.20", saidas: "0" },
      { data: "2026-12-07", entradas: "0", saidas: "0.20" },
    ],
  };
  let concluirPagina2!: (resultado: ConsultaBalanco) => void;
  vi.mocked(listarLancamentosBalanco).mockImplementation(async (_inicio, _fim, _sitio, filtro) => {
    if (filtro.pagina === 2) return new Promise(resolve => { concluirPagina2 = resolve; });
    if (filtro.busca) return consultaBalanco([cafe], { bancos, totalPeriodo: 18, totais: { entradas: "0.20", saidas: "0" } });
    if (filtro.banco && filtro.tipo) return consultaBalanco([frete], { bancos, totalPeriodo: 18, totais: { entradas: "0", saidas: "0.20" } });
    return consultaBalanco(Array.from({ length: 15 }, (_, i) => registro(i + 1)), periodo);
  });
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  const tabela = await screen.findByRole("table", { name: "Lançamentos do balanço" });
  expect(within(tabela).getAllByRole("row")).toHaveLength(16);
  const totais = screen.getByLabelText("Totais do período").textContent;
  const grafico = screen.getByRole("list", { name: "Totais acumulados do gráfico" }).textContent;
  expect(totais).toMatch(/R\$\s3,40/);
  const paginacao = screen.getByRole("navigation", { name: "Paginação do balanço" });
  expect(within(paginacao).getByText("1–15 de 18 lançamentos")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(screen.getByLabelText("Totais do período").textContent).toBe(totais);
  expect(screen.getByRole("list", { name: "Totais acumulados do gráfico" }).textContent).toBe(grafico);
  expect(screen.getByText("Atualizando lançamentos do balanço…").getAttribute("role")).toBe("status");
  await act(async () => concluirPagina2(consultaBalanco([frete, cafe, registro(16)], { ...periodo, pagina: 2 })));
  expect(within(paginacao).getByText("16–18 de 18 lançamentos")).toBeTruthy();
  expect(within(tabela).getAllByRole("row")).toHaveLength(4);
  expect(within(tabela).getAllByRole("row")[1].textContent).toContain("Frete");
  expect(screen.getByLabelText("Totais do período").textContent).toBe(totais);
  expect(screen.getByRole("list", { name: "Totais acumulados do gráfico" }).textContent).toBe(grafico);
  expect(listarLancamentosBalanco).toHaveBeenLastCalledWith("2026-12-01", "2026-12-31", 1, expect.objectContaining({ pagina: 2 }), expect.any(AbortSignal));

  vi.useFakeTimers();
  const busca = screen.getByRole<HTMLInputElement>("searchbox", { name: "Buscar no balanço" });
  expect(busca.maxLength).toBe(240);
  busca.focus();
  fireEvent.change(busca, { target: { value: "ca" } });
  await act(async () => vi.advanceTimersByTimeAsync(200));
  fireEvent.change(busca, { target: { value: "cafe 06/12" } });
  await act(async () => vi.advanceTimersByTimeAsync(200));
  expect(listarLancamentosBalanco).toHaveBeenCalledTimes(2);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(listarLancamentosBalanco).toHaveBeenCalledTimes(3);
  expect(listarLancamentosBalanco).toHaveBeenLastCalledWith("2026-12-01", "2026-12-31", 1,
    expect.objectContaining({ pagina: 1, busca: "cafe 06/12" }), expect.any(AbortSignal));
  expect(document.activeElement).toBe(busca);
  expect(screen.getByText("Venda de café")).toBeTruthy();
  expect(window.location.search).not.toContain("pagina");
  fireEvent.change(busca, { target: { value: "" } });
  await act(async () => vi.advanceTimersByTimeAsync(300));
  vi.useRealTimers();
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  const dialogo = await screen.findByRole("dialog");
  fireEvent.click(within(dialogo).getByRole("combobox", { name: "Filtrar por banco de referência" }));
  fireEvent.click(screen.getByRole("option", { name: "Sicoob" }));
  fireEvent.click(within(dialogo).getByRole("combobox", { name: "Filtrar por tipo de lançamento" }));
  fireEvent.click(screen.getByRole("option", { name: "Pagamento" }));
  fireEvent.click(within(dialogo).getByRole("button", { name: "Aplicar filtros" }));
  await screen.findByText("Frete");
  expect(within(screen.getByRole("table", { name: "Lançamentos do balanço" })).getAllByRole("row")).toHaveLength(2);
  expect(listarLancamentosBalanco).toHaveBeenLastCalledWith("2026-12-01", "2026-12-31", 1,
    expect.objectContaining({ pagina: 1, banco: "banco:Sicoob", tipo: "PAGAMENTO" }), expect.any(AbortSignal));
  expect(within(screen.getByLabelText("Totais do período")).getByText(/^-R\$\s0,20$/)).toBeTruthy();
});

it.each([
  { tipo: "PAGAMENTO", campo: "saidas", tipoOperacao: "COMPRA_ESTOQUE", rotulo: "Pagamento", estorno: "Estorno de pagamento" },
  { tipo: "RECEBIMENTO", campo: "entradas", tipoOperacao: "VENDA", rotulo: "Recebimento", estorno: "Estorno de recebimento" },
] as const)("preserva a natureza de $tipo ao baixar a parcela de entrada após um estorno", ({ tipo, campo, tipoOperacao, rotulo, estorno }) => {
  const original = registro(1, {
    tipo, campo, status: "REVERTIDA", valorRealizado: "100.00",
    operacao: { id: "op1", numero: 20, descricao: null, tipo: tipoOperacao, valorTotal: "900.00" },
    parcelas: [{ id: "p1", numeroParcela: 1, totalParcelas: 3, parcelaImediata: true, valorOriginal: "100", valorLiquidado: "100" }],
  });
  const reversao = registro(2, { ...original, id: "l2", seq: 2, tipo: "REVERSAO", status: "CONFIRMADA", data: "2026-12-05", reversaoDeId: original.id, valorRealizado: "-100.00" });
  const posterior = registro(3, { ...original, id: "l3", seq: 3, status: "CONFIRMADA", data: "2026-12-10" });
  expect(descricaoLancamento(original)).toBe(`${rotulo} · Parcela 1/3 (entrada) · Estornado`);
  expect(descricaoLancamento(reversao)).toBe(`${estorno} · Parcela 1/3 (entrada)`);
  expect(descricaoLancamento(posterior)).toBe(`${rotulo} · Parcela 1/3 (entrada)`);
});

it("abre a operação pelo teclado e restaura filtros, ordenação, página e foco ao voltar pelo navegador", async () => {
  const lancamento = registro(18, { operacao, bancoReferencia: "Sicoob", valorRealizado: "0.01" });
  vi.mocked(listarLancamentosBalanco).mockResolvedValue(consultaBalanco([
    registro(16), registro(17), lancamento,
  ], { total: 18, totalPeriodo: 18, pagina: 2, bancos: ["banco:Sicoob"] }));
  const consulta = URL_BALANCO + "&busca=ra%C3%A7%C3%A3o&banco=banco%3ASicoob&tipo=PAGAMENTO&balancoOrdemCampo=valor&balancoOrdemDirecao=asc&pagina=2";
  window.history.replaceState(null, "", consulta);
  const tela = render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  const linha = (await screen.findByText("Compra de ração")).closest("tr")!;
  fireEvent.keyDown(linha, { key: "Enter" });

  const destino = new URL(window.location.href);
  const retorno = `${consulta}&linha=${lancamento.id}`;
  expect(destino.pathname).toBe("/financeiro/operacoes/op1");
  expect(destino.searchParams.get("returnTo")).toBe(retorno);
  expect(obterDetalheLancamentoBalanco).not.toHaveBeenCalled();

  tela.unmount();
  await voltarNoHistorico();
  expect(window.location.pathname + window.location.search).toBe(retorno);
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  const linhaAoVoltar = (await screen.findByText("Compra de ração")).closest("tr");
  expect(document.activeElement).toBe(linhaAoVoltar);
  expect(listarLancamentosBalanco).toHaveBeenLastCalledWith("2026-12-01", "2026-12-31", 1, {
    pagina: 2, busca: "ração", banco: "banco:Sicoob", tipo: "PAGAMENTO", ordem: "valor", direcao: "asc", linha: lancamento.id,
  }, expect.any(AbortSignal));
  expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("ração");
  expect(screen.getByRole("button", { name: "Remover filtro: Banco: Sicoob" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Ordenar: Valor.*menor primeiro/i })).toBeTruthy();
  expect(within(screen.getByRole("navigation", { name: "Paginação do balanço" })).getByText("16–18 de 18 lançamentos")).toBeTruthy();
});

it("substitui o link antigo pela operação sem deixar a ficha no histórico", async () => {
  const lancamento = registro(1, { operacao });
  const consulta = `${URL_BALANCO}&linha=l1`;
  window.history.replaceState(null, "", consulta);
  window.history.pushState(null, "", `${consulta}&lancamento=l1`);
  const tamanhoHistorico = window.history.length;
  vi.mocked(obterDetalheLancamentoBalanco).mockResolvedValue({ lancamento, operacao: totaisOperacao, historico: [lancamento] });
  const tela = render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  expect(screen.queryByRole("heading", { name: "Lançamento do balanço" })).toBeNull();
  await waitFor(() => expect(window.location.pathname).toBe("/financeiro/operacoes/op1"));
  expect(new URLSearchParams(window.location.search).get("returnTo")).toBe(consulta);
  expect(window.history.length).toBe(tamanhoHistorico);
  expect(obterDetalheLancamentoBalanco).toHaveBeenCalledWith("l1", 1, expect.any(AbortSignal));
  expect(screen.queryByRole("heading", { name: "Compra de ração" })).toBeNull();

  tela.unmount();
  await voltarNoHistorico();
  expect(window.location.pathname + window.location.search).toBe(consulta);
});

it("mantém a ficha e o histórico para quem só pode consultar pelo Balanço", async () => {
  const lancamento = registro(1, {
    operacao, data: "2026-12-10", descricao: "Pagamento da entrada", valorRealizado: "100.00",
    parcelas: [{ id: "p1", numeroParcela: 1, totalParcelas: 3, parcelaImediata: true, valorOriginal: "100", valorLiquidado: "100" }],
  });
  const anterior = registro(2, { operacao, data: "2026-11-01" });
  vi.mocked(listarLancamentosBalanco).mockResolvedValue(consultaBalanco([lancamento]));
  vi.mocked(obterDetalheLancamentoBalanco).mockResolvedValue({
    lancamento, operacao: totaisOperacao,
    historico: [lancamento, anterior],
  });
  window.history.replaceState(null, "", URL_BALANCO + "&busca=ra%C3%A7%C3%A3o&banco=sem-banco");
  render(<Balanco propriedadeId={1} podeAbrirOperacao={false} />);
  const linha = (await screen.findByText("Compra de ração")).closest("tr")!;
  expect(within(linha).getByText("Pagamento · Parcela 1/3 (entrada)")).toBeTruthy();
  fireEvent.keyDown(linha, { key: "Enter" });
  await screen.findByRole("heading", { name: "Compra de ração" });
  expect(obterDetalheLancamentoBalanco).toHaveBeenCalledWith("l1", 1, expect.any(AbortSignal));
  expect(screen.getByText("Parcela 1/3 (entrada)")).toBeTruthy();
  expect(screen.getByText(/R\$\s799,80/)).toBeTruthy();
  const historico = screen.getByRole("table", { name: "Lançamentos da operação" });
  expect(within(historico).getByText("01/11/2026")).toBeTruthy();
  expect(window.location.pathname).toBe("/financeiro/balanco");
  expect(screen.queryByRole("link", { name: /Abrir operação/ })).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Balanço" }));
  const linhaAoVoltar = (await screen.findByText("Compra de ração")).closest("tr");
  expect(document.activeElement).toBe(linhaAoVoltar);
  expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("ração");
  expect(screen.getByRole("button", { name: "Remover filtro: Banco: Sem banco informado" })).toBeTruthy();
});

it("mantém data e banco na tabela compacta e permite abrir estorno avulso pelo histórico", async () => {
  vi.stubGlobal("innerWidth", 390);
  vi.mocked(listarPropriedades).mockResolvedValue([
    { id: 1, nome: "Sítio Verde", apelido: "Sede", cidade: null, uf: null, principal: true, ativo: true, ordem: 1 },
    { id: 2, nome: "São João", apelido: null, cidade: null, uf: null, principal: false, ativo: true, ordem: 2 },
  ]);
  const original = registro(1, { descricao: "Frete", bancoReferencia: "Sicoob", status: "REVERTIDA" });
  const estorno = registro(2, { descricao: "Cancelamento de frete", bancoReferencia: "Sicoob", tipo: "REVERSAO",
    reversaoDeId: original.id, valorRealizado: "-0.20", data: "2026-12-06" });
  vi.mocked(listarLancamentosBalanco).mockResolvedValue(consultaBalanco([estorno, original]));
  vi.mocked(obterDetalheLancamentoBalanco).mockImplementation(async id => ({
    lancamento: id === estorno.id ? estorno : original, historico: [estorno, original], operacao: null,
  }));
  render(<Balanco propriedadeId={null} podeAbrirOperacao />);
  const tabela = await screen.findByRole("table", { name: "Lançamentos do balanço" });
  expect(within(tabela).getAllByRole("columnheader")).toHaveLength(2);
  expect(within(tabela).getByText(/06\/12\/2026 · Estorno de pagamento/)).toBeTruthy();
  expect(within(tabela).getAllByText("Sicoob")).toHaveLength(2);
  expect(within(tabela).getAllByText("Sede")).toHaveLength(2);
  fireEvent.click(within(tabela).getByText("Cancelamento de frete"));
  await screen.findByRole("heading", { name: "Cancelamento de frete" });
  expect(obterDetalheLancamentoBalanco).toHaveBeenCalledWith("l2", null, expect.any(AbortSignal));
  expect(screen.queryByRole("link", { name: /Abrir operação/ })).toBeNull();
  const historico = screen.getByRole("table", { name: "Histórico do lançamento avulso" });
  expect(within(historico).getAllByText("Sede")).toHaveLength(2);
  fireEvent.click(within(historico).getByText("Frete"));
  await screen.findByRole("heading", { name: "Frete" });
  expect(obterDetalheLancamentoBalanco).toHaveBeenCalledWith("l1", null, expect.any(AbortSignal));
});

it("descarta resposta do sítio anterior quando o escopo muda", async () => {
  let terminarAntiga!: (resultado: ConsultaBalanco) => void;
  let sinalAntigo: AbortSignal | undefined;
  vi.mocked(listarLancamentosBalanco).mockImplementation((_, __, propriedade, _filtros, signal) => {
    if (propriedade === 2) return Promise.resolve(consultaBalanco([registro(2, { propriedadeId: 2 })]));
    sinalAntigo = signal;
    return new Promise(resolve => { terminarAntiga = resolve; });
  });
  const tela = render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  tela.rerender(<Balanco propriedadeId={2} podeAbrirOperacao />);
  await screen.findByText("Lançamento 2");
  await act(async () => terminarAntiga(consultaBalanco([registro(1)])));
  expect(sinalAntigo?.aborted).toBe(true);
  expect(screen.queryByText("Lançamento 1")).toBeNull();
});

it("oferece nova tentativa em caso de falha de conexão e exibe o período vazio", async () => {
  vi.mocked(listarLancamentosBalanco).mockRejectedValueOnce(new Error("Falha de conexão")).mockResolvedValueOnce(consultaBalanco([]));
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("Totais do período")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByText("Nenhum lançamento no período selecionado.");
  expect(listarLancamentosBalanco).toHaveBeenCalledTimes(2);
});

it("mantém selecionado o banco de um link antigo sem duplicar a opção do período", async () => {
  window.history.replaceState(null, "", URL_BALANCO + "&banco=banco%3ASICOOB");
  vi.mocked(listarLancamentosBalanco).mockResolvedValue(consultaBalanco([registro(1)], { bancos: ["banco:Sicoob"] }));
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  await screen.findByText("Lançamento 1");
  fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
  const dialogo = await screen.findByRole("dialog");
  const seletor = within(dialogo).getByRole("combobox", { name: "Filtrar por banco de referência" });
  expect(seletor.textContent).toContain("Sicoob");
  fireEvent.click(seletor);
  expect(screen.getAllByRole("option", { name: /^sicoob$/i })).toHaveLength(1);
});

it("remove valores e opções bancárias anteriores quando a nova página falha", async () => {
  window.history.replaceState(null, "", `${URL_BALANCO}&banco=banco%3ASicoob`);
  vi.mocked(listarLancamentosBalanco)
    .mockResolvedValueOnce(consultaBalanco([registro(1)], { total: 16, bancos: ["banco:Sicoob", "banco:Itaú"] }))
    .mockRejectedValueOnce(new Error("Consulta indisponível"));
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  fireEvent.click(await screen.findByRole("button", { name: "Próxima" }));
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("Totais do período")).toBeNull();
  expect(screen.queryByText("Lançamento 1")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
  const dialogo = await screen.findByRole("dialog");
  fireEvent.click(within(dialogo).getByRole("combobox", { name: "Filtrar por banco de referência" }));
  expect(screen.queryByRole("option", { name: "Sicoob" })).toBeNull();
  expect(screen.queryByRole("option", { name: "Itaú" })).toBeNull();
});

it("envia a ordenação e volta à primeira página ao alterar o critério", async () => {
  window.history.replaceState(null, "", `${URL_BALANCO}&pagina=2&linha=l16`);
  vi.mocked(listarLancamentosBalanco)
    .mockResolvedValueOnce(consultaBalanco([registro(16)], { pagina: 2, total: 16 }))
    .mockResolvedValueOnce(consultaBalanco([registro(3, { valorRealizado: "30" }), registro(1)], { total: 16 }));
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  await screen.findByText("Lançamento 16");
  fireEvent.click(screen.getByRole("button", { name: "Ordenar: Ordenar" }));
  fireEvent.click(screen.getByRole("radio", { name: "Valor" }));
  await screen.findByText("Lançamento 3");
  expect(listarLancamentosBalanco).toHaveBeenLastCalledWith("2026-12-01", "2026-12-31", 1,
    expect.objectContaining({ pagina: 1, ordem: "valor", direcao: "asc", linha: undefined }), expect.any(AbortSignal));
  const parametros = new URLSearchParams(window.location.search);
  expect(parametros.get("balancoOrdemCampo")).toBe("valor");
  expect(parametros.has("pagina")).toBe(false);
  expect(parametros.has("linha")).toBe(false);
});

it("salta para qualquer página de uma consulta com 10 mil páginas sem criar milhares de opções", async () => {
  vi.mocked(listarLancamentosBalanco).mockImplementation(async (_inicio, _fim, _sitio, { pagina }) =>
    consultaBalanco([registro(pagina)], { pagina, total: 150_000, totalPeriodo: 150_000 }));
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  const paginacao = within(await screen.findByRole("navigation", { name: "Paginação do balanço" }));
  expect(paginacao.queryByRole("combobox")).toBeNull();
  const salto = paginacao.getByRole("spinbutton", { name: "Ir para a página" });
  expect(salto.getAttribute("max")).toBe("10000");
  fireEvent.change(salto, { target: { value: "9000" } });
  fireEvent.click(paginacao.getByRole("button", { name: "Ir" }));
  await screen.findByText("Lançamento 9000");
  expect(new URLSearchParams(window.location.search).get("pagina")).toBe("9000");
  fireEvent.click(paginacao.getByRole("button", { name: "Próxima" }));
  await screen.findByText("Lançamento 9001");
  fireEvent.click(paginacao.getByRole("button", { name: "Anterior" }));
  await screen.findByText("Lançamento 9000");
});

it("preserva os centavos de totais grandes e preenche os meses vazios", async () => {
  window.history.replaceState(null, "", "/financeiro/balanco?inicio=2026-09-15&fim=2026-11-02&grafico=bar");
  vi.mocked(listarLancamentosBalanco).mockResolvedValue(consultaBalanco([registro(1)], {
    totais: { entradas: "90071992547409.93", saidas: "90071992547409.94" },
    serie: [
      { data: "2026-09-01", entradas: "90071992547409.93", saidas: "0" },
      { data: "2026-11-01", entradas: "0", saidas: "90071992547409.94" },
    ],
  }));
  render(<Balanco propriedadeId={1} podeAbrirOperacao />);
  const totais = within(await screen.findByLabelText("Totais do período"));
  expect(totais.getByText(/^R\$\s90\.071\.992\.547\.409,93$/)).toBeTruthy();
  expect(totais.getByText(/^R\$\s90\.071\.992\.547\.409,94$/)).toBeTruthy();
  expect(totais.getByText(/^-R\$\s0,01$/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Entradas e saídas por mês" })).toBeTruthy();
  expect(within(screen.getByRole("list", { name: "Valores do gráfico" })).getByText(/out.*26.*Entradas: R\$ 0,00.*Saídas: R\$ 0,00/i)).toBeTruthy();
});

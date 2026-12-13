// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrivacidadeFinanceiraContexto } from "./privacidadeFinanceira";
import { DashboardListaModal } from "./DashboardListaModal";
import { listarLancamentosRealizados, obterExtratoGeral, type LancamentoRealizado } from "./novo-api";
import { clearSessao, setSessao } from "../lib/auth";
import { getPropriedadeAtiva, setPropriedadeAtiva } from "../propriedadeScope";

vi.mock("./novo-api", () => ({ obterExtratoGeral: vi.fn(), listarLancamentosRealizados: vi.fn() }));
afterEach(() => { cleanup(); clearSessao(); setPropriedadeAtiva(null); vi.resetAllMocks(); });

const registro = (seq: number, data: string, natureza: LancamentoRealizado["campo"] = "entradas"): LancamentoRealizado => ({
  id: `l${seq}`, seq, contaId: null, movimentoId: null, conta: null, transacaoId: `t${seq}`, campo: natureza,
  direcao: natureza === "entradas" ? "ENTRADA" : "SAIDA", valor: "50", valorRealizado: "50",
  transacao: {
    id: `t${seq}`, seq, data, tipo: natureza === "entradas" ? "RECEBIMENTO" : "PAGAMENTO",
    status: "CONFIRMADA", descricao: `Lançamento ${seq}`, bancoReferencia: null, parceiro: null,
    operacao: null, reversaoDe: null, semMovimentoConta: true,
  },
});
const props = { inicio: "2026-10-01", fim: "2026-10-31", pendentes: [], onClose: vi.fn() };

it("consulta realizados pelo mesmo período e usa a natureza e o sinal do realizado", async () => {
  let resolver!: (dados: LancamentoRealizado[]) => void;
  vi.mocked(listarLancamentosRealizados).mockReturnValue(new Promise(resolve => { resolver = resolve; }));
  render(<DashboardListaModal tipo="recebimentos" {...props} />);
  expect(screen.getByRole("status", { name: "Carregando recebimentos" })).toBeTruthy();
  const recebimento = registro(2, "2026-10-02");
  const estorno = registro(3, "2026-10-03");
  resolver([
    { ...estorno, direcao: "SAIDA", valorRealizado: "-50", transacao: { ...estorno.transacao, tipo: "REVERSAO", reversaoDe: { tipo: "RECEBIMENTO" } } },
    { ...recebimento, transacao: { ...recebimento.transacao, status: "REVERTIDA" } },
    registro(1, "2026-10-01", "saidas"),
  ]);
  expect(await screen.findByText("Lançamento 3")).toBeTruthy();
  const linhas = screen.getAllByRole("listitem");
  expect(linhas.map(item => item.textContent)).toEqual([expect.stringContaining("Lançamento 3"), expect.stringContaining("Lançamento 2")]);
  expect(within(linhas[0]).getByText(/-R\$\s?50,00/)).toBeTruthy();
  expect(within(linhas[0]).getByText(/Estorno/)).toBeTruthy();
  expect(within(linhas[1]).getByText(/Revertida/)).toBeTruthy();
  expect(screen.queryByText("Lançamento 1")).toBeNull();
  expect(listarLancamentosRealizados).toHaveBeenCalledWith(props.inicio, props.fim);
  expect(obterExtratoGeral).not.toHaveBeenCalled();
});

it("permite tentar novamente depois de falhar", async () => {
  vi.mocked(listarLancamentosRealizados).mockRejectedValueOnce(new Error("Falha de rede")).mockResolvedValueOnce([]);
  render(<DashboardListaModal tipo="pagamentos" {...props} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByText("Nenhum item no período selecionado.");
  expect(listarLancamentosRealizados).toHaveBeenCalledTimes(2);
});

it("pagina os lançamentos sem ocultar os demais", async () => {
  vi.mocked(listarLancamentosRealizados).mockResolvedValue(Array.from({ length: 16 }, (_, indice) => registro(15 - indice, "2026-10-01")));
  render(<DashboardListaModal tipo="recebimentos" {...props} />);
  const lista = within((await screen.findByText("Lançamento 15")).closest("ul")!);
  expect(lista.getAllByRole("listitem")).toHaveLength(15);
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(lista.getAllByRole("listitem")).toHaveLength(1);
  expect(lista.getByText("Lançamento 0")).toBeTruthy();
});

it("separa a pagar de a receber e abre o compromisso dispensando a consulta de realizados", () => {
  const pagar = { id: "p1", seq: 1, tipo: "PAGAR" as const, status: "PENDENTE", saldoPendente: "80", valorOriginal: "80", valorLiquidado: "0", dataVencimento: "2026-10-05", numeroParcela: 1, totalParcelas: 1, vencido: true, parceiro: null, operacao: { id: "o1", numero: 1, descricao: "Veterinário", tipo: "SERVICO" } };
  const receber = { ...pagar, id: "p2", tipo: "RECEBER" as const, operacao: { ...pagar.operacao, descricao: "Venda de leite" } };
  render(<DashboardListaModal tipo="pagar" {...props} pendentes={[pagar, receber]} />);
  expect(screen.queryByText("Venda de leite")).toBeNull();
  expect(listarLancamentosRealizados).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Veterinário/ }));
  expect(screen.getByRole("dialog", { name: "Detalhes do compromisso" })).toBeTruthy();
});

it("mantém os destinos exatos da conta, da operação e do avulso histórico", async () => {
  const avulso = registro(1, "2026-10-10", "saidas");
  const bancario = registro(2, "2026-10-11", "saidas");
  const oculto = registro(3, "2026-10-12", "saidas");
  vi.mocked(listarLancamentosRealizados).mockResolvedValue([
    { ...oculto, transacao: { ...oculto.transacao, descricao: "Pagamento bancário histórico", semMovimentoConta: false } },
    { ...bancario, conta: { nome: "Conta visível" }, contaId: "conta", movimentoId: "movimento",
      transacao: { ...bancario.transacao, semMovimentoConta: false, operacao: { id: "operacao", numero: 10 } } },
    { ...avulso, transacao: { ...avulso.transacao, bancoReferencia: "Sicoob" } },
  ]);
  render(<DashboardListaModal tipo="pagamentos" {...props} />);
  expect((await screen.findByRole("link", { name: "Abrir transação avulsa" })).getAttribute("href")).toBe("/financeiro/operacoes?visao=avulsos&transacao=t1");
  expect(screen.getByRole("link", { name: "Conta visível" }).getAttribute("href")).toBe("/financeiro/contas/conta?inicio=2026-10-01&fim=2026-10-31#movimento-movimento");
  expect(screen.getByRole("link", { name: /OP-0010/ }).getAttribute("href")).toBe("/financeiro/operacoes/operacao");
  const linhaOculta = screen.getByText("Pagamento bancário histórico").closest("li")!;
  expect(within(linhaOculta).queryByRole("link")).toBeNull();
  expect(screen.getByText(/Sicoob/)).toBeTruthy();
});

it("descarta respostas do sítio anterior quando o recorte muda", async () => {
  let antiga!: (dados: LancamentoRealizado[]) => void;
  setPropriedadeAtiva(1);
  vi.mocked(listarLancamentosRealizados).mockImplementation(() => getPropriedadeAtiva() === 1
    ? new Promise(resolve => { antiga = resolve; })
    : Promise.resolve([registro(2, "2026-10-01")]));
  const view = render(<DashboardListaModal tipo="recebimentos" {...props} />);
  setPropriedadeAtiva(2);
  view.rerender(<DashboardListaModal tipo="recebimentos" {...props} />);
  await screen.findByText("Lançamento 2");
  await act(async () => { antiga([registro(1, "2026-10-01")]); });
  expect(screen.queryByText("Lançamento 1")).toBeNull();
  await waitFor(() => expect(listarLancamentosRealizados).toHaveBeenCalledTimes(2));
});

it("não consulta valores para perfil sem verValores", () => {
  setSessao("teste", { id: 11, nome: "Operador", email: "operador@example.test", papel: "operador", status: "ATIVO", dono: false, abas: ["dashboard"], areas: ["financeiro"], flags: [] });
  render(<DashboardListaModal tipo="pagamentos" {...props} />);
  expect(screen.getByText("Valores financeiros restritos.")).toBeTruthy();
  expect(listarLancamentosRealizados).not.toHaveBeenCalled();
});

it("esconde o vínculo com a conta de outro sítio e mantém o lançamento realizado e a conta própria", async () => {
  setPropriedadeAtiva(2);
  const base = { usuario: "usuario", revisao: 0, revisoesPorSitio: {}, revisoesCatalogos: {}, verificando: false, pendentes: [] as number[], errosPorSitio: {},
    modos: { 1: "CONTAS", 2: "CONTAS" } as const };
  const dados = [
    { ...registro(1, "2026-10-01"), propriedadeId: 2, contaId: "a", movimentoId: "ma", conta: { nome: "Banco A cruzado", propriedadeId: 1 } },
    { ...registro(2, "2026-10-02"), propriedadeId: 2, contaId: "b", movimentoId: "mb", conta: { nome: "Banco B próprio", propriedadeId: 2 } },
  ];
  let concluir!: (dados: LancamentoRealizado[]) => void;
  vi.mocked(listarLancamentosRealizados).mockResolvedValueOnce(dados).mockImplementationOnce(() => new Promise(resolve => { concluir = resolve; }));
  const tela = (estado: typeof base) =>
    <PrivacidadeFinanceiraContexto.Provider value={estado}><DashboardListaModal tipo="recebimentos" {...props} /></PrivacidadeFinanceiraContexto.Provider>;
  const view = render(tela(base));
  await screen.findByRole("link", { name: "Banco A cruzado" });

  view.rerender(tela({ ...base, pendentes: [1] }));
  expect(screen.queryByRole("link", { name: "Banco A cruzado" })).toBeNull();
  expect(screen.getByRole("link", { name: "Banco B próprio" })).toBeTruthy();
  expect(screen.getByText("Lançamento 1")).toBeTruthy();

  view.rerender(<PrivacidadeFinanceiraContexto.Provider value={{ ...base, modos: { 1: "GASTOS", 2: "CONTAS" }, revisao: 1, revisoesPorSitio: { 1: 1 } }}>
    <DashboardListaModal tipo="recebimentos" {...props} />
  </PrivacidadeFinanceiraContexto.Provider>);
  await act(async () => concluir(dados));
  expect(screen.queryByRole("link", { name: "Banco A cruzado" })).toBeNull();
  expect(screen.getByRole("link", { name: "Banco B próprio" })).toBeTruthy();
});

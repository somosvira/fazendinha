// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TransacoesAvulsas } from "./TransacoesAvulsas";
import { criarTransacaoAvulsa, estornarTransacao, listarTransacoesAvulsas, obterConfiguracaoGastos, type TransacaoAvulsa } from "./novo-api";

vi.mock("./novo-api", async (original) => ({
  ...(await original<typeof import("./novo-api")>()),
  criarTransacaoAvulsa: vi.fn(), estornarTransacao: vi.fn(), listarTransacoesAvulsas: vi.fn(), obterConfiguracaoGastos: vi.fn(),
}));

const transacao: TransacaoAvulsa = {
  id: "avulsa", seq: 12, tipo: "PAGAMENTO", status: "CONFIRMADA", data: "2026-09-30",
  valorTotal: "115", formaPagamento: "PIX", propriedadeId: 4, descricao: "Conserto da bomba",
  bancoReferencia: "Sicredi", parceiro: null, semMovimentoConta: true,
};
const estorno = { ...transacao, id: "estorno", seq: 13, tipo: "REVERSAO", descricao: "Estorno do conserto", reversaoDeId: transacao.id };
const config = { modosPorPropriedade: { 4: "GASTOS" as const }, contas: [], parceiros: [], categorias: [], centrosCusto: [], produtos: [] };

beforeEach(() => {
  vi.resetAllMocks();
  document.documentElement.scrollTo = vi.fn();
  window.scrollTo = vi.fn();
});
afterEach(cleanup);

it("abre o avulso exato pela URL, estorna no sítio correto e mantém links para ambos os registros", async () => {
  history.replaceState(null, "", "/financeiro/operacoes?visao=avulsos&transacao=avulsa");
  let estornado = false;
  vi.mocked(listarTransacoesAvulsas).mockImplementation(async filtro => {
    const todos = estornado ? [estorno, { ...transacao, status: "REVERTIDA", revertidaPor: { id: "estorno" } }] : [transacao];
    const itens = todos.filter(item => !filtro.transacao || item.id === filtro.transacao);
    return { itens, total: itens.length };
  });
  vi.mocked(estornarTransacao).mockImplementation(async () => { estornado = true; return { ...estorno, revertidaPor: undefined, movimentos: [] }; });
  render(<TransacoesAvulsas config={null} podeLancar podeCriar={false} />);
  await screen.findByRole("dialog", { name: "Pagamento #12" });
  expect(screen.getByText("Banco de referência: Sicredi")).toBeTruthy();
  expect(listarTransacoesAvulsas).toHaveBeenCalledWith({ transacao: "avulsa" });
  fireEvent.click(screen.getByRole("button", { name: "Estornar transação" }));
  fireEvent.change(screen.getByLabelText("Motivo do estorno"), { target: { value: "Registro duplicado" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar estorno" }));
  await waitFor(() => expect(estornarTransacao).toHaveBeenCalledWith("avulsa", "Registro duplicado", 4));
  fireEvent.click(await screen.findByRole("button", { name: "Ver estorno" }));
  expect(new URLSearchParams(location.search).get("transacao")).toBe("estorno");
  await screen.findByRole("dialog", { name: "Estorno #13" });
  fireEvent.click(screen.getByRole("button", { name: "Ver transação original" }));
  expect(new URLSearchParams(location.search).get("transacao")).toBe("avulsa");
});

it("reutiliza a chave do avulso após falha e cria outra ao mudar a intenção", async () => {
  history.replaceState(null, "", "/financeiro/operacoes?visao=avulsos");
  vi.mocked(listarTransacoesAvulsas).mockResolvedValue({ itens: [transacao], total: 1 });
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: ["Sicredi"] });
  vi.mocked(criarTransacaoAvulsa).mockRejectedValueOnce(new Error("Conexão caiu")).mockRejectedValueOnce(new Error("Conexão indisponível")).mockResolvedValue({ ...transacao, revertidaPor: undefined, movimentos: [] });
  render(<TransacoesAvulsas config={config} podeLancar podeCriar />);
  fireEvent.click(screen.getByRole("button", { name: "Nova transação avulsa" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Nova transação avulsa" }));
  fireEvent.change(dialogo.getByLabelText("Valor"), { target: { value: "115" } });
  fireEvent.change(dialogo.getByLabelText("Descrição"), { target: { value: "Conserto da bomba" } });
  const registrar = dialogo.getByRole("button", { name: "Registrar transação" });
  fireEvent.click(registrar);
  await dialogo.findByText("Conexão caiu");
  fireEvent.click(registrar);
  await dialogo.findByText("Conexão indisponível");
  fireEvent.change(dialogo.getByLabelText("Valor"), { target: { value: "120" } });
  fireEvent.click(registrar);
  await screen.findByRole("dialog", { name: "Pagamento #12" });
  const [primeira, segunda, terceira] = vi.mocked(criarTransacaoAvulsa).mock.calls;
  expect(primeira).toEqual(segunda);
  expect(primeira[0]).not.toHaveProperty("contaId");
  expect(primeira[1]).toBe(4);
  expect(terceira[0].valor).toBe(120);
  expect(terceira[0].chave).not.toBe(primeira[0].chave);
});

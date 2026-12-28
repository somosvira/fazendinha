// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alterarControle, opcoesDoCampo } from "../lib/controles.fixture";
import { guardarPropriedadesConhecidas } from "../api/propriedadesConhecidas";
import { getPropriedadeAtiva, setPropriedadeAtiva } from "../propriedadeScope";
import { TransacoesAvulsas } from "./TransacoesAvulsas";
import { criarTransacaoAvulsa, estornarTransacao, listarTransacoesAvulsas, obterConfiguracaoGastos, type TransacaoAvulsa } from "./novo-api";

vi.mock("./novo-api", async (original) => ({
  ...(await original<typeof import("./novo-api")>()),
  criarTransacaoAvulsa: vi.fn(), estornarTransacao: vi.fn(), listarTransacoesAvulsas: vi.fn(), obterConfiguracaoGastos: vi.fn(),
}));

vi.mock("../api/propriedades", () => ({
  usePropriedades: () => ({
    data: [
      { id: 4, nome: "Sede", principal: true, ativo: true },
      { id: 8, nome: "Boa Esperança", principal: false, ativo: true },
      { id: 9, nome: "Vale Verde", principal: false, ativo: true },
      { id: 10, nome: "Desativado", principal: false, ativo: false },
    ],
    loading: false,
    recarregar: vi.fn(),
  }),
  listarPropriedades: vi.fn(),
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
  setPropriedadeAtiva(null);
  document.documentElement.scrollTo = vi.fn();
  window.scrollTo = vi.fn();
});
afterEach(() => { cleanup(); setPropriedadeAtiva(null); guardarPropriedadesConhecidas([]); });

it("no celular distingue estorno e original e abre a ficha em modo de consulta", async () => {
  vi.stubGlobal("innerWidth", 360);
  try {
    history.replaceState(null, "", "/financeiro/operacoes?visao=avulsos");
    guardarPropriedadesConhecidas([
      { id: 4, nome: "Sede", principal: true, ativo: true },
      { id: 8, nome: "Boa Esperança", principal: false, ativo: true },
    ]);
    const original = { ...transacao, propriedadeId: 8, id: "original", seq: 11, status: "REVERTIDA", descricao: "Conserto anterior", revertidaPor: { id: estorno.id } };
    const itens = [transacao, { ...estorno, descricao: null, reversaoDeId: original.id }, original];
    vi.mocked(listarTransacoesAvulsas).mockImplementation(async filtro => {
      const resultado = itens.filter(item => !filtro.transacao || item.id === filtro.transacao);
      return { itens: resultado, total: resultado.length };
    });
    render(<TransacoesAvulsas config={null} podeLancar={false} podeCriar={false} />);
    const lista = within(await screen.findByRole("list", { name: "Pagamentos e recebimentos avulsos" }));
    expect(lista.getByRole("button", { name: /Estorno #13/ })).toBeTruthy();
    expect(lista.getByRole("button", { name: /Conserto anterior/ }).closest("li")?.textContent).toContain("Revertida");
    expect(lista.queryByText("Sicredi")).toBeNull();
    expect(lista.getByRole("button", { name: /Conserto anterior/ }).closest("li")?.textContent).toContain("Boa Esperança");
    const pagamento = within(lista.getByRole("button", { name: /Conserto da bomba/ }).closest("li")!);
    expect(pagamento.getByText("Sede")).toBeTruthy();
    const data = pagamento.getByText("30/09/2026");
    expect(data.closest(".fin-linha-contexto")?.contains(pagamento.getByText("Pagamento"))).toBe(true);
    fireEvent.click(pagamento.getByText(/R\$\s*115,00/));
    const ficha = within(await screen.findByRole("dialog", { name: "Pagamento #12" }));
    expect(ficha.getByText("Banco de referência: Sicredi")).toBeTruthy();
    expect(ficha.getByText("Sede")).toBeTruthy();
    expect(ficha.queryByRole("button", { name: "Estornar transação" })).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("aguarda o fim da digitação e descarta a resposta da busca anterior", async () => {
  history.replaceState(null, "", "/financeiro/operacoes?visao=avulsos");
  let concluir!: (dados: { itens: TransacaoAvulsa[]; total: number }) => void;
  vi.mocked(listarTransacoesAvulsas)
    .mockReturnValueOnce(new Promise(resolve => { concluir = resolve; }))
    .mockResolvedValueOnce({ itens: [transacao], total: 1 });
  render(<TransacoesAvulsas config={null} podeLancar={false} podeCriar={false} />);
  const busca = screen.getByRole("searchbox", { name: "Buscar transações avulsas" });
  for (const termo of ["con", "cons", "conserto"]) fireEvent.change(busca, { target: { value: termo } });
  expect(listarTransacoesAvulsas).toHaveBeenCalledTimes(1);
  expect(vi.mocked(listarTransacoesAvulsas).mock.calls[0][1]?.aborted).toBe(true);
  await screen.findByText("Conserto da bomba");
  expect(listarTransacoesAvulsas).toHaveBeenCalledTimes(2);
  expect(listarTransacoesAvulsas).toHaveBeenLastCalledWith(expect.objectContaining({ busca: "conserto" }), expect.any(AbortSignal));
  await act(async () => concluir({ itens: [], total: 0 }));
  expect(screen.getByText("Conserto da bomba")).toBeTruthy();
});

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

it("reutiliza a chave do avulso após falha no sítio ativo e cria outra ao mudar a intenção", async () => {
  setPropriedadeAtiva(4);
  history.replaceState(null, "", "/financeiro/operacoes?visao=avulsos");
  vi.mocked(listarTransacoesAvulsas).mockResolvedValue({ itens: [transacao], total: 1 });
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ modo: "GASTOS", bancos: ["Sicredi"], versao: "v1" });
  vi.mocked(criarTransacaoAvulsa).mockRejectedValueOnce(new Error("Conexão caiu")).mockRejectedValueOnce(new Error("Conexão indisponível")).mockResolvedValue({ ...transacao, revertidaPor: undefined, movimentos: [] });
  render(<TransacoesAvulsas config={config} podeLancar podeCriar />);
  fireEvent.click(screen.getByRole("button", { name: "Nova transação avulsa" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Nova transação avulsa" }));
  fireEvent.change(dialogo.getByLabelText("Valor"), { target: { value: "115" } });
  fireEvent.change(dialogo.getByLabelText("Descrição"), { target: { value: "Conserto da bomba" } });
  expect(dialogo.getByText("Sede")).toBeTruthy();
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

it.each(["CONTAS", "GASTOS"] as const)("pede destino no consolidado com sede em %s e registra no sítio escolhido", async modoSede => {
  history.replaceState(null, "", "/financeiro/operacoes?visao=avulsos");
  vi.mocked(listarTransacoesAvulsas).mockResolvedValue({ itens: [transacao], total: 1 });
  vi.mocked(obterConfiguracaoGastos).mockImplementation(async (id) => ({
    modo: "GASTOS", bancos: id === 8 ? ["Sicoob Boa Esperança"] : ["Sicredi Vale Verde"], versao: "v1",
  }));
  vi.mocked(criarTransacaoAvulsa).mockRejectedValueOnce(new Error("Conexão caiu")).mockRejectedValueOnce(new Error("Continua sem conexão")).mockResolvedValue({ ...transacao, revertidaPor: undefined, movimentos: [] });
  const consolidado = { ...config, modosPorPropriedade: { 4: modoSede, 8: "GASTOS" as const, 9: "GASTOS" as const, 10: "GASTOS" as const } };
  render(<TransacoesAvulsas config={consolidado} podeLancar podeCriar />);
  fireEvent.click(screen.getByRole("button", { name: "Nova transação avulsa" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Nova transação avulsa" }));
  fireEvent.change(dialogo.getByLabelText("Valor"), { target: { value: "115" } });
  fireEvent.change(dialogo.getByLabelText("Descrição"), { target: { value: "Conserto da bomba" } });
  const registrar = dialogo.getByRole("button", { name: "Registrar transação" });
  expect((registrar as HTMLButtonElement).disabled).toBe(true);
  expect(obterConfiguracaoGastos).not.toHaveBeenCalled();
  const seletor = dialogo.getByRole("combobox", { name: "Sítio de destino" });
  expect(opcoesDoCampo(seletor)).toEqual(["Selecione o sítio", ...(modoSede === "GASTOS" ? ["Sede"] : []), "Boa Esperança", "Vale Verde"]);

  await alterarControle(seletor, { target: { value: "8" } });
  const seletorBanco = dialogo.getByRole("combobox", { name: "Banco (opcional)" });
  await waitFor(() => expect(opcoesDoCampo(seletorBanco)).toContain("Sicoob Boa Esperança"));
  await alterarControle(seletorBanco, { target: { value: "Sicoob Boa Esperança" } });
  fireEvent.click(registrar);
  await dialogo.findByText("Conexão caiu");
  fireEvent.click(registrar);
  await dialogo.findByText("Continua sem conexão");

  await alterarControle(seletor, { target: { value: "9" } });
  expect(seletorBanco.textContent).not.toContain("Sicoob Boa Esperança");
  await waitFor(() => expect(opcoesDoCampo(seletorBanco)).toEqual(["Nenhum informado", "Sicredi Vale Verde"]));
  await act(async () => { fireEvent.click(registrar); });
  await screen.findByRole("dialog", { name: "Pagamento #12" });

  const [primeira, segunda, terceira] = vi.mocked(criarTransacaoAvulsa).mock.calls;
  expect(primeira).toEqual(segunda);
  expect(primeira).toEqual([expect.objectContaining({ bancoReferencia: "Sicoob Boa Esperança" }), 8]);
  expect(terceira[1]).toBe(9);
  expect(terceira[0]).not.toHaveProperty("bancoReferencia");
  expect(terceira[0].chave).not.toBe(primeira[0].chave);
  expect(vi.mocked(obterConfiguracaoGastos).mock.calls.map(([id]) => id)).toEqual([8, 9]);
  expect(getPropriedadeAtiva()).toBeNull();
});

it("descarta o catálogo de um sítio anterior quando sua resposta chega depois da troca", async () => {
  history.replaceState(null, "", "/financeiro/operacoes?visao=avulsos");
  vi.mocked(listarTransacoesAvulsas).mockResolvedValue({ itens: [], total: 0 });
  let resolverCatalogo!: (resposta: Awaited<ReturnType<typeof obterConfiguracaoGastos>>) => void;
  vi.mocked(obterConfiguracaoGastos).mockImplementation(id => id === 8
    ? new Promise(resolve => { resolverCatalogo = resolve; })
    : Promise.resolve({ modo: "GASTOS", bancos: ["Sicredi Vale Verde"], versao: "v1" }));
  const consolidado = { ...config, modosPorPropriedade: { 4: "CONTAS" as const, 8: "GASTOS" as const, 9: "GASTOS" as const } };
  render(<TransacoesAvulsas config={consolidado} podeLancar podeCriar />);
  fireEvent.click(screen.getByRole("button", { name: "Nova transação avulsa" }));
  const destino = screen.getByRole("combobox", { name: "Sítio de destino" });
  await alterarControle(destino, { target: { value: "8" } });
  const sinal = vi.mocked(obterConfiguracaoGastos).mock.calls[0][1];
  await alterarControle(destino, { target: { value: "9" } });
  await act(async () => resolverCatalogo({ modo: "GASTOS", bancos: ["Sicoob Boa Esperança"], versao: "v1" }));
  expect(sinal?.aborted).toBe(true);
  expect(opcoesDoCampo(screen.getByRole("combobox", { name: "Banco (opcional)" }))).toEqual(["Nenhum informado", "Sicredi Vale Verde"]);
});

import { definirModoAppParaTeste } from "../lib/modoApp";
import { preferirTabelas } from "@/lib/visualizacao.fixture";
import { limparRascunhoRelatorioAtivo, estadoRascunhoRelatorioAtivo, prepararPublicacaoRascunhoRelatorio } from "./rascunhoRelatorioAtivo";
import { alterarControle } from "../lib/controles.fixture";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { PrivacidadeFinanceiraContexto, modoFinanceiroVigente } from "./privacidadeFinanceira";
import { RelatoriosFinanceiros } from "./RelatoriosFinanceiros";
import { descartarRascunhoRelatorioFinanceiro, gerarRelatorioFinanceiro, listarRelatoriosFinanceiros, obterConfiguracoesFinanceiras, obterRascunhoRelatorioFinanceiro, obterRelatorioFinanceiro, salvarPdfRelatorioFinanceiro, salvarRascunhoRelatorioFinanceiro, type RelatorioFinanceiro } from "./novo-api";
import { getPropriedadeAtiva, setPropriedadeAtiva } from "../propriedadeScope";
import { SEM_VINCULO } from "../lib/ids";
import { uid } from "../lib/uid.fixture";

vi.mock("../api/propriedades", () => ({ usePropriedades: () => ({ data: [], loading: false, recarregar: vi.fn() }) }));
vi.mock("./novo-api", () => ({
  listarRelatoriosFinanceiros: vi.fn(), obterConfiguracoesFinanceiras: vi.fn(), obterRascunhoRelatorioFinanceiro: vi.fn(),
  descartarRascunhoRelatorioFinanceiro: vi.fn(), salvarPdfRelatorioFinanceiro: vi.fn(), obterRelatorioFinanceiro: vi.fn(),
  salvarRascunhoRelatorioFinanceiro: vi.fn(), gerarRelatorioFinanceiro: vi.fn(),
}));

const base = { status: "CONCLUIDO" as const, propriedadeId: 1, propriedade: "Fazenda Rio Novo", concluidoEm: null, erro: null };
const parametros = { nome: "", dataInicio: "2026-08-01", dataFim: "2026-08-31", regime: "ambos" as const, tipos: [], status: ["CONFIRMADA"], centroCustoIds: [uid(1)], parceiroIds: [], categoriaIds: [uid(3), SEM_VINCULO], grupoIds: [uid(5), SEM_VINCULO] };
const relatorios: RelatorioFinanceiro[] = [
  { ...base, id: uid(12), nome: "Pecuária — agosto", autor: "Rafael", geradoEm: "2026-09-14T12:00:00Z", parametros },
  { ...base, id: uid(11), nome: "Fechamento julho", autor: "Contadora", geradoEm: "2026-08-02T12:00:00Z", parametros: { ...parametros, centroCustoIds: [], categoriaIds: [], grupoIds: [] }, status: "FALHOU", erro: "Não foi possível montar o relatório. Tente gerar novamente." },
];

beforeEach(() => {
  limparRascunhoRelatorioAtivo();
  // Assim como a API, o descarte publica que o usuário já não tem rascunho.
  vi.mocked(descartarRascunhoRelatorioFinanceiro).mockImplementation(async () => {
    prepararPublicacaoRascunhoRelatorio("escrita")(null);
  });
  vi.mocked(salvarRascunhoRelatorioFinanceiro).mockReset().mockResolvedValue({ id: uid(1), versao: 4, updatedAt: "", configuracao: parametros });
  window.history.replaceState(null, "", "/financeiro/relatorios");
  vi.mocked(listarRelatoriosFinanceiros).mockResolvedValue(relatorios);
  vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({ contas: [], parceiros: [], produtos: [], categorias: [], centrosCusto: [] });
  vi.mocked(obterRascunhoRelatorioFinanceiro).mockResolvedValue(null);
  vi.mocked(obterRelatorioFinanceiro).mockReturnValue(new Promise(() => {}));
});
afterEach(() => { cleanup(); definirModoAppParaTeste(null); vi.useRealTimers(); vi.clearAllMocks(); });

describe("central de relatórios financeiros", () => {
  it("lista o histórico com período, autor, recorte e situação", async () => {
    render(<RelatoriosFinanceiros />);
    const tabela = (await screen.findAllByRole("table", { name: "Relatórios gerados" }))[0];
    const linhas = tabela.querySelectorAll("tbody tr");
    expect(linhas[0].textContent).toContain("Pecuária — agosto");
    expect(linhas[0].textContent).toContain("01/08/2026 a 31/08/2026");
    expect(linhas[0].textContent).toContain("Rafael");
    expect(linhas[0].textContent).toContain("1 centro · 2 categorias · 2 grupos");
    expect(linhas[1].textContent).toContain("Falhou");
    expect(linhas[1].textContent).toContain("Sem filtros");
    expect(screen.queryByText("Volume por tipo de operação")).toBeNull();
  });

  it("mantém a descrição das classificações em relatórios emitidos antes dos grupos", async () => {
    const antigo = { ...relatorios[0], parametros: { ...parametros, centroCustoIds: [], categoriaIds: [], grupoIds: undefined, classificacoes: ["CUSTEIO", "INVESTIMENTO"] } } as unknown as RelatorioFinanceiro;
    vi.mocked(listarRelatoriosFinanceiros).mockResolvedValue([antigo]);
    render(<RelatoriosFinanceiros />);
    const tabela = (await screen.findAllByRole("table", { name: "Relatórios gerados" }))[0];
    expect(tabela.querySelector("tbody tr")!.textContent).toContain("custeio + investimento");
  });

  it("baixa o PDF sem abrir o detalhe e só oferece download de concluídos", async () => {
    vi.mocked(salvarPdfRelatorioFinanceiro).mockResolvedValue(undefined);
    render(<RelatoriosFinanceiros />);
    const tabela = (await screen.findAllByRole("table", { name: "Relatórios gerados" }))[0];
    const botoes = within(tabela).getAllByRole("button",{name:"Baixar PDF"});
    expect(botoes).toHaveLength(1);
    fireEvent.click(botoes[0]);
    await waitFor(() => expect(salvarPdfRelatorioFinanceiro).toHaveBeenCalledWith(relatorios[0], expect.any(Function)));
    expect(window.location.pathname).toBe("/financeiro/relatorios");
  });

  it("baixa o PDF histórico pela lista sem habilitar o sítio inativo para operações", async () => {
    const privacidade = {
      usuario: "usuario", modos: {}, modosHistoricos: { 1: "GASTOS" as const }, verificando: false,
      revisao: 0, revisoesPorSitio: {}, revisoesCatalogos: {}, pendentes: [], errosPorSitio: {},
    };
    vi.mocked(salvarPdfRelatorioFinanceiro).mockResolvedValue(undefined);
    const tela = render(<PrivacidadeFinanceiraContexto.Provider value={{ ...privacidade, verificando: true }}><RelatoriosFinanceiros /></PrivacidadeFinanceiraContexto.Provider>);
    const botao = (await screen.findAllByRole("button", { name: "Baixar PDF" }))[0];
    expect(botao.hasAttribute("disabled")).toBe(true);
    tela.rerender(<PrivacidadeFinanceiraContexto.Provider value={privacidade}><RelatoriosFinanceiros /></PrivacidadeFinanceiraContexto.Provider>);
    fireEvent.click(screen.getAllByRole("button", { name: "Baixar PDF" })[0]);
    const verificar = vi.mocked(salvarPdfRelatorioFinanceiro).mock.calls[0][1]!;
    expect(verificar()).toBe(true);
    expect(modoFinanceiroVigente(privacidade, 1)).toBeUndefined();
    tela.unmount();
    expect(verificar()).toBe(false);
  });

  it("abre o relatório salvo ao clicar na linha", async () => {
    render(<RelatoriosFinanceiros />);
    const tabela = (await screen.findAllByRole("table", { name: "Relatórios gerados" }))[0];
    fireEvent.click(tabela.querySelectorAll("tbody tr")[0]);
    expect(window.location.pathname).toBe(`/financeiro/relatorios/${uid(12)}`);
    expect(obterRelatorioFinanceiro).toHaveBeenCalledWith(uid(12));
    expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(1);
  });

  it("novo relatório descarta o rascunho anterior; continuar o preserva", async () => {
    vi.mocked(obterRascunhoRelatorioFinanceiro).mockResolvedValue({ id: uid(1), versao: 2, updatedAt: "", configuracao: { nome: "Rascunho antigo" } });
    render(<RelatoriosFinanceiros />);
    fireEvent.click(await screen.findByRole("button", { name: "Continuar rascunho" }));
    expect(window.location.pathname).toBe("/financeiro/relatorios/novo");
    expect((await screen.findByLabelText<HTMLInputElement>("Nome do relatório")).value).toBe("Rascunho antigo");
    expect(descartarRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();

    cleanup(); window.history.replaceState(null, "", "/financeiro/relatorios");
    render(<RelatoriosFinanceiros />);
    fireEvent.click(await screen.findByRole("button", { name: "Novo relatório" }));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar e criar" }));
    await waitFor(() => expect(window.location.pathname).toBe("/financeiro/relatorios/novo"));
    expect(descartarRascunhoRelatorioFinanceiro).toHaveBeenCalled();
    expect((await screen.findByLabelText<HTMLInputElement>("Nome do relatório")).value).toMatch(/^Relatório financeiro — /);
  });

  it("sem permissão de exportar, só consulta o histórico", async () => {
    render(<RelatoriosFinanceiros podeExportar={false} />);
    await screen.findAllByRole("table", { name: "Relatórios gerados" });
    expect(screen.queryByRole("button", { name: "Novo relatório" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Baixar PDF/ })).toBeNull();
    expect(obterRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();
    expect(obterConfiguracoesFinanceiras).not.toHaveBeenCalled();
  });

  it("consulta o PDF salvo pelo link sem carregar lista, rascunho ou cadastros", async () => {
    window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}`);
    render(<RelatoriosFinanceiros />);
    expect(obterRelatorioFinanceiro).toHaveBeenCalledWith(uid(12));
    expect(obterRelatorioFinanceiro).toHaveBeenCalledTimes(1);
    expect(listarRelatoriosFinanceiros).not.toHaveBeenCalled();
    expect(obterRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();
    expect(obterConfiguracoesFinanceiras).not.toHaveBeenCalled();
  });

  it("mantém o app instalado em consulta e download sem carregar o formulário", async () => {
    definirModoAppParaTeste(true);
    render(<RelatoriosFinanceiros />);
    await screen.findAllByRole("table", { name: "Relatórios gerados" });
    expect(screen.queryByRole("button", { name: "Novo relatório" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Baixar PDF" })).toHaveLength(1);
    expect(obterRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();
    expect(obterConfiguracoesFinanceiras).not.toHaveBeenCalled();
  });

  it("um erro no rascunho não impede baixar uma emissão nem deixa sobrescrever o que ainda não foi lido", async () => {
    vi.mocked(obterRascunhoRelatorioFinanceiro).mockRejectedValueOnce(new Error("Rascunho indisponível"));
    render(<RelatoriosFinanceiros />);
    await screen.findAllByRole("table", { name: "Relatórios gerados" });
    expect(screen.getAllByRole("button", { name: "Baixar PDF" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Novo relatório" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await screen.findByRole("button", { name: "Novo relatório" });
    expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(1);
    expect(obterRascunhoRelatorioFinanceiro).toHaveBeenCalledTimes(2);
  });
});

it("filtra o histórico pela emissão sem alterar o período do documento salvo", async () => {
  render(<RelatoriosFinanceiros />);
  await screen.findAllByRole("table", { name: "Relatórios gerados" });
  fireEvent.click(screen.getByRole("button", { name: /^Período de emissão:/ }));
  fireEvent.click(screen.getByRole("button", { name: "Período personalizado" }));
  await alterarControle(screen.getByLabelText("Data inicial"), { target: { value: "2026-09-01" } });
  await alterarControle(screen.getByLabelText("Data final"), { target: { value: "2026-09-30" } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar período" }));
  expect(screen.queryByText("Fechamento julho")).toBeNull();
  expect(screen.getAllByText("Pecuária — agosto").length).toBeGreaterThan(0);
  expect(screen.getAllByText("01/08/2026 a 31/08/2026").length).toBeGreaterThan(0);
});

it("remove atualização habitual e recarrega o histórico ao voltar do detalhe", async () => {
  render(<RelatoriosFinanceiros />);
  const tabela = (await screen.findAllByRole("table", { name: "Relatórios gerados" }))[0];
  expect(screen.queryByRole("button", { name: /Atualizar/ })).toBeNull();
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(1);
  fireEvent.click(tabela.querySelectorAll("tbody tr")[0]);
  act(() => { window.history.replaceState(null, "", "/financeiro/relatorios"); window.dispatchEvent(new PopStateEvent("popstate")); });
  await waitFor(() => expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2));
});

it("ignora a carga antiga se voltar à lista enquanto ela ainda estiver pendente", async () => {
  let resolver!: (lista: RelatorioFinanceiro[]) => void;
  vi.mocked(listarRelatoriosFinanceiros).mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }));
  render(<RelatoriosFinanceiros />);
  act(() => { window.history.replaceState(null, "", `/financeiro/relatorios/${uid(12)}`); window.dispatchEvent(new PopStateEvent("popstate")); });
  act(() => { window.history.replaceState(null, "", "/financeiro/relatorios"); window.dispatchEvent(new PopStateEvent("popstate")); });
  await screen.findAllByRole("table", { name: "Relatórios gerados" });
  await act(async () => { resolver([]); });
  expect(screen.getAllByText("Pecuária — agosto").length).toBeGreaterThan(0);
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2);
});

it("oferece nova tentativa quando a primeira carga falha", async () => {
  vi.mocked(listarRelatoriosFinanceiros).mockRejectedValueOnce(new Error("Não foi possível carregar."));
  render(<RelatoriosFinanceiros />);
  fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
  await screen.findAllByRole("table", { name: "Relatórios gerados" });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2);
});

it("revalida apenas o histórico em processamento e para após a conclusão", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.mocked(listarRelatoriosFinanceiros).mockResolvedValueOnce([{ ...relatorios[0], status: "PROCESSANDO" }]).mockResolvedValue(relatorios);
  await act(async () => { render(<RelatoriosFinanceiros />); });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2);
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2);
  expect(obterRascunhoRelatorioFinanceiro).toHaveBeenCalledTimes(1);
  expect(obterConfiguracoesFinanceiras).not.toHaveBeenCalled();
});

it("pausa a revalidação enquanto oculto, retoma ao mostrar e cancela ao sair", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.mocked(listarRelatoriosFinanceiros).mockResolvedValue([{ ...relatorios[0], status: "PROCESSANDO" }]);
  const visibilidade = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  let tela!: ReturnType<typeof render>;
  await act(async () => { tela = render(<RelatoriosFinanceiros />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(1);
  visibilidade.mockReturnValue("visible");
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2);
  tela.unmount();
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2);
  visibilidade.mockRestore();
});

it("falha na revalidação interrompe novas chamadas até tentar novamente", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.mocked(listarRelatoriosFinanceiros).mockResolvedValueOnce([{ ...relatorios[0], status: "PROCESSANDO" }]).mockRejectedValueOnce(new Error("Rede indisponível"));
  await act(async () => { render(<RelatoriosFinanceiros />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(listarRelatoriosFinanceiros).toHaveBeenCalledTimes(2);
});

it("popstate volta à lista antes de 700 ms e permite recuperar edição após falha", async () => {
  vi.mocked(salvarRascunhoRelatorioFinanceiro).mockRejectedValue(new Error("Rede indisponível"));
  render(<RelatoriosFinanceiros />);
  fireEvent.click(await screen.findByRole("button", { name: "Novo relatório" }));
  await alterarControle(await screen.findByLabelText("Nome do relatório"), { target: { value: "Resumo recém-editado" } });
  act(() => { window.history.replaceState(null, "", "/financeiro/relatorios"); window.dispatchEvent(new PopStateEvent("popstate")); });
  expect(screen.getByRole("heading", { name: "Relatórios financeiros" })).toBeTruthy();
  await waitFor(() => expect(salvarRascunhoRelatorioFinanceiro).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Continuar rascunho" }));
  expect(window.location.pathname).toBe("/financeiro/relatorios/novo");
  expect((await screen.findByLabelText<HTMLInputElement>("Nome do relatório")).value).toBe("Resumo recém-editado");
});

it("novo relatório espera a gravação em andamento antes de descartar e limpa recuperação", async () => {
  let concluir!: (valor: Awaited<ReturnType<typeof salvarRascunhoRelatorioFinanceiro>>) => void;
  vi.mocked(salvarRascunhoRelatorioFinanceiro).mockImplementationOnce(() => new Promise(resolve => { concluir = resolve; }));
  render(<RelatoriosFinanceiros />);
  fireEvent.click(await screen.findByRole("button", { name: "Novo relatório" }));
  await alterarControle(await screen.findByLabelText("Nome do relatório"), { target: { value: "Não recriar este rascunho" } });
  await waitFor(() => expect(salvarRascunhoRelatorioFinanceiro).toHaveBeenCalledTimes(1), { timeout: 2000 });
  act(() => { window.history.replaceState(null, "", "/financeiro/relatorios"); window.dispatchEvent(new PopStateEvent("popstate")); });
  fireEvent.click(screen.getByRole("button", { name: "Novo relatório" }));
  fireEvent.click(await screen.findByRole("button", { name: "Descartar e criar" }));
  expect(descartarRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();
  await act(async () => { concluir({ id: uid(1), versao: 4, updatedAt: "", configuracao: parametros }); });
  await waitFor(() => expect(descartarRascunhoRelatorioFinanceiro).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(window.location.pathname).toBe("/financeiro/relatorios/novo"));
  expect(estadoRascunhoRelatorioAtivo().recuperacao).toBeNull();
  expect((await screen.findByLabelText<HTMLInputElement>("Nome do relatório")).value).toMatch(/^Relatório financeiro — /);
});

describe("editor aberto pela URL após a barra lateral carregar o rascunho", () => {
  const emitido = relatorios[0];
  const rascunho = { id: uid(8), versao: 3, updatedAt: emitido.geradoEm, configuracao: { ...parametros, nome: emitido.nome } };
  const caminho = "/financeiro/relatorios/novo";
  const privacidade = {
    usuario: "usuario", modos: { 1: "CONTAS" as const }, verificando: false,
    revisao: 0, revisoesPorSitio: {}, revisoesCatalogos: {}, pendentes: [], errosPorSitio: {},
  };
  afterEach(() => { cleanup(); setPropriedadeAtiva(null); });

  async function abrirEditor() {
    setPropriedadeAtiva(emitido.propriedadeId);
    window.history.replaceState(null, "", caminho);
    // A leitura já terminou quando a central monta. Não há cópia local do rascunho.
    prepararPublicacaoRascunhoRelatorio("leitura")(rascunho);
    render(<PrivacidadeFinanceiraContexto.Provider value={privacidade}><RelatoriosFinanceiros /></PrivacidadeFinanceiraContexto.Provider>);
    const nome = await screen.findByLabelText<HTMLInputElement>("Nome do relatório");
    expect(nome.value).toBe(emitido.nome);
    expect(obterRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();
    return nome;
  }

  function conferirEditor(nome: HTMLInputElement) {
    expect(window.location.pathname).toBe(caminho);
    expect(getPropriedadeAtiva()).toBe(emitido.propriedadeId);
    expect(screen.queryByRole("status", { name: "Preparando relatório" })).toBeNull();
    expect(screen.getByLabelText("Nome do relatório")).toBe(nome);
    expect(estadoRascunhoRelatorioAtivo()).toMatchObject({ conhecido: true, rascunho: null, editando: true });
    expect(obterRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();
  }

  it("mantém o editor e a autorização enquanto o PDF está em trânsito depois de consumir o rascunho", async () => {
    vi.mocked(gerarRelatorioFinanceiro).mockImplementationOnce(async () => {
      prepararPublicacaoRascunhoRelatorio("escrita")(null);
      return emitido;
    });
    let concluir!: () => void;
    vi.mocked(salvarPdfRelatorioFinanceiro).mockImplementationOnce(() => new Promise<void>(resolve => { concluir = resolve; }));
    const nome = await abrirEditor();
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    await waitFor(() => expect(salvarPdfRelatorioFinanceiro).toHaveBeenCalledTimes(1));
    expect(gerarRelatorioFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ nome: emitido.nome }), rascunho.versao);
    const vigente = vi.mocked(salvarPdfRelatorioFinanceiro).mock.calls[0][1]!;
    conferirEditor(nome);
    expect(vigente()).toBe(true);
    expect(listarRelatoriosFinanceiros).not.toHaveBeenCalled();
    await act(async () => concluir());
    expect(await screen.findByText(/foi gerado e o download do PDF começou/)).toBeTruthy();
    expect(window.location.pathname).toBe("/financeiro/relatorios");
    expect(vigente()).toBe(false);
  });

  it("limpa o rascunho sem desmontar o formulário nem retornar à preparação", async () => {
    const nome = await abrirEditor();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Limpar rascunho" })); });
    expect(descartarRascunhoRelatorioFinanceiro).toHaveBeenCalledTimes(1);
    conferirEditor(nome);
    expect(nome.value).toMatch(/^Relatório financeiro — /);
    expect(screen.queryByRole("button", { name: "Limpar rascunho" })).toBeNull();
    expect(screen.getByRole("button", { name: "Gerar relatório" })).toHaveProperty("disabled", false);
    expect(salvarRascunhoRelatorioFinanceiro).not.toHaveBeenCalled();
  });
});

// A consulta continua disponível em tabela; estes cenários verificam suas colunas e comandos.
beforeEach(preferirTabelas);

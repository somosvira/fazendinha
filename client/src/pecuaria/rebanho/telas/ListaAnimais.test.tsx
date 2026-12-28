import { preferirTabelas } from "@/lib/visualizacao.fixture";
import { alterarControle } from "../../../lib/controles.fixture";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "@/components/Toast";
import { ColunasProvider } from "@/components/colunas/ColunasProvider";
import { listarColunas, salvarColunas } from "@/components/colunas/api";
import { ListaAnimais } from "./ListaAnimais";
import { buscarFichaAnimal, desfazerMovimentacao, listarAnimais, listarCategorias, movimentarAnimais, obterCatalogos } from "../api";
import type { AnimalFicha, AnimalResumo, Catalogos } from "../types";

vi.mock("@/components/colunas/api", () => ({ listarColunas: vi.fn(), salvarColunas: vi.fn(), restaurarColunas: vi.fn() }));
vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  listarAnimais: vi.fn(),
  listarCategorias: vi.fn(),
  obterCatalogos: vi.fn(),
  buscarFichaAnimal: vi.fn(),
  movimentarAnimais: vi.fn(),
  desfazerMovimentacao: vi.fn(),
}));

const painelVazio = { totalAtivos: 0, porCategoria: [], porSitio: [], femeasAtivas: 0, receptorasAtivas: 0 };
const vazio = { itens: [], total: 0, painel: painelVazio };

const categoriaVaca = { id: "cat-vaca", nome: "Vaca", sexo: "F" as const, automatica: true, ativo: true, ordem: 10, idadeMinMeses: null, idadeMaxMeses: null, partos: "COM" as const, ideagriId: 7, padrao: true, regra: "com parto", animaisAtivos: 0, manuaisAbertas: 0 };
const catVaca = { id: "cat-vaca", nome: "Vaca" };

function criarAnimal(overrides: Partial<AnimalResumo>): AnimalResumo {
  return {
    id: "a1", brinco: "0001", nome: null, sexo: "F", categoria: catVaca, categoriaOrigem: "AUTOMATICA", categoriaCalculada: catVaca, idadeMeses: 30, idadeNaBaixa: false,
    dataNascimento: "2023-01-01", dataEntrada: "2023-01-01", origem: "NASCIDO",
    propriedade: { id: 1, nome: "Sede" }, lote: null, aptidao: "LEITE", papelReprodutivo: "NENHUM",
    composicaoRotulo: "", ultimoPeso: null, situacao: "ATIVO",
    gmdRecente: null, noLocalDesde: null, baixa: null,
    ...overrides,
  };
}

function criarFicha(overrides: Partial<AnimalFicha>): AnimalFicha {
  return {
    ...criarAnimal({}),
    brincoEletronico: null, sisbov: null, nascimentoEstimado: false, partosAntesDaEntrada: 0, observacao: null,
    composicao: [], historicoLocalizacoes: [], historicoDestinos: [], historicoPesagens: [], historicoCategoriasManuais: [],
    baixa: null,
    peso: { ultimo: null, gmdRecente: null, gmdDesdeEntrada: null, gmdPeriodo: { dias: null, valor: null, pesagens: 0 } },
    historicoBaixas: [],
    filiacao: { mae: null, pai: null },
    filhosCount: 0,
    ...overrides,
  };
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return <ToastProvider><ColunasProvider>{children}</ColunasProvider></ToastProvider>;
}

function montar(props: Partial<Parameters<typeof ListaAnimais>[0]> = {}) {
  return render(<ListaAnimais onAbrirAnimal={vi.fn()} onNovoAnimal={vi.fn()} {...props} />, { wrapper: Wrapper });
}

/* A TabelaFinanceira renderiza tabela E cartões simultaneamente no jsdom;
 * pegamos sempre a primeira ocorrência (mesma convenção de ListaLotes.test.tsx). */
const primeiro = (role: string, name: string | RegExp) => screen.getAllByRole(role, { name })[0];

afterEach(() => { cleanup(); vi.useRealTimers(); window.history.pushState(null, "", "/pecuaria/rebanho/animais"); });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver",class {observe(){} unobserve(){} disconnect(){}});
  if(!HTMLElement.prototype.scrollIntoView)HTMLElement.prototype.scrollIntoView=()=>{};
  vi.mocked(listarAnimais).mockResolvedValue(vazio as never);
  vi.mocked(listarColunas).mockResolvedValue([]);
  localStorage.removeItem("rionovo:usuario");
  vi.mocked(listarCategorias).mockResolvedValue({ itens: [categoriaVaca], semCategoria: 0 });
  vi.mocked(obterCatalogos).mockResolvedValue({ racas: [{ id: "raca-1", nome: "Nelore", sigla: "NE", base: true }], motivosBaixa: [], propriedades: [{ id: 1, nome: "Sede", apelido: null }], lotes: [] } as Catalogos);
});

function escolherMultiplo(label:string, valor:string) {
  const nomes:Record<string,string>={F:"Fêmeas",M:"Machos",COMPRADO:"Comprado",NASCIDO:"Nascido","raca-1":"Nelore","cat-vaca":"Vaca",ATIVO:"Ativos",BAIXADO:"Baixados"};
  fireEvent.click(screen.getByRole("button",{name:label}));
  fireEvent.click(screen.getByRole("option",{name:nomes[valor]??valor}));
  fireEvent.keyDown(screen.getByPlaceholderText("Buscar opção…"),{key:"Escape"});
}
const TODAS_AS_COLUNAS = ["brinco", "categoria", "idade", "sitio", "lote", "aptidao", "papel", "peso", "gmd", "reproducao", "del", "situacao"];
/** Escolha de colunas salva para a fazenda, carregada antes de montar a lista. */
function comColunas(colunas = TODAS_AS_COLUNAS) {
  vi.mocked(listarColunas).mockResolvedValue([{ tabela: "rebanho.animais", colunas, alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" }]);
}
const sessao = (u: object) => localStorage.setItem("rionovo:usuario", JSON.stringify({ id: 1, nome: "Rafael", email: "r@x", papel: "proprietario", abas: [], areas: [], flags: [], status: "ATIVO", dono: false, ...u }));

describe("ListaAnimais", () => {
  it("preserva os filtros e a URL do modal quando a lista permanece montada", async () => {
    window.history.replaceState(null, "", "/pecuaria/rebanho/animais?busca=estrela");
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();
    await waitFor(() => expect(listarAnimais).toHaveBeenCalledWith(expect.objectContaining({ busca: "estrela" })));
    fireEvent.click((await screen.findAllByRole("checkbox", { name: "Selecionar 0001" }))[0]);
    expect(screen.getByText("1 selecionado")).toBeTruthy();
    const destino = "/pecuaria/rebanho/animais/novo?retorno=%2Fpecuaria%2Frebanho%2Fanimais%3Fbusca%3Destrela";
    act(() => { window.history.pushState(null, "", destino); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(window.location.pathname + window.location.search).toBe(destino);
    act(() => { window.history.replaceState(null, "", "/pecuaria/rebanho/animais?busca=estrela"); window.dispatchEvent(new PopStateEvent("popstate")); });
    await waitFor(() => expect(window.location.search).toContain("busca=estrela"));
    expect(screen.getByText("1 selecionado")).toBeTruthy();
  });

  it("ignora a preferência antiga de cartões e mantém a tabela no desktop", async () => {
    window.history.replaceState(null, "", "/pecuaria/rebanho/animais?visualAnimais=visual");
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();

    expect(await screen.findByRole("table", { name: "Animais" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Visualização dos animais" })).toBeNull();
  });

  describe("lista compacta no celular", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === "(max-width: 900px)", addEventListener: vi.fn(), removeEventListener: vi.fn(),
      }));
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it("seleciona sem abrir a ficha e abre a ficha ao tocar na linha", async () => {
      vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({ id: "animal-1", nome: "Mimosa" })], total: 1, painel: painelVazio });
      const abrir = vi.fn();
      montar({ onAbrirAnimal: abrir });

      const lista = await screen.findByRole("list", { name: "Animais" });
      expect(screen.queryByRole("table", { name: "Animais" })).toBeNull();
      fireEvent.click(within(lista).getByRole("checkbox", { name: "Selecionar 0001" }));
      expect(screen.getByText("1 selecionado")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Movimentar 1 animal" })).toBeTruthy();
      expect(screen.getByRole("checkbox", { name: "Selecionar todos os animais desta página" })).toHaveProperty("checked", true);
      expect(screen.queryByRole("button", { name: /Aplicação|Coleta|Protocolo/i })).toBeNull();
      expect(abrir).not.toHaveBeenCalled();

      fireEvent.click(within(lista).getByRole("button", { name: /Abrir ficha.*0001.*Mimosa/ }));
      expect(abrir).toHaveBeenCalledTimes(1);
      expect(abrir).toHaveBeenCalledWith("animal-1");
    });

    it("mantém identificação, categoria e lote sem expor colunas não escolhidas", async () => {
      const animal = criarAnimal({
        nome: "Mimosa", lote: { id: "l", nome: "Lactantes" }, papelReprodutivo: "RECEPTORA",
        ultimoPeso: { kg: 510, data: "2026-10-29" }, gmdRecente: 1.5,
        contextoCartao: {
          situacaoReprodutiva: "GESTANTE", ocorrencias: [{ id: "o", nome: "Ocorrência comprovada", inicio: "2026-10-30" }],
          produtivo: { dataReferencia: "2026-10-30", situacaoProdutiva: "LACTANTE", del: 0, diasPosParto: 0, diasDesdeConfirmacao: null, idadeGestacionalDias: null, partosRealizados: 1, pendencias: [] },
        },
      });
      vi.mocked(listarAnimais).mockResolvedValue({ itens: [animal], total: 1, painel: painelVazio });
      montar();
      const lista = within(await screen.findByRole("list", { name: "Animais" }));
      for (const texto of ["0001", "Mimosa", "Vaca", "Lote Lactantes"]) expect(lista.getByText(texto)).toBeTruthy();
      expect(lista.queryByText(/Sede|Receptora|Ocorrência comprovada|Gestante|DEL|510 kg|GMD|29.10.2026|01.01.2023/i)).toBeNull();
    });

    it("avisa quando o papel está em revisão e evita presumir o estado reprodutivo ou produtivo", async () => {
      const animal = criarAnimal({ papelReprodutivoEstado: "CONFLITO", papelReprodutivo: null });
      vi.mocked(listarAnimais).mockResolvedValue({ itens: [animal], total: 1, painel: painelVazio });
      comColunas(["brinco", "papel", "reproducao", "del"]);
      montar();
      const lista = within(await screen.findByRole("list", { name: "Animais" }));
      expect(await lista.findByText("Papel em revisão")).toBeTruthy();
      expect(lista.queryByText(/Receptora|Gestante|Vazia|saudável|dias em lactação|DEL/i)).toBeNull();
    });
  });

  it("prioriza busca e lista sem repetir composição e indicadores do panorama", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();
    await screen.findAllByText("0001");
    expect(screen.getByRole("tab", { name: "Animais", selected: true })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Buscar por brinco ou nome" })).toBeTruthy();
    expect(screen.queryByLabelText("Resumo da consulta de animais")).toBeNull();
    expect(screen.queryByText("Composição por categoria")).toBeNull();
  });
  it("mostra apenas pesagem e movimentação no Rebanho ao selecionar a página e permite limpar o grupo", async () => {
    const itens = [criarAnimal({}), criarAnimal({ id: "a2", brinco: "0002" })];
    vi.mocked(listarAnimais).mockResolvedValue({ itens, total: itens.length, painel: painelVazio });
    const { container } = montar();
    const checkbox = await screen.findByRole("checkbox", { name: "Selecionar todos os animais desta página" });
    expect(checkbox.closest("thead")).toBeTruthy();
    expect(container.querySelector(".animais-acoes-coletivas")).toBeNull();
    fireEvent.click(checkbox);
    expect(screen.getByRole("button", { name: "Pesagem coletiva" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Movimentar 2 animais" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aplicação|Coleta|Protocolo/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(checkbox).toHaveProperty("checked", false);
    expect(container.querySelector(".animais-acoes-coletivas")).toBeNull();
  });
  it.each(["aptidao=REPRODUCAO", "aptidoes=LEITE&aptidoes=REPRODUCAO"])("restaura finalidade da URL %s e renderiza Reprodução", async consulta => {
    window.history.replaceState(null, "", `/pecuaria/rebanho/animais?${consulta}`);
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({ aptidao: "REPRODUCAO" })], total: 1, painel: painelVazio });
    comColunas();
    montar();
    await screen.findAllByText("0001");
    await screen.findByRole("columnheader", { name: "Finalidade" });
    expect(screen.getAllByText("Reprodução").length).toBeGreaterThan(0);
    const esperado = consulta.startsWith("aptidao=") ? { aptidao: "REPRODUCAO" } : { aptidoes: ["LEITE", "REPRODUCAO"] };
    expect(vi.mocked(listarAnimais).mock.calls.at(-1)?.[0]).toMatchObject(esperado);
    expect(screen.getByRole("button", { name: "Remover filtro: Finalidade: Reprodução" })).toBeTruthy();
    expect(window.location.search).toContain("REPRODUCAO");
  });

  it("seleciona Reprodução no filtro de finalidade e conserva a chave aptidoes na URL", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    escolherMultiplo("Finalidade", "Reprodução");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)?.[0]).toMatchObject({ aptidoes: ["REPRODUCAO"] }));
    expect(new URLSearchParams(window.location.search).getAll("aptidoes")).toEqual(["REPRODUCAO"]);
  });

  it("seleciona pelo espaço ao redor do checkbox sem abrir a ficha", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({}), criarAnimal({id:"a2",brinco:"0002"})], total: 2, painel: painelVazio });
    const onAbrirAnimal = vi.fn();
    montar({ onAbrirAnimal });
    const checkbox = (await screen.findAllByRole("checkbox", { name: "Selecionar 0001" }))[0];
    fireEvent.click(checkbox.closest("label")!);
    expect(onAbrirAnimal).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Pesagem coletiva" })).toBeTruthy();
    expect((checkbox as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("checkbox", { name: "Selecionar todos os animais desta página" })).toHaveProperty("indeterminate", true);
  });
  it("mostra e remove o filtro aplicado no painel", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    escolherMultiplo("Sexo", "F");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro: Sexo: Fêmeas" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]?.sexo).toBeUndefined());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("busca espera 300 ms sem digitar e faz uma única requisição", async () => {
    vi.useFakeTimers();
    montar();
    await act(async () => { await vi.runOnlyPendingTimersAsync(); });
    const inicial = vi.mocked(listarAnimais).mock.calls.length;
    const campo = screen.getByLabelText("Buscar por brinco ou nome");
    for (const texto of ["1", "10", "100", "1001"]) {
      await alterarControle(campo, { target: { value: texto } });
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    }
    expect(vi.mocked(listarAnimais).mock.calls.length).toBe(inicial);
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    const novas = vi.mocked(listarAnimais).mock.calls.slice(inicial);
    expect(novas).toHaveLength(1);
    expect(novas[0][0]).toMatchObject({ busca: "1001", page: 1 });
  });

  it("aplicar o filtro dispara uma única busca, já na página 1", async () => {
    montar();
    await screen.findByRole("button", { name: "Filtros" });
    const inicial = vi.mocked(listarAnimais).mock.calls.length;
    if (!screen.queryByRole("dialog")) fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    escolherMultiplo("Categoria", "cat-vaca");
    expect(vi.mocked(listarAnimais).mock.calls.length).toBe(inicial);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.length).toBe(inicial + 1));
    const novas = vi.mocked(listarAnimais).mock.calls.slice(inicial);
    expect(novas).toHaveLength(1);
    expect(novas[0][0]).toMatchObject({ categoriaIds: ["cat-vaca"], page: 1 });
  });

  it("sem permissão de lançar não oferece cadastro, seleção ou ações coletivas no Rebanho", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar({ podeLancar: false });
    await screen.findAllByText("0001");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Pesagem coletiva|Movimentar|Limpar seleção/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Novo animal/ })).toBeNull();
  });

  it("editar ignora a resposta de um clique anterior que chega fora de ordem (U3)", async () => {
    const itens = [criarAnimal({ id: "a1", brinco: "0001" }), criarAnimal({ id: "a2", brinco: "0002" })];
    vi.mocked(listarAnimais).mockResolvedValue({ itens, total: 2, painel: painelVazio });
    let resolverA1: (v: AnimalFicha) => void = () => undefined;
    vi.mocked(buscarFichaAnimal).mockImplementation((id) => {
      if (id === "a1") return new Promise((resolve) => { resolverA1 = resolve; });
      return Promise.resolve(criarFicha({ id: "a2", brinco: "0002" }));
    });
    montar();
    await screen.findAllByText("0001");

    // clica em editar 0001 (fica pendente) e depois em 0002 (resolve primeiro)
    fireEvent.click(primeiro("button", "Editar 0001"));
    fireEvent.click(primeiro("button", "Editar 0002"));
    await screen.findByRole("heading", { name: "Editar 0002" });

    // a resposta tardia do clique em 0001 não deve substituir a ficha já aberta
    resolverA1(criarFicha({ id: "a1", brinco: "0001" }));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole("heading", { name: "Editar 0002" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Editar 0001" })).toBeNull();
  });

  it("animal baixado não tem checkbox nem ações de editar/movimentar (K3)", async () => {
    const itens = [criarAnimal({ id: "a1", brinco: "0001", situacao: "ATIVO" }), criarAnimal({ id: "a2", brinco: "0002", situacao: "BAIXADO" })];
    vi.mocked(listarAnimais).mockResolvedValue({ itens, total: 2, painel: painelVazio });
    montar();
    await screen.findAllByText("0002");

    expect(primeiro("checkbox", "Selecionar 0001")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Selecionar 0002" })).toBeNull();
    expect(primeiro("button", "Editar 0001")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar 0002" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Movimentar 0002" })).toBeNull();

    // "selecionar todos" considera só os ativos
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar todos os animais desta página" }));
    expect((primeiro("checkbox", "Selecionar 0001") as HTMLInputElement).checked).toBe(true);
  });

  it("mantém a seleção coletiva ao refinar a busca", async () => {
    const primeiroAnimal = criarAnimal({ id: "a1", brinco: "GV3-S1" });
    const segundoAnimal = criarAnimal({ id: "a2", brinco: "GV3-S2" });
    vi.mocked(listarAnimais).mockImplementation(async ({ busca }) => ({
      itens: busca === "GV3-S2" ? [segundoAnimal] : [primeiroAnimal, segundoAnimal],
      total: busca === "GV3-S2" ? 1 : 2,
      painel: painelVazio,
    } as never));
    montar();
    await screen.findAllByText("GV3-S1");

    fireEvent.click(primeiro("checkbox", "Selecionar GV3-S1"));
    expect(screen.getByText("1 selecionado")).toBeTruthy();
    await alterarControle(screen.getByLabelText("Buscar por brinco ou nome"), { target: { value: "GV3-S2" } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await screen.findAllByText("GV3-S2");

    expect(screen.getByText("1 selecionado")).toBeTruthy();
    expect((primeiro("checkbox", "Selecionar GV3-S2") as HTMLInputElement).checked).toBe(false);
  });

  it("movimentar mostra o toast com Desfazer, igual ao da página do lote (K8)", async () => {
    const itens = [criarAnimal({ id: "a1", brinco: "0001" })];
    vi.mocked(listarAnimais).mockResolvedValue({ itens, total: 1, painel: painelVazio });
    vi.mocked(movimentarAnimais).mockResolvedValue({ movimentacaoId: "mov-1", movidos: 1 });
    vi.mocked(desfazerMovimentacao).mockResolvedValue({ desfeitos: 1 });
    montar();
    await screen.findAllByText("0001");

    fireEvent.click(primeiro("button", "Movimentar 0001"));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Sítio de destino"), { target: { value: "1" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Movimentar" }));

    const toast = await screen.findByText("1 animal movimentado");
    expect(toast).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(desfazerMovimentacao).toHaveBeenCalledWith("mov-1", "Desfeito logo após a movimentação"));
  });

  it("sexo, origem e raça são enviados para listarAnimais", async () => {
    // itens não-vazios: uma nova busca não deve fazer a página inteira voltar
    // ao loader entre uma troca de filtro e a próxima (K1 — só a tabela recarrega)
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    await screen.findByRole("button", {name:"Raça"});
    escolherMultiplo("Sexo", "F");
    escolherMultiplo("Origem", "COMPRADO");
    escolherMultiplo("Raça", "raca-1");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ sexos: ["F"], origens: ["COMPRADO"], racaIds: ["raca-1"], page: 1 }));
  });

  it("idade mínima e máxima (em meses) são enviadas como número", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    await screen.findByLabelText("Idade mínima (meses)");
    await alterarControle(screen.getByLabelText("Idade mínima (meses)"), { target: { value: "12" } });
    await alterarControle(screen.getByLabelText("Idade máxima (meses)"), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ idadeMinMeses: 12, idadeMaxMeses: 24 }));
  });

  it("categoria \"Sem categoria\" envia semCategoria e \"Só forçadas\" envia categoriaOrigem", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    const select = await screen.findByLabelText("Critério especial de categoria") as HTMLSelectElement;
    await alterarControle(select, { target: { value: "__sem_categoria__" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ semCategoria: true }));
    expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0].categoriaId).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    await alterarControle(screen.getByLabelText("Critério especial de categoria"), { target: { value: "__so_forcadas__" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ categoriaOrigem: "MANUAL" }));
  });

  it("ordenação troca ordenar e direcao", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    const select = await screen.findByLabelText("Ordenar por") as HTMLSelectElement;
    await alterarControle(select, { target: { value: "nascimento-desc" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ ordenar: "nascimento", direcao: "desc" }));
  });

  it("ordena pelo cabeçalho usando a consulta do servidor, preserva filtros e reinicia a paginação", async () => {
    window.history.replaceState(null, "", "/pecuaria/rebanho/animais?busca=estrela&page=2");
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 100, painel: painelVazio });
    comColunas();
    montar();
    const brinco = await screen.findByRole("columnheader", { name: "Brinco / nome" });
    expect(brinco.getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(brinco);
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ ordenar: "brinco", direcao: "desc", busca: "estrela", page: 1 }));
    const idade = await screen.findByRole("columnheader", { name: "Idade" });
    fireEvent.click(idade);
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ ordenar: "nascimento", direcao: "desc", busca: "estrela", page: 1 }));
    const idadeAtualizada = await screen.findByRole("columnheader", { name: "Idade" });
    expect(idadeAtualizada.getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(idadeAtualizada);
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ ordenar: "nascimento", direcao: "asc" }));
    expect((await screen.findByRole("columnheader", { name: "Idade" })).getAttribute("aria-sort")).toBe("descending");
  });

  it("não equipara idade na baixa à data de nascimento para ordenar registros baixados", async () => {
    window.history.replaceState(null, "", "/pecuaria/rebanho/animais?situacao=BAIXADO");
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({ situacao: "BAIXADO", idadeNaBaixa: true })], total: 1, painel: painelVazio });
    comColunas();
    montar();
    await screen.findByRole("table", { name: "Animais" });
    const idade = await screen.findByRole("columnheader", { name: /Idade/ });
    expect(idade.hasAttribute("data-ordenavel")).toBe(false);
    expect(within(idade).queryByRole("button", { name: /^Ordenar por/ })).toBeNull();
  });

  it("tipo de baixa e período só aparecem com Baixados/Todas e são enviados", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    await screen.findByRole("button", {name:"Situação"});
    expect(screen.queryByLabelText("Filtrar por tipo de baixa")).toBeNull();
    escolherMultiplo("Situação", "BAIXADO");
    await screen.findByLabelText("Filtrar por tipo de baixa");
    await alterarControle(screen.getByLabelText("Filtrar por tipo de baixa"), { target: { value: "VENDA" } });
    await alterarControle(screen.getByLabelText("Baixa de"), { target: { value: "2026-01-01" } });
    await alterarControle(screen.getByLabelText("Baixa até"), { target: { value: "2026-03-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(vi.mocked(listarAnimais).mock.calls.at(-1)![0]).toMatchObject({ situacoes: ["ATIVO", "BAIXADO"], tipoBaixa: "VENDA", baixaDe: "2026-01-01", baixaAte: "2026-03-01" }));
  });

  it("lê os filtros iniciais da query string (deep-link da Visão geral/Cadastros)", async () => {
    window.history.pushState(null, "", "/pecuaria/rebanho/animais?situacao=BAIXADO&tipoBaixa=VENDA&semCategoria=true");
    montar();
    await waitFor(() => expect(listarAnimais).toHaveBeenCalled());
    expect(vi.mocked(listarAnimais).mock.calls[0][0]).toMatchObject({ situacao: "BAIXADO", tipoBaixa: "VENDA", semCategoria: true });
    fireEvent.click(await screen.findByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("button", {name:"Situação"}).textContent).toContain("Baixados");
  });

  it("conserva o GMD recente nas colunas adicionais", async () => {
    const itens = [criarAnimal({ id: "a1", brinco: "0001", gmdRecente: 0.512 })];
    vi.mocked(listarAnimais).mockResolvedValue({ itens, total: 1, painel: painelVazio });
    montar();
    await screen.findAllByText("0001");
    expect(screen.queryByRole("columnheader", { name: "Último peso" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "GMD" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Reprodução" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "DEL" })).toBeNull();
    cleanup();
    comColunas();
    montar();
    await screen.findByRole("columnheader", { name: "GMD" });
    expect(screen.getByRole("columnheader", { name: "Reprodução" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "DEL" })).toBeTruthy();
    expect(screen.getAllByText("+0,512 kg/dia").length).toBeGreaterThan(0);
  });

  it("mostra a situação comprovada e DEL zero sem confundir os dois eixos", async () => {
    const contextoCartao: NonNullable<AnimalResumo["contextoCartao"]> = {
      situacaoReprodutiva: "GESTANTE", ocorrencias: [],
      produtivo: { dataReferencia: "2026-10-30", situacaoProdutiva: "LACTANTE", del: 0, diasPosParto: 0, diasDesdeConfirmacao: null, idadeGestacionalDias: null, partosRealizados: 1, pendencias: [] },
    };
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({contextoCartao})], total: 1, painel: painelVazio });
    comColunas();
    montar();
    await screen.findAllByText("0001");
    await screen.findByRole("columnheader", { name: "DEL" });
    expect(screen.getAllByText("Gestante").length).toBeGreaterThan(0);
    expect(screen.getAllByText("0 dias").length).toBeGreaterThan(0);
  });

  it("preserva desconhecido e não aplicável e não apresenta DEL de vaca seca", async () => {
    const contextoCartao: NonNullable<AnimalResumo["contextoCartao"]> = {
      situacaoReprodutiva: null, ocorrencias: [],
      produtivo: { dataReferencia: "2026-10-30", situacaoProdutiva: "SECA", del: 123, diasPosParto: 123, diasDesdeConfirmacao: null, idadeGestacionalDias: null, partosRealizados: 1, pendencias: [] },
    };
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({contextoCartao}), criarAnimal({id:"macho",brinco:"M01",sexo:"M"})], total: 2, painel: painelVazio });
    comColunas();
    montar();
    await screen.findAllByText("0001");
    await screen.findByRole("columnheader", { name: "DEL" });
    expect(screen.queryByText("Sem informação")).toBeNull();
    expect(screen.getByRole("row", { name: /0001/ }).querySelector('[data-fin-coluna="reproducao"]')?.textContent).toBe("—");
    expect(screen.queryByText("Não se aplica")).toBeNull();
    expect(screen.getByRole("row", { name: /M01/ }).querySelector('[data-fin-coluna="reproducao"]')?.textContent).toBe("—");
    expect(screen.queryByText("Vazia")).toBeNull();
    expect(screen.queryByText("123 dias")).toBeNull();
  });

  it("abre a explicação do travessão sem abrir a ficha e fecha com Escape", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({sexo:"M"})], total: 1, painel: painelVazio });
    const onAbrirAnimal = vi.fn();
    comColunas();
    montar({onAbrirAnimal});
    await screen.findAllByText("0001");
    await screen.findByRole("columnheader", { name: "DEL" });
    const gatilho = within(screen.getByRole("row", {name:/0001/})).getAllByRole("button", {name:"Não se aplica"})[0];
    expect(gatilho.textContent).toBe("—");
    fireEvent.click(gatilho);
    expect(await screen.findByText("Não se aplica")).toBeTruthy();
    expect(onAbrirAnimal).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), {key:"Escape"});
    await waitFor(() => expect(screen.queryByText("Não se aplica")).toBeNull());
  });

  it("situação identifica baixados sem repetir uma coluna de baixa", async () => {
    const itens = [criarAnimal({ id: "a1", brinco: "0001", situacao: "BAIXADO", baixa: { data: "2026-01-10", tipo: "VENDA" } })];
    vi.mocked(listarAnimais).mockResolvedValue({ itens, total: 1, painel: painelVazio });
    montar();
    await screen.findAllByText("0001");
    expect(screen.queryByText("Venda")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    escolherMultiplo("Situação", "BAIXADO");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(listarAnimais).toHaveBeenLastCalledWith(expect.objectContaining({ situacoes: ["ATIVO", "BAIXADO"] })));
    expect(screen.queryByRole("columnheader",{name:"Baixa"})).toBeNull();
  });

  it("mostra somente os filtros selecionados na página", async () => {
    const painelComDados = { totalAtivos: 42, porCategoria: [{ categoria: catVaca, total: 30 }, { categoria: null, total: 12 }], porSitio: [], femeasAtivas: 0, receptorasAtivas: 0 };
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [], total: 0, painel: painelComDados });
    montar();
    await screen.findByText("Nenhum animal encontrado com os filtros selecionados.");
    expect(screen.queryByLabelText("Resumo da consulta de animais")).toBeNull();
    expect(screen.getByRole("button", { name: "Remover filtro: Situação: Ativos" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Filtrar por categoria" })).toBeNull();
  });
});


describe("Pesagem e manejo", () => {
  it("reutiliza a seleção da lista e abre a pesagem coletiva existente", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({ nome: "Aurora" })], total: 1, painel: painelVazio });
    montar({ variante: "pesagem" });
    await screen.findByRole("heading", { name: "Pesagem e manejo" });
    fireEvent.click(primeiro("checkbox", "Selecionar 0001"));
    expect(screen.queryByRole("button", { name: "Aplicação" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Novo animal" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pesagem coletiva" }));
    const painel = await screen.findByRole("dialog");
    expect(within(painel).getByLabelText(/0001 · Aurora · peso/)).toBeTruthy();
    expect(within(painel).getByRole("button", { name: "Conferir pesos" })).toBeTruthy();
  });

  it("mantém os filtros adicionais e tira a opção de mostrar todas as colunas dos Filtros", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    montar();
    await screen.findAllByText("0001");
    expect(screen.queryByRole("columnheader", { name: "Idade" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("button", { name: "Papel reprodutivo" })).toBeTruthy();
    expect(screen.queryByLabelText("Mostrar todas as colunas")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const nav = screen.getByText("Animais", { selector: "button" }).parentElement!;
    expect(within(nav).getAllByRole("tab").map((b) => b.textContent)).toEqual(["Visão geral", "Animais", "Lotes"]);
  });
});

it("não apresenta vazio confirmado enquanto o próximo filtro está carregando", async()=>{
 let resolver: (v:typeof vazio)=>void=()=>{};
 vi.mocked(listarAnimais).mockResolvedValueOnce(vazio).mockReturnValueOnce(new Promise(resolve=>{resolver=resolve;}));
 montar(); await screen.findByText("Nenhum animal encontrado com os filtros selecionados.");
 await alterarControle(screen.getByLabelText("Buscar por brinco ou nome"),{target:{value:"nova busca"}});
 await waitFor(()=>expect(listarAnimais).toHaveBeenCalledTimes(2));
 expect(screen.getByRole("status").textContent).toContain("Atualizando animais");
 expect(screen.queryByText("Nenhum animal encontrado com os filtros selecionados.")).toBeNull();
 await act(async()=>resolver(vazio));
 expect(screen.getByText("Nenhum animal encontrado com os filtros selecionados.")).toBeTruthy();
});

it("recupera uma página que deixou de existir sem afirmar ausência de animais",async()=>{
 window.history.replaceState({},"","/pecuaria/rebanho/animais?page=3");
 let concluir!: (resultado: Awaited<ReturnType<typeof listarAnimais>>) => void;
 const proximaPagina = new Promise<Awaited<ReturnType<typeof listarAnimais>>>(resolve => { concluir = resolve; });
 vi.mocked(listarAnimais).mockImplementation(filtros => filtros?.page === 1 ? proximaPagina : Promise.resolve({itens:[],total:5,painel:painelVazio}));
 montar();
 await waitFor(()=>expect(vi.mocked(listarAnimais).mock.calls.at(-1)?.[0]?.page).toBe(1));
 expect(screen.queryByText("Nenhum animal encontrado com os filtros selecionados.")).toBeNull();
 await act(async()=>concluir({itens:[criarAnimal({})],total:5,painel:painelVazio}));
 await screen.findAllByText("0001");
 expect(vi.mocked(listarAnimais).mock.calls.at(-1)?.[0]?.page).toBe(1);
 expect(screen.queryByText("Nenhum animal encontrado com os filtros selecionados.")).toBeNull();
 expect(new URLSearchParams(window.location.search).get("page")).toBeNull();
});


describe("rascunho dos filtros de animais", () => {
  it("só atualiza consulta e URL ao aplicar o conjunto de alterações", async () => {
    montar();
    await screen.findByText("Nenhum animal encontrado com os filtros selecionados.");
    const inicial = vi.mocked(listarAnimais).mock.calls.length;
    const endereco = window.location.href;
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    escolherMultiplo("Sexo", "F");
    await alterarControle(screen.getByLabelText("Idade mínima (meses)"), { target: { value: "12" } });
    await alterarControle(screen.getByLabelText("Idade máxima (meses)"), { target: { value: "24" } });
    expect(vi.mocked(listarAnimais).mock.calls.length).toBe(inicial);
    expect(window.location.href).toBe(endereco);
    expect(screen.queryByRole("button", { name: "Remover filtro: Sexo: Fêmeas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(listarAnimais).toHaveBeenCalledTimes(inicial + 1));
    expect(vi.mocked(listarAnimais).mock.calls.at(-1)?.[0]).toMatchObject({ sexos: ["F"], idadeMinMeses: 12, idadeMaxMeses: 24, page: 1 });
    expect(new URLSearchParams(window.location.search).get("idadeMinMeses")).toBe("12");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["Fechar"])("%s descarta alterações e reabre os filtros efetivamente aplicados", async (acao) => {
    window.history.replaceState(null, "", "/pecuaria/rebanho/animais?idadeMinMeses=6");
    montar();
    await screen.findByText("Nenhum animal encontrado com os filtros selecionados.");
    const inicial = vi.mocked(listarAnimais).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    await alterarControle(screen.getByLabelText("Idade mínima (meses)"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: acao }));
    expect(vi.mocked(listarAnimais).mock.calls.length).toBe(inicial);
    expect(new URLSearchParams(window.location.search).get("idadeMinMeses")).toBe("6");
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    expect((screen.getByLabelText("Idade mínima (meses)") as HTMLInputElement).value).toBe("6");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect((screen.getByLabelText("Idade mínima (meses)") as HTMLInputElement).value).toBe("");
    expect(new URLSearchParams(window.location.search).get("idadeMinMeses")).toBe("6");
    expect(vi.mocked(listarAnimais).mock.calls.length).toBe(inicial);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() => expect(listarAnimais).toHaveBeenCalledTimes(inicial + 1));
    expect(new URLSearchParams(window.location.search).has("idadeMinMeses")).toBe(false);
  });
});

// A consulta continua disponível em tabela; estes cenários verificam suas colunas e comandos.
beforeEach(preferirTabelas);

it("na Sanidade mostra só as três ações sanitárias após selecionar e abre a planilha na ordem da lista", async () => {
  const itens = [criarAnimal({}), criarAnimal({ id: "a2", brinco: "0002" })];
  vi.mocked(listarAnimais).mockResolvedValue({ itens, total: itens.length, painel: painelVazio });
  montar({ variante: "sanidade" });
  await screen.findAllByText("0001");
  expect(screen.queryByRole("button", { name: "Coleta" })).toBeNull();
  fireEvent.click(primeiro("checkbox", "Selecionar 0002"));
  fireEvent.click(primeiro("checkbox", "Selecionar 0001"));
  expect(screen.queryByRole("button", { name: "Pesagem coletiva" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Movimentar/ })).toBeNull();
  expect(screen.getByText("2 selecionados")).toBeTruthy();
  expect(screen.queryByText("2 animais")).toBeNull();
  expect(screen.getByRole("button", { name: "Coleta" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Aplicação" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Iniciar protocolo" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  const tabela = screen.getByRole("table", { name: "Participantes do ciclo" });
  expect([...tabela.querySelectorAll("tbody")].map(t => t.getAttribute("aria-label"))).toEqual(["0001", "0002"]);
  fireEvent.click(screen.getByRole("button", { name: "Voltar aos animais" }));
  expect(await screen.findByText("2 selecionados")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Iniciar protocolo" }));
  fireEvent.click(screen.getByRole("button", { name: "Retirar 0001 da seleção" }));
  expect(screen.queryByRole("rowgroup", { name: "0001" })).toBeNull();
  expect(screen.getByRole("rowgroup", { name: "0002" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Voltar aos animais" }));
  await screen.findAllByText("0002");
  expect(primeiro("checkbox", "Selecionar 0001")).toHaveProperty("checked", false);
  expect(primeiro("checkbox", "Selecionar 0002")).toHaveProperty("checked", true);
});

it("abre os protocolos em Sanidade e conserva a busca de animais na volta", async () => {
  vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
  window.history.replaceState(null, "", "/pecuaria/sanidade?aba=animais&busca=0001");
  montar({ variante: "sanidade" });
  await screen.findAllByText("0001");
  fireEvent.click(primeiro("checkbox", "Selecionar 0001"));
  fireEvent.click(screen.getByRole("button", { name: "Iniciar protocolo" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("table", { name: "Participantes do ciclo" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Voltar aos animais" }));
  expect(await screen.findByLabelText("Buscar por brinco ou nome")).toHaveProperty("value", "0001");
});

describe("colunas escolhidas pela fazenda", () => {
  const cabecalhos = () => screen.getAllByRole("columnheader").map(th => th.textContent?.trim() ?? "");

  it("segue a ordem salva e mostra quem definiu", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    comColunas(["lote", "brinco", "idade"]);
    montar();
    await screen.findByRole("columnheader", { name: "Idade" });
    expect(cabecalhos().filter(Boolean)).toEqual(["Lote", "Brinco / nome", "Idade", "Ações"]);
    expect(screen.getByText("Colunas definidas por Rafael · 21/12/2026")).toBeTruthy();
  });

  it("sem permissão de lançar, a escolha não traz seleção nem Ações", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    comColunas(["brinco", "idade"]);
    montar({ podeLancar: false });
    await screen.findByRole("columnheader", { name: "Idade" });
    expect(cabecalhos().filter(Boolean)).toEqual(["Brinco / nome", "Idade"]);
    expect(screen.queryByRole("checkbox", { name: /Selecionar/ })).toBeNull();
  });

  it.each(["pesagem", "sanidade"] as const)("%s usa colunas próprias, mesmo para o dono da fazenda", async (variante) => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    sessao({ dono: true });
    comColunas(["brinco", "idade"]);
    const { rerender } = montar({ variante });
    await screen.findAllByText("0001");
    expect(listarColunas).not.toHaveBeenCalled();
    expect(screen.getByRole("columnheader", { name: "Categoria" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Idade" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Colunas" })).toBeNull();
    expect(screen.queryByText(/Colunas definidas por/)).toBeNull();

    rerender(<ListaAnimais variante="rebanho" onAbrirAnimal={vi.fn()} onNovoAnimal={vi.fn()} />);
    await screen.findByRole("columnheader", { name: "Idade" });
    expect(listarColunas).toHaveBeenCalledTimes(1);
    expect(listarAnimais).toHaveBeenLastCalledWith(expect.objectContaining({ comContexto: true }));
    expect(screen.getByRole("button", { name: "Colunas" })).toBeTruthy();
  });

  it("quem não gerencia acessos não vê o botão Colunas; o dono vê e salva", async () => {
    vi.mocked(listarAnimais).mockResolvedValue({ itens: [criarAnimal({})], total: 1, painel: painelVazio });
    sessao({ flags: ["lancar"] });
    montar();
    await screen.findAllByText("0001");
    expect(screen.queryByRole("button", { name: "Colunas" })).toBeNull();
    cleanup();
    sessao({ dono: true });
    vi.mocked(salvarColunas).mockResolvedValue({ tabela: "rebanho.animais", colunas: ["brinco", "categoria", "lote", "situacao", "idade"], alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" });
    montar();
    await screen.findAllByText("0001");
    fireEvent.click(screen.getByRole("button", { name: "Colunas" }));
    fireEvent.click(await screen.findByRole("button", { name: "Pôr Idade" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar para a fazenda" }));
    await screen.findByRole("columnheader", { name: "Idade" });
    expect(salvarColunas).toHaveBeenCalledWith("rebanho.animais", ["brinco", "categoria", "lote", "situacao", "idade"]);
  });
});

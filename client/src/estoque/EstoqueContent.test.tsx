// @vitest-environment jsdom
import { abrirFiltrosConsulta, aplicarFiltrosConsulta } from "@/lib/controles.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { uid } from "../lib/uid.fixture";
import { SEM_VINCULO } from "../lib/ids";
import { getPropriedadeAtiva, setPropriedadeAtiva } from "../propriedadeScope";

vi.mock("../financeiro/FormProduto", () => ({ FormProduto: () => null }));

import { motivosForaDoDisponivel, EstoqueContent } from "./EstoqueContent";
import type { SaldoDTO } from "./api";
import { limparConsultasEstoque } from "./cacheConsulta";
import { lerOrigemReposicaoEstoque } from "./navegacao";

const pdf = vi.hoisted(() => ({ gerarPdfReposicao: vi.fn(), save: vi.fn() }));
vi.mock("./reposicao-pdf", () => ({ gerarPdfReposicao: pdf.gerarPdfReposicao }));

type Dados = { propriedades?: unknown[]; saldos?: unknown[]; movimentos?: unknown[]; entradas?: unknown[]; modo?: "POR_SITIO" | "UNICO" };

// Espiona o `fetch` global (o `req()` de estoque/api.ts passa por ele) em vez de
// mockar o módulo — `useSaldos` chama `listarSaldos` como identificador local
// dentro do mesmo arquivo, então mockar só o export não intercepta a chamada.
function mockFetch(d: Dados = {}) {
  const pagina = (itens: unknown[]) => ({ itens, total: itens.length });
  return vi.fn((url: string, _init?: RequestInit) => {
    const body = url === "/api/estoque/configuracao" ? { modo: d.modo ?? "POR_SITIO", versao: "1", impedimentos: [] }
      : url.startsWith("/api/propriedades") ? d.propriedades ?? []
      : /\/estoque\/saldos/.test(url) ? d.saldos ?? []
      : /\/estoque\/movimentos\?tipo=ENTRADA/.test(url) ? pagina(d.entradas ?? [])
      : /\/estoque\/movimentos/.test(url) ? pagina(d.movimentos ?? [])
      : [];
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);
  });
}

const produtoId = uid(1);
const centroId = uid(5);
const categoria = { id: uid(100), nome: "Alimentação", };
const saldo = (o: Record<string, unknown>) => ({ produtoId, nome: "Ração", materialGeneticoId: null, categoria, unidade: "KG", centrosCusto: [], saldo: 15, custoMedio: 6, valor: 90, minimoEstoque: null, abaixoMinimo: false, ...o });
const mov = (o: Record<string, unknown>) => ({ id: uid(10), seq: 1, produtoId, produto: "Ração", materialGeneticoId: null, centrosCusto: [], tipo: "ENTRADA", origem: "COMPRA", status: "CONFIRMADO", reversaoDeId: null, data: "2026-09-10", quantidade: 10, custoUnitario: 6, valorTotal: 60, fornecedor: null, observacao: null, operacaoId: null, operacaoNumero: null, vinculo: null, ...o });

function sessao(areas: string[], flags: string[] = [], dono = false) {
  localStorage.setItem("rionovo:usuario", JSON.stringify({ id: 1, nome: "T", email: "t@x", papel: "x", abas: [], areas, flags, status: "ATIVO", dono }));
}

async function selecionarFiltro(rotulo: string, opcao: string) {
  let lateral: HTMLElement | null = null;
  if (!screen.queryByLabelText(rotulo)) {
    const botoes = screen.getAllByRole("button", { name: /Filtros/ });
    fireEvent.click(botoes[botoes.length - 1]);
    lateral = await screen.findByRole("dialog", {name:"Filtros"});
  }
  fireEvent.click(screen.getByLabelText(rotulo));
  fireEvent.click(await screen.findByRole("option", { name: opcao }));
  if(lateral){fireEvent.click(within(lateral).getByRole("button",{name:"Aplicar filtros"})); await waitFor(()=>expect(screen.queryByRole("dialog",{name:"Filtros"})).toBeNull());}
}

const resumoEstoque = () => within(document.querySelector<HTMLElement>(".estoque-indicadores")!);
function mostrarMovimentos() { fireEvent.mouseDown(screen.getByRole("tab", { name: "Movimentações" })); }

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); setPropriedadeAtiva(null); window.history.replaceState({}, "", "/"); });
beforeEach(() => {
  limparConsultasEstoque();
  localStorage.setItem("terrano:consultas:sessao:visualEstoque","tabela");
  localStorage.setItem("terrano:consultas:1:visualEstoque","tabela");
  vi.stubGlobal("fetch", mockFetch());
  if (!HTMLElement.prototype.scrollIntoView) HTMLElement.prototype.scrollIntoView = vi.fn();
});

function chamouSaldos(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.some(([url]) => /\/estoque\/saldos/.test(String(url)));
}

describe("busca de produto cadastrado sem estoque", () => {
  const abrir = async (saldos: unknown[]) => {
    vi.stubGlobal("fetch", mockFetch({ saldos }));
    render(<EstoqueContent />);
    await screen.findByText("Ração");
  };
  const buscar = (termo: string) => fireEvent.change(screen.getByRole("searchbox", { name: "Buscar produto" }), { target: { value: termo } });
  const zerado = (n: number, nome: string) => saldo({ produtoId: uid(n), nome, saldo: 0, valor: 0 });

  it("avisa que o produto está no Catálogo e leva até ele mantendo a busca", async () => {
    await abrir([saldo({}), zerado(2, "Biovit")]);
    buscar("BIOVIT");
    expect(await screen.findByText("Biovit está no Catálogo, sem estoque.")).toBeTruthy();
    expect(screen.queryByText("Nenhum produto bate com a busca.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver no Catálogo" }));
    expect(await screen.findByRole("link", { name: "Biovit" })).toBeTruthy();
    expect(new URLSearchParams(location.search).get("aba")).toBe("catalogo");
  });
  it("conta os produtos sem estoque quando a busca encontra vários", async () => {
    await abrir([saldo({}), zerado(2, "Biovit"), zerado(3, "Biovit Plus")]);
    buscar("biovit");
    expect(await screen.findByText("2 produtos da busca estão no Catálogo, sem estoque.")).toBeTruthy();
  });
  it("mantém o aviso de busca vazia quando o produto não existe", async () => {
    await abrir([saldo({}), zerado(2, "Biovit")]);
    buscar("inexistente");
    expect(await screen.findByText("Nenhum produto bate com a busca.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver no Catálogo" })).toBeNull();
  });
});

describe("EstoqueContent — filtro inicial vindo do módulo", () => {
  it("usa o escopo consolidado da sidebar e descarta filtro de sítio redundante", async () => {
    window.history.replaceState(null, "", "/estoque?propriedadeId=7");
    const consulta = mockFetch();
    vi.stubGlobal("fetch", consulta);
    render(<EstoqueContent />);
    await waitFor(() => expect(chamouSaldos(consulta)).toBe(true));
    expect(consulta.mock.calls.some(([url]) => url.includes("/estoque/movimentos"))).toBe(false);
    mostrarMovimentos();
    await waitFor(() => expect(consulta.mock.calls.filter(([url]) => /\/estoque\/(saldos|movimentos)/.test(url)).length).toBe(3));
    for (const [, init] of consulta.mock.calls.filter(([url]) => /\/estoque\/(saldos|movimentos)/.test(url))) expect(init?.headers).not.toHaveProperty("X-Propriedade-Id");
    expect(getPropriedadeAtiva()).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Sítio no estoque" })).toBeNull();
    expect(new URLSearchParams(window.location.search).get("propriedadeId")).toBeNull();
  });
  it("mantém consulta no sítio ativo e descarta filtro URL incompatível", async () => {
    setPropriedadeAtiva(2);
    window.history.replaceState(null, "", "/estoque?propriedadeId=7");
    const consulta = mockFetch();
    vi.stubGlobal("fetch", consulta);
    render(<EstoqueContent />);
    await waitFor(() => expect(consulta.mock.calls.some(([url]) => /\/estoque\/saldos/.test(url))).toBe(true));
    for (const [, init] of consulta.mock.calls.filter(([url]) => /\/estoque\/(saldos|movimentos)/.test(url))) expect(init?.headers).toMatchObject({ "X-Propriedade-Id": "2" });
    expect(new URLSearchParams(window.location.search).get("propriedadeId")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Sítio no estoque" })).toBeNull();
    expect(getPropriedadeAtiva()).toBe(2);
  });
  it("abre o movimento exato no sítio histórico e oferece o estorno", async () => {
    window.history.replaceState({}, "", `/estoque?movimentoId=${uid(10)}&propriedadeId=7`);
    const scroll = vi.fn();
    const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scroll });
    try {
      sessao(["pecuaria"]);
      vi.stubGlobal("fetch", mockFetch({ movimentos: [mov({ propriedadeId: 7, status: "REVERTIDO", estorno: { id: uid(11) } })] }));
      render(<EstoqueContent />);
      // O estorno abre em modal, sem trocar a lista que está sendo lida.
      expect((await screen.findAllByRole("button", { name: "Ver estorno" })).length).toBeGreaterThan(0);
      const historico = screen.getByRole("region", { name: "Histórico de movimentos" });
      await waitFor(() => expect(document.activeElement).toBe(historico));
      expect(scroll).toHaveBeenCalled();
      const chamada = (fetch as unknown as ReturnType<typeof mockFetch>).mock.calls.find(([url]) => String(url).includes("movimentoId="));
      expect(String(chamada?.[0])).toContain("propriedadeId=7");
    } finally {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", descriptor);
      else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });

  it("explica quando o movimento indicado não está disponível", async () => {
    window.history.replaceState({}, "", `/estoque?movimentoId=${uid(10)}`);
    render(<EstoqueContent />);
    expect(await screen.findByText("Movimento não encontrado neste sítio ou indisponível para seu acesso.")).toBeTruthy();
  });
  it("busca saldos já com o centro quando `centroCustoIdInicial` é passado (string)", () => {
    const fetchMock = fetch as unknown as ReturnType<typeof mockFetch>;
    render(<EstoqueContent centroCustoIdInicial={centroId} />);
    const chamada = fetchMock.mock.calls.find(([url]) => /\/estoque\/saldos/.test(String(url)));
    expect(chamada).toBeTruthy();
    expect(String(chamada![0])).toContain(`centroCustoId=${centroId}`);
    // exatamente 1 chamada a saldos — sem uma busca sem filtro antes.
    expect(fetchMock.mock.calls.filter(([url]) => /\/estoque\/saldos/.test(String(url)))).toHaveLength(1);
  });

  it("busca saldos assim que o filtro é resolvido (mesmo null, sem centro cadastrado)", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof mockFetch>;
    render(<EstoqueContent centroCustoIdInicial={null} avisoFiltro="Centro não cadastrado" />);
    expect(chamouSaldos(fetchMock)).toBe(true);
    expect(await screen.findByText("Centro não cadastrado")).toBeTruthy();
  });

  it("sem centroCustoIdInicial (menu /estoque direto) busca saldos sem filtro uma vez", () => {
    const fetchMock = fetch as unknown as ReturnType<typeof mockFetch>;
    render(<EstoqueContent />);
    const chamadasSaldos = fetchMock.mock.calls.filter(([url]) => /\/estoque\/saldos/.test(String(url)));
    expect(chamadasSaldos).toHaveLength(1);
    expect(String(chamadasSaldos[0][0])).not.toContain("centroCustoId");
  });

  it("não mostra custo vaca/dia nem vacas em lactação (só dados de estoque)", async () => {
    render(<EstoqueContent />);
    await resumoEstoque().findByText("Valor em estoque");
    expect(screen.queryByText(/custo vaca/i)).toBeNull();
    expect(screen.queryByText(/vacas em lacta/i)).toBeNull();
    expect((fetch as unknown as ReturnType<typeof mockFetch>).mock.calls.some(([url]) => /custo-vaca-dia/.test(String(url)))).toBe(false);
  });
});

describe("EstoqueContent — saldos e custo médio", () => {
  it("nome abre a ficha do produto e preserva o atalho da identidade genética", async () => {
    const materialId = uid(8);
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ nome: "Sêmen Zeus", materialGeneticoId: materialId })] }));
    render(<EstoqueContent />);
    const link = (await screen.findAllByRole("link", { name: "Sêmen Zeus" }))[0] as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`/estoque/produtos/${produtoId}`);
    expect(screen.getAllByRole("link", { name: "Identidade genética" })[0].getAttribute("href")).toBe(`/pecuaria/rebanho/cadastros?aba=material-genetico&material=${materialId}`);
  });
  it("mostra custo médio e valor (saldo × médio); sem custo, '—'", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [
      saldo({}),
      saldo({ produtoId: 2, nome: "Sal", categoria: { ...categoria, id: 2, nome: "Mineral" }, saldo: 4, custoMedio: null, valor: 0 }),
    ] }));
    render(<EstoqueContent />);
    const tabela = await screen.findByRole("table", { name: "Saldos de estoque" });
    const racao = within(tabela).getByText("Ração").closest("tr")!;
    const celulas = [...racao.querySelectorAll("td")].map((td) => td.textContent?.replace(/\u00a0/g, " "));
    expect(celulas.join(" ")).toContain("R$ 6,00");
    expect(celulas.join(" ")).toContain("R$ 90,00");
    const sal = within(tabela).getByText("Sal").closest("tr")!;
    expect(sal.querySelector('[data-fin-coluna="valor"]')?.textContent).toBe("—");
    expect(screen.getByRole("columnheader", { name: "Valor" })).toBeTruthy();
  });

  it("card Valor em estoque soma o valor dos saldos listados", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({}), saldo({ produtoId: 2, nome: "Sal", valor: 10.5 })] }));
    render(<EstoqueContent />);
    const card = (await resumoEstoque().findByText("Valor em estoque")).closest<HTMLElement>(".dashboard-indicador")!;
    expect(card.textContent?.replace(/\u00a0/g, " ")).toContain("R$ 100,50");
    expect(within(card).queryByText(/produtos? com movimento/)).toBeNull();
  });

  it("não carrega a antiga consulta geral de lotes dos produtos", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof mockFetch>;
    render(<EstoqueContent />);
    await resumoEstoque().findByText("Valor em estoque");
    expect(screen.queryByRole("heading", { name: "Lotes dos produtos" })).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => /\/pecuaria\/nutricao\/partidas|\/estoque\/produtos.*lotes/.test(String(url)))).toBe(false);
  });

  it("card Valor em estoque ignora valores negativos e avisa (com filtro) os produtos com saldo negativo", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({}), saldo({ produtoId: 2, nome: "Sal", saldo: -3, valor: -20 })] }));
    render(<EstoqueContent />);
    const card = (await resumoEstoque().findByText("Valor em estoque")).closest<HTMLElement>(".dashboard-indicador")!;
    expect(card.textContent?.replace(/\u00a0/g, " ")).toContain("R$ 90,00");
    const tabela = () => within(screen.getByRole("table", { name: "Saldos de estoque" }));
    expect(tabela().getByText("Ração")).toBeTruthy();
    await abrirFiltrosConsulta();
    const aviso = screen.getByRole("checkbox", { name: /Saldo negativo/ });
    fireEvent.click(aviso);
    await aplicarFiltrosConsulta();
    expect(tabela().queryByText("Ração")).toBeNull();
    expect(tabela().getByText("Sal")).toBeTruthy();
  });

  it("Unidade mostra a embalagem de contagem e a equivalência do saldo fica na dica", async () => {
    const frasco = { conteudoEmbalagem: "1", rotuloEmbalagem: "Frasco", embalagem: { conteudo: "1000", unidadeConteudo: "ML", rotulo: "Frasco" } };
    vi.stubGlobal("fetch", mockFetch({ saldos: [
      saldo({ nome: "Ração", conteudoEmbalagem: "25", rotuloEmbalagem: "Saco", embalagem: { conteudo: "25", unidadeConteudo: "KG", rotulo: "Saco" }, saldo: 100 }),
      saldo({ produtoId: 2, nome: "Soro", unidade: "L", saldo: 3.75, ...frasco }),
      saldo({ produtoId: 3, nome: "Soro B", unidade: "L", saldo: 4, ...frasco }),
      saldo({ produtoId: 4, nome: "Ocitocina", unidade: "L", saldo: -1, valor: 0, ...frasco }),
      saldo({ produtoId: 5, nome: "Seringa", unidade: "UN", saldo: 47, conteudoEmbalagem: null, embalagem: null }),
    ] }));
    render(<EstoqueContent />);
    const tabela = within(await screen.findByRole("table", { name: "Saldos de estoque" }));
    await tabela.findByText("Saco de 25 kg");
    expect(tabela.getByLabelText("Saco de 25 kg. Equivalente a 4 sacos de 25 kg")).toBeTruthy();
    expect(tabela.getByLabelText("Frasco de 1 L. Equivalente a 4 frascos de 1 L")).toBeTruthy();
    // Saldo fracionado ou negativo mostra só a embalagem, sem dica; peças ficam na unidade base.
    expect(tabela.getAllByText("Frasco de 1 L")).toHaveLength(3);
    expect(document.querySelectorAll(".estoque-unidade-dica")).toHaveLength(2);
    expect(document.querySelectorAll(".estoque-equivalencia")).toHaveLength(0);
    fireEvent.mouseEnter(tabela.getByLabelText("Saco de 25 kg. Equivalente a 4 sacos de 25 kg"));
    expect(await screen.findByRole("tooltip")).toHaveProperty("textContent", "Equivalente a 4 sacos de 25 kg");
  });

  it("Produtos lista só o que está em estoque; Catálogo lista todos os cadastrados", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [
      saldo({}),
      saldo({ produtoId: 2, nome: "Sal mineral", saldo: 0, valor: 0, temMovimentacao: false }),
      saldo({ produtoId: 3, nome: "Vacina zerada", saldo: 0, valor: 0, abaixoMinimo: true, minimoEstoque: 5 }),
    ] }));
    window.history.replaceState(null, "", "/estoque?aba=produtos");
    render(<EstoqueContent />);
    const tabela = within(await screen.findByRole("table", { name: "Saldos de estoque" }));
    expect(screen.getByRole("tab", { name: /Produtos \(2\)/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Catálogo \(3\)/ })).toBeTruthy();
    expect(tabela.queryByText("Sal mineral")).toBeNull();
    expect(tabela.getByText("Vacina zerada")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Catálogo/ }), { button: 0 });
    await waitFor(() => expect(window.location.search).toContain("aba=catalogo"));
    expect(await screen.findByRole("region", { name: "Catálogo da fazenda" })).toBeTruthy();
    expect(screen.getByText("Sal mineral")).toBeTruthy();
  });

  it("mantém os cartões de resumo na aba Reposição", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    window.history.replaceState(null, "", "/estoque?aba=reposicao");
    render(<EstoqueContent />);
    expect(await resumoEstoque().findByText("Produtos em estoque")).toBeTruthy();
  });

  it("sem saldo negativo não mostra o aviso", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    render(<EstoqueContent />);
    await resumoEstoque().findByText("Valor em estoque");
    expect(screen.queryByText(/saldo negativo/)).toBeNull();
  });

  it("reúne valor e produtos com saldo positivo e mostra entradas sem colapso", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({}), saldo({ produtoId: 2, nome: "Sal", saldo: 0, valor: 0 })] }));
    render(<EstoqueContent />);
    const card = (await resumoEstoque().findByText("Produtos em estoque")).closest<HTMLElement>(".dashboard-indicador")!;
    expect(card.textContent).toBe("Produtos em estoque1de 2 produtos cadastrados");
    expect(within(card).queryByText(/^de \d+ produtos? com movimento/)).toBeNull();
    expect(resumoEstoque().getByText("Valor em estoque")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Últimas entradas" })).toBeNull();
    mostrarMovimentos();
    expect(screen.getByText("Últimas entradas").closest("details")).toBeNull();
    expect(screen.queryByText("Itens abaixo do mínimo")).toBeNull();
    expect(screen.queryByText("Produtos sem custo apurado")).toBeNull();
  });

  it("a tabela de saldos não tem botões de editar nem de ajustar na linha", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    sessao(["financeiro"], ["lancar"]);
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    expect(screen.queryByRole("button", { name: /^Editar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Ajustar quantidade de/ })).toBeNull();
  });

  it("produto abaixo do mínimo mostra aviso textual junto à quantidade", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ minimoEstoque: 50, abaixoMinimo: true })] }));
    render(<EstoqueContent />);
    const tabela = within(await screen.findByRole("table", { name: "Saldos de estoque" }));
    const icone = tabela.getByRole("button", { name: /Detalhes do saldo/ });
    expect(tabela.queryByText(/Abaixo do mínimo/)).toBeNull();
    fireEvent.click(icone);
    expect(await screen.findByText("Abaixo do mínimo · Mínimo 50 kg")).toBeTruthy();
  });

  it("cada movimento distingue direção e origem", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})], movimentos: [mov({ id: 1, tipo: "SAIDA", origem: "APLICACAO" })] }));
    render(<EstoqueContent />);
    mostrarMovimentos();
    const tabela = within(await screen.findByRole("table", { name: "Histórico de movimentos" }));
    expect(tabela.getByText("Aplicação agrícola")).toBeTruthy();
    expect(tabela.getByText("Saída")).toBeTruthy();
  });

  it("botão Só abaixo do mínimo filtra a lista ao clicar", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ minimoEstoque: 50, abaixoMinimo: true }), saldo({ produtoId: 2, nome: "Sal" })] }));
    render(<EstoqueContent />);
    const tabela = await screen.findByRole("table", { name: "Saldos de estoque" });
    expect(within(tabela).getByText("Sal")).toBeTruthy();
    await abrirFiltrosConsulta();
    fireEvent.click(screen.getByRole("checkbox", { name: /Só abaixo do mínimo/ }));
    await aplicarFiltrosConsulta();
    expect(within(screen.getByRole("table", { name: "Saldos de estoque" })).queryByText("Sal")).toBeNull();
    expect(within(screen.getByRole("table", { name: "Saldos de estoque" })).getByText("Ração")).toBeTruthy();
  });

  it("Últimas entradas: os 6 produtos com entrada mais recente (compra/inventário/bonificação/produção), sem estornos", async () => {
    const saldos = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => saldo({ produtoId: uid(i), nome: `Produto ${i}` }));
    const entradas = [
      mov({ id: uid(20), produtoId: uid(1), produto: "Produto 1", data: "2026-09-20", operacaoId: uid(90), operacaoNumero: 90, reversaoDeId: uid(5), origem: "AJUSTE_INVENTARIO" }), // estorno: ignora
      mov({ id: uid(19), produtoId: uid(2), produto: "Produto 2", data: "2026-09-19", operacaoId: uid(80), operacaoNumero: 80 }),
      mov({ id: uid(18), produtoId: uid(2), produto: "Produto 2", data: "2026-09-18", operacaoId: uid(70), operacaoNumero: 70 }), // produto repetido: ignora
      mov({ id: uid(17), produtoId: uid(3), produto: "Produto 3", data: "2026-09-17", origem: "INVENTARIO_INICIAL", operacaoId: uid(60), operacaoNumero: 60, quantidade: 5 }),
      mov({ id: uid(16), produtoId: uid(1), produto: "Produto 1", data: "2026-09-16", origem: "BONIFICACAO", operacaoId: uid(50), operacaoNumero: 50 }),
      mov({ id: uid(15), produtoId: uid(4), produto: "Produto 4", data: "2026-09-15", operacaoId: uid(40), operacaoNumero: 40 }),
      mov({ id: uid(14), produtoId: uid(5), produto: "Produto 5", data: "2026-09-14", operacaoId: uid(30), operacaoNumero: 30 }),
      mov({ id: uid(13), produtoId: uid(6), produto: "Produto 6", data: "2026-09-13", operacaoId: uid(20), operacaoNumero: 20 }),
      mov({ id: uid(12), produtoId: uid(7), produto: "Produto 7", data: "2026-09-12", operacaoId: uid(10), operacaoNumero: 10 }), // 7º: fora
    ];
    vi.stubGlobal("fetch", mockFetch({ saldos, entradas }));
    render(<EstoqueContent />);
    mostrarMovimentos();
    const card = (await screen.findByText("Últimas entradas")).closest("section")!;
    expect(within(card).getByRole("heading", { name: "Últimas entradas" })).toBeTruthy();
    await waitFor(() => expect(within(card).getAllByRole("link")).toHaveLength(6));
    const links = within(card).getAllByRole("link") as HTMLAnchorElement[];
    expect(links.map((a) => a.textContent)).toEqual(["Produto 2", "Produto 3", "Produto 1", "Produto 4", "Produto 5", "Produto 6"]);
    expect(links[0].getAttribute("href")).toBe(`/financeiro/operacoes/${uid(80)}`);
    expect(within(card).getByText(/17\/09\/2026 · 5 kg/)).toBeTruthy();
  });

  it("não mostra a contagem 'N de M produtos' acima da tabela, mesmo com filtro", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ minimoEstoque: 50, abaixoMinimo: true }), saldo({ produtoId: 2, nome: "Sal" })] }));
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    await abrirFiltrosConsulta();
    fireEvent.click(screen.getByRole("checkbox", { name: /Só abaixo do mínimo/ }));
    await aplicarFiltrosConsulta();
    expect(screen.queryByText(/^\d+ de \d+ produtos?\.$/)).toBeNull();
  });

  it("o botão do filtro 'Só abaixo do mínimo' leva o mesmo ícone da linha", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ minimoEstoque: 50, abaixoMinimo: true })] }));
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    await abrirFiltrosConsulta();
    const botao = screen.getByRole("checkbox", { name: /Só abaixo do mínimo/ }).closest("label")!;
    expect(botao.querySelector('[data-testid="icone-abaixo-minimo"]')).not.toBeNull();
  });

  it("saldos são paginados de 15 em 15", async () => {
    const saldos = Array.from({ length: 16 }, (_, i) => saldo({ produtoId: i + 1, nome: `Produto ${String(i + 1).padStart(2, "0")}` }));
    vi.stubGlobal("fetch", mockFetch({ saldos }));
    render(<EstoqueContent />);
    const tabela = () => within(screen.getByRole("table", { name: "Saldos de estoque" }));
    await screen.findByRole("table", { name: "Saldos de estoque" });
    expect(tabela().getByText("Produto 15")).toBeTruthy();
    expect(tabela().queryByText("Produto 16")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Paginação de saldos" });
    expect(within(nav).getByText("1–15 de 16 produtos")).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Próxima" }));
    expect(tabela().getByText("Produto 16")).toBeTruthy();
    expect(tabela().queryByText("Produto 01")).toBeNull();
  });
});

describe("EstoqueContent — histórico de movimentos", () => {
  const urlsMovimentos = (f: ReturnType<typeof mockFetch>) => f.mock.calls.map(([u]) => String(u)).filter((u) => /\/estoque\/movimentos\?/.test(u) && !u.includes("tipo=ENTRADA"));

  it("separa produtos de movimentações sem repetir cabeçalhos", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})], movimentos: [mov({})] }));
    render(<EstoqueContent />);
    expect(await screen.findByRole("table", { name: "Saldos de estoque" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Histórico de movimentos" })).toBeNull();
    mostrarMovimentos();
    expect(await screen.findByRole("table", { name: "Histórico de movimentos" })).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Saldos de estoque" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Saldos de estoque" })).toBeNull();
  });

  it("não consulta o histórico em reposição nem durante conferência iniciada a partir do histórico", async () => {
    sessao(["financeiro"], ["lancar"], true);
    const consulta = mockFetch({ saldos: [saldo({})] });
    vi.stubGlobal("fetch", consulta);
    window.history.replaceState({}, "", "/estoque?aba=reposicao");
    render(<EstoqueContent />);
    await screen.findByRole("tab", { name: "Reposição" });
    act(() => {
      window.history.replaceState({}, "", "/estoque?aba=movimentacoes&conferir=1");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await screen.findByRole("button", { name: "Voltar ao Estoque" });
    expect(consulta.mock.calls.filter(([url]) => url.includes("/estoque/movimentos"))).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao Estoque" }));
    await screen.findByText("Nenhuma entrada registrada ainda.");
    expect(consulta.mock.calls.filter(([url]) => url.includes("/estoque/movimentos"))).toHaveLength(2);
  });

  it("trata a falha de últimas entradas sem indicar estoque vazio e tenta novamente só essa consulta", async () => {
    const consulta = mockFetch({ saldos: [saldo({})], entradas: [mov({})] });
    let falhar = true;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (falhar && url.includes("/estoque/movimentos?tipo=ENTRADA")) {
        falhar = false;
        return Promise.reject(new Error("Sem conexão"));
      }
      return consulta(url, init);
    });
    render(<EstoqueContent />);
    mostrarMovimentos();
    const card = within(await screen.findByRole("region", { name: "Últimas entradas" }));
    await card.findByText(/Não foi possível consultar as últimas entradas/);
    expect(card.queryByText("Nenhuma entrada registrada ainda.")).toBeNull();
    fireEvent.click(card.getByRole("button", { name: "Tentar novamente" }));
    await card.findByText("Ração");
    expect(urlsMovimentos(consulta)).toHaveLength(1);
  });

  it("pede ao servidor 15 por página e envia busca, origem e centro de custo", async () => {
    const f = mockFetch({ saldos: [saldo({})], movimentos: [mov({})] });
    vi.stubGlobal("fetch", f);
    render(<EstoqueContent />);
    mostrarMovimentos();
    await screen.findByRole("table", { name: "Histórico de movimentos" });
    expect(urlsMovimentos(f).at(-1)).toContain("porPagina=15");
    expect(urlsMovimentos(f).at(-1)).toContain("pagina=1");

    fireEvent.change(screen.getByLabelText("Buscar movimento"), { target: { value: "OP-0011" } });
    await waitFor(() => expect(urlsMovimentos(f).at(-1)).toContain("q=OP-0011"));
    await selecionarFiltro("Filtrar por origem", "Compra");
    await waitFor(() => expect(urlsMovimentos(f).at(-1)).toContain("origem=COMPRA"));
    await selecionarFiltro("Filtrar histórico por centro de custo", "Sem centro");
    await waitFor(() => expect(urlsMovimentos(f).at(-1)).toContain(`centroCustoId=${SEM_VINCULO}`));
  });

  it("com filtro e nenhum resultado, avisa que nada bate", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})], movimentos: [] }));
    render(<EstoqueContent />);
    mostrarMovimentos();
    await screen.findByText("Nenhum movimento registrado ainda.");
    await selecionarFiltro("Filtrar por origem", "Compra");
    expect(await screen.findByText("Nenhum movimento bate com os filtros.")).toBeTruthy();
  });
});

describe("EstoqueContent — histórico ligado à origem", () => {
  const opId = uid(42);
  const opNumero = 42;
  const movimentos = [
    mov({ id: uid(1), origem: "COMPRA", operacaoId: opId, operacaoNumero: opNumero, fornecedor: "Cooperativa" }),
    mov({ id: uid(4), tipo: "SAIDA", origem: "SANIDADE", vinculo: { tipo: "APLICACAO_SANITARIA", id: uid(5), animalId: uid(6) } }),
  ];
  const abrir = async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})], movimentos }));
    render(<EstoqueContent />);
    mostrarMovimentos();
    return within(await screen.findByRole("table", { name: "Histórico de movimentos" }));
  };

  it("linha com operação renderiza link para o detalhe da operação", async () => {
    const tabela = await abrir();
    const link = tabela.getByRole("link", { name: "OP-0042" }) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`/financeiro/operacoes/${opId}`);
    expect(tabela.getByText(/Cooperativa/)).toBeTruthy();
  });

  it("clicar no link navega sem recarregar (pushState + popstate)", async () => {
    const tabela = await abrir();
    const pop = vi.fn();
    window.addEventListener("popstate", pop);
    fireEvent.click(tabela.getByRole("link", { name: "OP-0042" }));
    expect(window.location.pathname).toBe(`/financeiro/operacoes/${opId}`);
    expect(pop).toHaveBeenCalled();
    window.removeEventListener("popstate", pop);
  });

  it("saídas automáticas levam à aplicação sanitária quando o usuário tem a área", async () => {
    const tabela = await abrir();
    expect(tabela.getByRole("link", { name: "Aplicação sanitária" }).getAttribute("href")).toContain("/pecuaria/rebanho/sanidade?");
  });

  it("sem a área de destino mostra texto puro com o motivo no title (operação sem financeiro)", async () => {
    sessao(["pecuaria"]);
    const tabela = await abrir();
    expect(tabela.queryByRole("link", { name: "OP-0042" })).toBeNull();
    expect(tabela.getByText("OP-0042").getAttribute("title")).toBe("Sem acesso a esta área");
    // pecuária tem acesso à aplicação sanitária
    expect(tabela.getByRole("link", { name: "Aplicação sanitária" })).toBeTruthy();
  });

  it("movimento estornado/estorno é sinalizado", async () => {
    const opId2 = uid(1);
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})], movimentos: [mov({ id: uid(11), status: "REVERTIDO", operacaoId: opId2, operacaoNumero: 1 }), mov({ id: uid(12), tipo: "SAIDA", reversaoDeId: uid(11), operacaoId: opId2, operacaoNumero: 1 })] }));
    render(<EstoqueContent />);
    mostrarMovimentos();
    const tabela = within(await screen.findByRole("table", { name: "Histórico de movimentos" }));
    expect(tabela.getByText("Estornado")).toBeTruthy();
    expect(tabela.getByText("Estorno")).toBeTruthy();
  });
});

describe("motivosForaDoDisponivel", () => {
  it("troca o físico pelo motivo do que não está disponível", () => {
    const base = saldo({ unidade: "ML", saldo: 20, saldoDisponivel: 0 }) as unknown as SaldoDTO;
    expect(motivosForaDoDisponivel({ ...base, saldoVencido: 20 })).toEqual(["20 mL vencidos"]);
    expect(motivosForaDoDisponivel({ ...base, saldoVencido: 5, saldoValidadeDesconhecida: 15 })).toEqual(["5 mL vencidos", "15 mL sem validade"]);
    expect(motivosForaDoDisponivel({ ...base, rastrearPartidas: true })).toEqual(["20 mL sem lote"]);
    expect(motivosForaDoDisponivel({ ...base, saldoDisponivel: 20 })).toEqual([]);
  });
});

describe("EstoqueContent — atalho Ajustar quantidade", () => {
  it("botão do cabeçalho abre o formulário de ajuste no próprio Estoque e guarda a volta", async () => {
    window.history.replaceState(null, "", "/estoque?busca=vacina");
    render(<EstoqueContent />);
    fireEvent.pointerDown(await screen.findByRole("button", { name: "Movimentar estoque" }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole("menuitem", { name: "Conferir estoque" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Ajustar quantidade" }));
    const params = new URLSearchParams(window.location.search);
    expect(window.location.pathname).toBe("/estoque");
    expect(params.get("ajustar")).toBe("1");
    expect(params.get("produto")).toBeNull();
    expect(params.get("returnTo")).toBe("/estoque?busca=vacina");
  });

  it("no celular abre a ficha pelo item sem repetir o menu de ações da tabela", async () => {
    vi.stubGlobal("innerWidth", 360);
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    window.history.replaceState(null, "", "/estoque");
    render(<EstoqueContent />);
    expect(screen.getByRole("status", { name: "Carregando resumo do estoque" })).toBeTruthy();
    const lista = within(await screen.findByRole("list", { name: "Saldos de estoque" }));
    expect(screen.queryByRole("status", { name: "Carregando resumo do estoque" })).toBeNull();
    expect(lista.queryByRole("button", { name: /^Ações de / })).toBeNull();
    expect(lista.getByText("15 kg")).toBeTruthy();
    expect(lista.queryByText(/Sem centro|Custo médio|Unidade|Categoria|R\$/)).toBeNull();
    fireEvent.click(lista.getByText("Alimentação"));
    expect(window.location.pathname).toBe(`/estoque/produtos/${produtoId}`);
  });

  it("diferencia apresentações no celular e mantém o aviso separado do saldo disponível", async () => {
    vi.stubGlobal("innerWidth", 320);
    vi.stubGlobal("fetch", mockFetch({ saldos: [
      saldo({ apresentacao: "Saco de 10 kg", saldoDisponivel: 12, saldoVencido: 3, minimoEstoque: 20, abaixoMinimo: true }),
      saldo({ produtoId: uid(2), apresentacao: "Saco de 25 kg" }),
    ] }));
    render(<EstoqueContent />);
    const lista = within(await screen.findByRole("list", { name: "Saldos de estoque" }));
    expect(lista.getByText("Saco de 10 kg")).toBeTruthy();
    expect(lista.getByText("Saco de 25 kg")).toBeTruthy();
    expect(lista.getByText("12 kg")).toBeTruthy();
    expect(lista.getByRole("button", { name: "Detalhes do saldo de Ração" })).toBeTruthy();
    expect(lista.queryByText("Alimentação")).toBeNull();
  });

  it("menu da linha oferece Ajustar quantidade e abre o ajuste do produto no Estoque", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    window.history.replaceState(null, "", "/estoque");
    render(<EstoqueContent />);
    const tabela = await screen.findByRole("table", { name: "Saldos de estoque" });
    fireEvent.pointerDown(within(tabela).getAllByRole("button", { name: /^Ações de / })[0], { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ajustar quantidade" }));
    const params = new URLSearchParams(window.location.search);
    expect(window.location.pathname).toBe("/estoque");
    expect(params.get("ajustar")).toBe("1");
    expect(params.get("produto")).toBe(produtoId);
  });

  it("some para quem não tem a área financeiro", async () => {
    sessao(["pecuaria"]);
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    expect(screen.queryByRole("button", { name: "Movimentar estoque" })).toBeNull();
  });

  it("some para quem tem a área financeiro mas não a permissão lancar", async () => {
    sessao(["financeiro"]);
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    expect(screen.queryByRole("button", { name: "Movimentar estoque" })).toBeNull();
  });

  it("aparece com a área financeiro + lancar, e para o dono", async () => {
    sessao(["financeiro"], ["lancar"]);
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({})] }));
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    expect(screen.getAllByRole("button", { name: "Movimentar estoque" }).length).toBeGreaterThan(0);
    cleanup();
    sessao([], [], true);
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    expect(screen.getAllByRole("button", { name: "Movimentar estoque" }).length).toBeGreaterThan(0);
  });
});

it("atalho de reposição seleciona Produtos e preserva os filtros ao alternar abas", async () => {
  vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ minimoEstoque: 50, abaixoMinimo: true }), saldo({ produtoId: uid(2), nome: "Sal" })] }));
  render(<EstoqueContent />);
  await screen.findByRole("table", { name: "Saldos de estoque" });
  mostrarMovimentos();
  expect(new URLSearchParams(window.location.search).get("aba")).toBe("movimentacoes");
  fireEvent.click(screen.getByRole("button", { name: "Ver abaixo do mínimo" }));
  expect(screen.getByRole("tab", { name: /^Produtos/ }).getAttribute("aria-selected")).toBe("true");
  const tabela = within(screen.getByRole("table", { name: "Saldos de estoque" }));
  expect(tabela.getByText("Ração")).toBeTruthy();
  expect(tabela.queryByText("Sal")).toBeNull();
  fireEvent.change(screen.getByLabelText("Buscar produto"), { target: { value: "Ração" } });
  mostrarMovimentos();
  fireEvent.mouseDown(screen.getByRole("tab", { name: /^Produtos/ }));
  expect((screen.getByLabelText("Buscar produto") as HTMLInputElement).value).toBe("Ração");
  expect(within(screen.getByRole("table", { name: "Saldos de estoque" })).queryByText("Sal")).toBeNull();
});

it("não apresenta valor desconhecido como zero e acompanha a aba no histórico", async () => {
  vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ custoMedio: null, valor: null })] }));
  render(<EstoqueContent />);
  expect(await resumoEstoque().findByText("Indisponível")).toBeTruthy();
  expect(resumoEstoque().queryByText(/R\$.*0,00/)).toBeNull();
  mostrarMovimentos();
  window.history.replaceState(null, "", "/estoque?aba=produtos");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByRole("tab", { name: /^Produtos/ }).getAttribute("aria-selected")).toBe("true");
});

it("cadastros sem saldo não transformam valor desconhecido em um total parcial de zero", async () => {
  vi.stubGlobal("fetch", mockFetch({ saldos: [
    saldo({ valor: null, custoMedio: null }),
    saldo({ produtoId: uid(2), nome: "Sal", saldo: 0, custoMedio: null, valor: 0, temMovimentacao: false }),
  ] }));
  render(<EstoqueContent />);
  await screen.findByRole("table", { name: "Saldos de estoque" });
  expect(resumoEstoque().getByText("Indisponível")).toBeTruthy();
  expect(resumoEstoque().getByText("1 sem valor disponível")).toBeTruthy();
  expect(resumoEstoque().queryByText(/R\$.*0,00/)).toBeNull();
});

it("mantém custo zero documentado entre os valores conhecidos", async () => {
  vi.stubGlobal("fetch", mockFetch({ saldos: [
    saldo({ valor: null, custoMedio: null }),
    saldo({ produtoId: uid(2), nome: "Sal", saldo: 5, custoMedio: 0, valor: 0 }),
  ] }));
  render(<EstoqueContent />);
  expect(await resumoEstoque().findByText("Valor conhecido (parcial)")).toBeTruthy();
  expect(resumoEstoque().getByText(/R\$.*0,00/)).toBeTruthy();
});

it("o detalhe e o total de reposição preservam o mesmo recorte quando a busca oculta o produto", async () => {
  vi.stubGlobal("fetch", mockFetch({ saldos: [
    saldo({ minimoEstoque: 50, abaixoMinimo: true }),
    saldo({ produtoId: uid(2), nome: "Sal" }),
  ] }));
  render(<EstoqueContent />);
  const tabela = within(await screen.findByRole("table", { name: "Saldos de estoque" }));
  fireEvent.change(screen.getByLabelText("Buscar produto"), { target: { value: "Sal" } });
  expect(tabela.queryByText("Ração")).toBeNull();
  const abaixo = within(resumoEstoque().getByRole("button", { name: "Ver abaixo do mínimo" }));
  expect(abaixo.getByText("1")).toBeTruthy();
  expect(abaixo.getByText("Ração · faltam 35 kg")).toBeTruthy();
});

it("mostra o custo médio por caixa quando a caixa é a unidade principal", async () => {
  vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({
    nome: "Luvas", unidade: "UN", saldo: 300, custoMedio: 0.5, valor: 150, controlePorCaixa: true,
    unidadePrincipal: "EMBALAGEM", fatorCaixa: "100", rotuloEmbalagem: "Caixa", temMovimentacao: true,
  })] }));
  render(<EstoqueContent />);
  const linha = (await screen.findByText("Luvas")).closest("tr")!;
  expect(within(linha).getByText("R$ 50,00/caixa")).toBeTruthy();
  expect(within(linha).queryByText(/\/un$/)).toBeNull();
});

it('aplica filtro de princípio ativo antes de paginar saldos e conserva parâmetros ao mudar de aba', async () => {
  const principioId = uid(400);
  window.history.replaceState({}, '', `/estoque?aba=produtos&principioAtivoId=${principioId}&origem=teste`);
  const respostaBase = mockFetch({ saldos: [saldo({}), saldo({ produtoId: uid(2), nome: 'Outro produto' })] });
  const buscar = vi.fn((url: string, init?: RequestInit) => url.includes('/estoque/produtos?')
    ? Promise.resolve({ ok: true, json: async () => [{ id: produtoId }] } as Response)
    : url.includes('/estoque/principios-ativos?')
      ? Promise.resolve({ ok: true, json: async () => ({ itens: [{ id: principioId, codigoOrigem: '1', nome: 'Ingrediente', ativo: true }], total: 1, pagina: 1, porPagina: 10 }) } as Response)
      : respostaBase(url, init));
  vi.stubGlobal('fetch', buscar);
  render(<EstoqueContent />);
  await waitFor(() => expect(buscar.mock.calls.some(([url]) => url.includes(`principioAtivoId=${principioId}`))).toBe(true));
  await waitFor(() => expect(screen.queryByText('Outro produto')).toBeNull());
  expect(await screen.findAllByText('Ração')).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Movimentações' }));
  expect(new URLSearchParams(window.location.search).get('principioAtivoId')).toBe(principioId);
  expect(new URLSearchParams(window.location.search).get('origem')).toBe('teste');
});

it.each(['financeiro', 'pecuaria'])('consulta de %s conserva produtos e movimentações sem oferecer cadastro editável', async area => {
  sessao([area]);
  vi.stubGlobal('fetch', mockFetch({ saldos: [saldo({})] }));
  render(<EstoqueContent />);
  expect(await screen.findByRole('table', { name: 'Saldos de estoque' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: /^Produtos/ })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Movimentações' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cadastrar produto' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Movimentar estoque' })).toBeNull();
});
it.each(['financeiro', 'pecuaria'])('usuário de %s com lancar recebe cadastro de produto', async area => {
  sessao([area], ['lancar']);
  render(<EstoqueContent />);
  expect(screen.getByRole('button', { name: 'Cadastrar produto' })).toBeTruthy();
});

describe("EstoqueContent — falhas na abertura", () => {
  function interromper(caminho: string, dados: Dados) {
    const consulta = mockFetch(dados);
    let falha = true;
    const api = vi.fn((url: string, init?: RequestInit) => falha && url === caminho
      ? Promise.resolve(new Response("Internal Server Error", { status: 500 }))
      : consulta(url, init));
    vi.stubGlobal("fetch", api);
    return () => {
      falha = false;
      api.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
      expect(api.mock.calls.map(([url]) => url)).toEqual([caminho]);
    };
  }

  it.each([1366, 390])("distingue erro de saldo de estoque zerado e permite recarregar em %i px", async largura => {
    vi.stubGlobal("innerWidth", largura);
    const recuperar = interromper("/api/estoque/saldos", { saldos: [] });
    render(<EstoqueContent />);
    await screen.findByText(/Não foi possível consultar os saldos/);
    expect(resumoEstoque().getAllByText("Indisponível")).toHaveLength(3);
    expect(resumoEstoque().queryByText(/0|Nenhum produto no limite/)).toBeNull();
    recuperar();
    await screen.findByText("Nenhum produto cadastrado.");
    expect(resumoEstoque().queryByText("Indisponível")).toBeNull();
    expect(resumoEstoque().getByText(/R\$.*0,00/)).toBeTruthy();
  });

  it("não usa os avisos nem as contagens do último saldo após falha na revalidação", async () => {
    vi.stubGlobal("fetch", mockFetch({ saldos: [saldo({ nome: "Sal mineral", minimoEstoque: 20, abaixoMinimo: true })] }));
    const primeira = render(<EstoqueContent />);
    await screen.findByRole("button", { name: "Ver abaixo do mínimo" });
    primeira.unmount();
    const recuperar = interromper("/api/estoque/saldos", { saldos: [saldo({})] });
    render(<EstoqueContent />);
    await screen.findByText(/Não foi possível consultar os saldos/);
    expect(resumoEstoque().queryByText(/Sal mineral/)).toBeNull();
    expect(resumoEstoque().queryByRole("button")).toBeNull();
    expect(screen.getByRole("tab", { name: "Produtos" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Catálogo" })).toBeTruthy();
    recuperar();
    expect(screen.queryByText(/Sal mineral/)).toBeNull();
    await screen.findByText("Ração");
  });

  it.each([
    ["/api/propriedades?incluirInativos=true", /carregar os sítios/i],
    ["/api/estoque/configuracao", /modo de estoque/i],
  ] as const)("explica a falta de transferência e recupera apenas %s", async (caminho, mensagem) => {
    sessao(["financeiro"], ["lancar"]);
    const recuperar = interromper(caminho, { saldos: [saldo({})], propriedades: [
      { id: 1, nome: "Sede", ativo: true }, { id: 2, nome: "Serra", ativo: true },
    ] });
    render(<EstoqueContent />);
    await screen.findByText("Ração");
    expect((await screen.findByRole("alert")).textContent).toMatch(mensagem);
    const abrir = () => fireEvent.pointerDown(screen.getByRole("button", { name: "Movimentar estoque" }), { button: 0, ctrlKey: false });
    abrir();
    await screen.findByRole("menuitem", { name: "Ajustar quantidade" });
    expect(screen.queryByRole("menuitem", { name: "Transferir estoque" })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    recuperar();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    abrir();
    expect(await screen.findByRole("menuitem", { name: "Transferir estoque" })).toBeTruthy();
  });

  it("espera a confirmação do modo mesmo ao reabrir com a configuração em cache", async () => {
    sessao(["financeiro"], ["lancar"]);
    const dados = mockFetch({ saldos: [saldo({})] });
    vi.stubGlobal("fetch", dados);
    const abrir = () => fireEvent.pointerDown(screen.getByRole("button", { name: "Movimentar estoque" }), { button: 0, ctrlKey: false });
    const primeira = render(<EstoqueContent />);
    await screen.findByText("Ração");
    abrir();
    expect(await screen.findByRole("menuitem", { name: "Registrar perda" })).toBeTruthy();
    primeira.unmount();

    let resolver!: (r: Response) => void;
    const pendente = new Promise<Response>(resolve => { resolver = resolve; });
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => url === "/api/estoque/configuracao" ? pendente : dados(url, init)));
    render(<EstoqueContent />);
    await screen.findByText("Ração");
    abrir();
    await screen.findByRole("menuitem", { name: "Ajustar quantidade" });
    expect(screen.queryByRole("menuitem", { name: "Registrar perda" })).toBeNull();
    await act(async () => resolver(Response.json({ modo: "POR_SITIO", versao: "2", impedimentos: [] })));
    expect(await screen.findByRole("menuitem", { name: "Registrar perda" })).toBeTruthy();
  });

  it("impede exportar a reposição sem identificar os sítios e recupera a consulta", async () => {
    window.history.replaceState(null, "", "/estoque?aba=reposicao");
    const recuperar = interromper("/api/propriedades?incluirInativos=true", {
      propriedades: [{ id: 1, nome: "Sede", ativo: true }],
      saldos: [saldo({ minimoEstoque: 20, temMovimentacao: true })],
    });
    render(<EstoqueContent />);
    await screen.findByText(/Não foi possível consultar a reposição/);
    const pdf = screen.getByRole("button", { name: "Baixar PDF" }) as HTMLButtonElement;
    expect(pdf.disabled).toBe(true);
    recuperar();
    await waitFor(() => expect(pdf.disabled).toBe(false));
    expect(screen.getByText("Sede")).toBeTruthy();
  });

  it("mantém a reposição do estoque único mesmo sem a lista auxiliar de sítios", async () => {
    window.history.replaceState(null, "", "/estoque?aba=reposicao");
    interromper("/api/propriedades?incluirInativos=true", {
      modo: "UNICO", saldos: [saldo({ minimoEstoque: 20, temMovimentacao: true })],
    });
    render(<EstoqueContent />);
    await screen.findByText("Estoque único da fazenda");
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Baixar PDF" }).disabled).toBe(false));
    expect(screen.queryByText(/Não foi possível consultar a reposição/)).toBeNull();
  });

  it.each(["UNICO", "POR_SITIO"])("não aceita contagem consolidada antes de confirmar o modo %s", async modo => {
    sessao(["financeiro"], ["lancar"]);
    const dados = mockFetch({ modo: "UNICO", saldos: [saldo({})] });
    vi.stubGlobal("fetch", dados);
    const primeira = render(<EstoqueContent />);
    await screen.findByText("Ração");
    primeira.unmount();

    let resolver!: (r: Response) => void;
    const pendente = new Promise<Response>(resolve => { resolver = resolve; });
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => url === "/api/estoque/configuracao" ? pendente : dados(url, init)));
    window.history.replaceState(null, "", "/estoque?conferir=1");
    render(<EstoqueContent />);
    await screen.findByLabelText("Buscar produto");
    expect(screen.queryByLabelText("Somar ou retirar de Ração")).toBeNull();
    expect(screen.getByText("Carregando saldos…")).toBeTruthy();

    await act(async () => resolver(Response.json({ modo, versao: "2", impedimentos: [] })));
    if (modo === "UNICO") {
      expect(await screen.findByLabelText("Somar ou retirar de Ração")).toBeTruthy();
    } else {
      expect(await screen.findByText(/Escolha um sítio no topo/)).toBeTruthy();
      expect(screen.queryByLabelText("Somar ou retirar de Ração")).toBeNull();
    }
  });

  it("na conferência, não confunde a consulta indisponível com estoque vazio", async () => {
    sessao(["financeiro"], ["lancar"]);
    setPropriedadeAtiva(1);
    window.history.replaceState(null, "", "/estoque?conferir=1");
    const recuperar = interromper("/api/estoque/saldos", { saldos: [saldo({})] });
    render(<EstoqueContent />);
    await screen.findByRole("alert");
    expect(screen.queryByText("Nenhum produto no estoque deste sítio.")).toBeNull();
    recuperar();
    expect(await screen.findByRole("table", { name: "Produtos para conferir" })).toBeTruthy();
  });
});

describe("transferência entre sítios", () => {
  it.each([false, true])("só abre transferência se há destino ativo e usa os sítios já carregados (destino ativo: %s)", async destinoAtivo => {
    sessao(["financeiro"], ["lancar"]);
    setPropriedadeAtiva(1);
    const consulta = mockFetch({ saldos: [saldo({})], propriedades: [
      { id: 1, nome: "Sede", ativo: true }, { id: 2, nome: "Serra", ativo: destinoAtivo },
    ] });
    vi.stubGlobal("fetch", consulta);
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Saldos de estoque" });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Movimentar estoque" }), { button: 0, ctrlKey: false });
    await screen.findByRole("menuitem", { name: "Ajustar quantidade" });
    if (!destinoAtivo) {
      expect(screen.queryByRole("menuitem", { name: "Transferir estoque" })).toBeNull();
      return;
    }
    const leituras = () => consulta.mock.calls.filter(([url]) => url.startsWith("/api/propriedades")).length;
    const antes = leituras();
    fireEvent.click(screen.getByRole("menuitem", { name: "Transferir estoque" }));
    expect((await screen.findByLabelText("Sítio de origem")).textContent).toContain("Sede");
    fireEvent.click(screen.getByLabelText("Sítio de destino"));
    expect(await screen.findByRole("option", { name: "Serra" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Sede" })).toBeNull();
    expect(leituras()).toBe(antes);
  });
});

describe("EstoqueContent — Estoque único", () => {
  it("mantém ajuste e perda no menu, com transferências antigas no histórico", async () => {
    sessao(["financeiro"], ["lancar"]);
    vi.stubGlobal("fetch", mockFetch({ modo: "UNICO", saldos: [saldo({})], movimentos: [mov({ origem: "TRANSFERENCIA", propriedadeId: 1 })] }));
    window.history.replaceState(null, "", "/estoque?aba=movimentacoes");
    render(<EstoqueContent />);
    await screen.findByRole("table", { name: "Histórico de movimentos" });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Movimentar estoque" }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole("menuitem", { name: "Ajustar quantidade" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Registrar perda" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Transferir estoque" })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(within(await screen.findByRole("table", { name: "Histórico de movimentos" })).getByText(/Transferência/i)).toBeTruthy();
  });

  it("o histórico segue o sítio do topo, sem seletor próprio", async () => {
    setPropriedadeAtiva(2);
    const dados = mockFetch({ modo: "UNICO", saldos: [saldo({})], movimentos: [mov({ propriedadeId: 2 })] });
    const fetchMock = vi.fn((url: string, init?: RequestInit) => url.startsWith("/api/propriedades")
      ? Promise.resolve(Response.json([{ id: 1, nome: "Sítio A" }, { id: 2, nome: "Sítio B" }]))
      : dados(url, init));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/estoque?aba=movimentacoes");
    render(<EstoqueContent />);
    expect(within(await screen.findByRole("table", { name: "Histórico de movimentos" })).getByText("Sítio B")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Filtrar histórico por sítio" })).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => url.includes("/movimentos?") && !url.includes("tipo=ENTRADA") && url.includes("propriedadeId=2"))).toBe(true);
  });
});

it("preserva o sítio de um link exato enquanto o controle de estoque está pendente", async () => {
  setPropriedadeAtiva(1);
  const id = uid(99);
  window.history.replaceState(null, "", `/estoque?movimentoId=${id}&propriedadeId=2`);
  const dados = mockFetch({ movimentos: [mov({ id, propriedadeId: 2 })] });
  let resolverModo!: (resposta: Response) => void;
  const modoPendente = new Promise<Response>(resolve => { resolverModo = resolve; });
  const fetchMock = vi.fn((url: string, init?: RequestInit) => url === "/api/estoque/configuracao" ? modoPendente : dados(url, init));
  vi.stubGlobal("fetch", fetchMock);
  render(<EstoqueContent />);
  expect(new URLSearchParams(window.location.search).get("propriedadeId")).toBe("2");
  expect(fetchMock.mock.calls.some(([url]) => url.includes(`movimentoId=${id}`))).toBe(false);
  await act(async () => resolverModo(Response.json({ modo: "UNICO", versao: "2", impedimentos: [] })));
  await screen.findByRole("table", { name: "Histórico de movimentos" });
  expect(fetchMock.mock.calls.some(([url]) => url.includes(`movimentoId=${id}`) && url.includes("propriedadeId=2"))).toBe(true);
  expect(new URLSearchParams(window.location.search).get("propriedadeId")).toBe("2");
});

describe("EstoqueContent — reposição", () => {
  it("abre a aba por URL, preserva o sítio da linha na ficha e mantém o retorno consolidado", async () => {
    window.history.replaceState(null, "", "/estoque?aba=reposicao&filtro=agora");
    vi.stubGlobal("fetch", mockFetch({
      propriedades: [{ id: 1, nome: "Sede", ativo: true }, { id: 2, nome: "Pasto", ativo: true }],
      saldos: [saldo({
        nome: "Seringas", saldo: 100, unidade: "UN", minimoEstoque: 20, controlePorCaixa: false, temMovimentacao: true,
        porSitioReposicao: [{ propriedadeId: 1, saldo: 0 }, { propriedadeId: 2, saldo: 100 }],
      })],
    }));
    render(<EstoqueContent />);
    expect(screen.getByRole("tab", { name: "Reposição" }).getAttribute("aria-selected")).toBe("true");
    const produto = await screen.findByRole("row", { name: "Seringas · Sede" });
    expect(within(produto).getByText("Sem saldo")).toBeTruthy();
    expect(screen.queryByRole("row", { name: "Seringas · Pasto" })).toBeNull();
    fireEvent.click(produto);
    expect(window.location.pathname).toBe(`/estoque/produtos/${produtoId}`);
    expect(new URLSearchParams(window.location.search).get("sitioProduto")).toBe("1");
    expect(lerOrigemReposicaoEstoque(window.location.search)).toBe("/estoque?aba=reposicao&filtro=agora");
  });

  it("baixa todos os itens do filtro atual, inclusive os que aparecem em outras páginas", async () => {
    window.history.replaceState(null, "", "/estoque?aba=reposicao");
    sessao(["estoque"], ["exportar"]);
    pdf.gerarPdfReposicao.mockReturnValue({ save: pdf.save });
    vi.stubGlobal("fetch", mockFetch({
      modo: "UNICO",
      saldos: [
        saldo({ nome: "Abaixo", saldo: 5, minimoEstoque: 10, temMovimentacao: true }),
        ...Array.from({ length: 17 }, (_, i) => saldo({
          produtoId: uid(20 + i), nome: `Sal mineral ${i + 1}`, saldo: 12, minimoEstoque: 10, avisoReposicao: 15, temMovimentacao: true,
        })),
      ],
    }));
    render(<EstoqueContent />);
    const filtro = await screen.findByRole("radio", { name: /Próximos do mínimo 17/i });
    fireEvent.click(filtro);
    await waitFor(() => expect(window.location.search).toBe("?aba=reposicao&filtro=proximos"));
    const tabela = screen.getByRole("table", { name: "Produtos para reposição" });
    expect(within(tabela).getAllByRole("row")).toHaveLength(16);
    fireEvent.click(screen.getByRole("button", { name: "Baixar PDF" }));
    await waitFor(() => expect(pdf.save).toHaveBeenCalledWith(expect.stringMatching(/^reposicao-estoque-\d{4}-\d{2}-\d{2}\.pdf$/)));
    const [pedido] = pdf.gerarPdfReposicao.mock.calls.at(-1)!;
    expect(pedido).toMatchObject({ escopo: "Estoque único da fazenda", recorte: "Próximos do mínimo" });
    expect(pedido.itens).toHaveLength(17);
    expect(pedido.itens.every((linha: { situacao: string }) => linha.situacao === "proximo")).toBe(true);
  });

  it("mantém a consulta disponível sem permissão de exportação", async () => {
    window.history.replaceState(null, "", "/estoque?aba=reposicao");
    sessao(["pecuaria"]);
    vi.stubGlobal("fetch", mockFetch({ modo: "UNICO", saldos: [saldo({ saldo: 0, temMovimentacao: true })] }));
    render(<EstoqueContent />);
    expect(await screen.findByRole("table", { name: "Produtos para reposição" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Baixar PDF" })).toBeNull();
  });
});

it("abre a consulta de Avisos do estoque somente quando autorizada", async () => {
  window.history.replaceState({}, "", "/estoque");
  const { rerender } = render(<EstoqueContent />);
  expect(screen.queryByRole("tab", { name: "Avisos" })).toBeNull();
  rerender(<EstoqueContent podeVerAvisos />);
  const aba = screen.getByRole("tab", { name: "Avisos" });
  fireEvent.focus(aba);
  expect(window.location.pathname).toBe("/estoque");
  fireEvent.keyDown(aba, { key: "Enter" });
  await waitFor(() => expect(window.location.pathname).toBe("/estoque/avisos"));
});

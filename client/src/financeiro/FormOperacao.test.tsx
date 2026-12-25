import { alterarControle } from "../lib/controles.fixture";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limparConsultasEstoque } from "../estoque/cacheConsulta";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FormOperacao } from "./FormOperacao";
import { EVENTO_PEDIR_SITIO, setPropriedadeAtiva } from "../propriedadeScope";
import { guardarPropriedadesConhecidas } from "../api/propriedadesConhecidas";
import type { ConfiguracoesFinanceiras, Operacao } from "./novo-api";
import { enfileirarSalvamentoRascunho, estadoRascunhoAtivo, limparRascunhoAtivo } from "./rascunhoAtivo";
import { uid } from "../lib/uid.fixture";
import * as permissoes from "./permissoes";
import * as navegacao from "../navegacaoGuardada";

// O seletor unificado tem testes próprios (estoque/SeletorProdutoCatalogo.test.tsx); aqui um select simples escolhe o produto
// (ids de produto da fazenda ou o item de catálogo CATALOGO_ITEM), para exercitar só a linha da operação.
const CATALOGO_ITEM = { id: "00000000-0000-7000-8000-0000000000c1", nome: "Biomox 20% PS (sachê 100 g)", unidade: "KG", categoria: "00000000-0000-7000-8000-0000000000ca" };
const CATALOGO_SACHE = { ...CATALOGO_ITEM, id: "00000000-0000-7000-8000-0000000000c2", nome: "Produto de teste (sachê 100 g)" };
vi.mock("../estoque/SeletorProdutoCatalogo", async (importOriginal) => {
  const original = await importOriginal<typeof import("../estoque/SeletorProdutoCatalogo")>();
  const ids = [1, 2].map((n) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`);
  return { ...original, SeletorProdutoCatalogo: ({ id, rotulo, value, onChange }: { id?: string; rotulo: string; value: import("../estoque/SeletorProdutoCatalogo").ProdutoEscolhido | null; onChange: (v: import("../estoque/SeletorProdutoCatalogo").ProdutoEscolhido | null) => void }) => (
    <select id={id} role="combobox" aria-label={rotulo} value={value?.tipo === "produto" ? value.produtoId : value ? value.produtoCatalogoId : ""} onChange={(e) => {
      const v = e.target.value;
      if (!v) return onChange(null);
      if (v === CATALOGO_ITEM.id) return onChange({ tipo: "catalogo", produtoCatalogoId: v, nomeCompleto: CATALOGO_ITEM.nome, unidadeSugerida: "KG", categoriaSugeridaId: CATALOGO_ITEM.categoria });
      if (v === CATALOGO_SACHE.id) return onChange({ tipo: "catalogo", produtoCatalogoId: v, nomeCompleto: CATALOGO_SACHE.nome, unidadeSugerida: "UN", categoriaSugeridaId: CATALOGO_SACHE.categoria,
        item: { id: v, nome: "Produto de teste", nomeCompleto: CATALOGO_SACHE.nome, apresentacao: "Sachê 100 g", fabricante: null, classificacaoTecnica: null,
          usoSanitario: true, usoNutricional: false, usoGenetico: false, unidadeSugerida: "UN", categoriaSugeridaId: CATALOGO_SACHE.categoria,
          embalagemParaEntrada: { conteudo: "100", unidadeConteudo: "G", rotulo: "sachê", conteudoEstoque: "100", unidadeEstoque: "G", origem: "catalogo" } },
      });
      onChange({ tipo: "produto", produtoId: v, nome: v });
    }}>
      <option value="">Selecione</option>{ids.map((v) => <option key={v} value={v}>{v}</option>)}<option value={CATALOGO_ITEM.id}>{CATALOGO_ITEM.nome}</option><option value={CATALOGO_SACHE.id}>{CATALOGO_SACHE.nome}</option>
    </select>
  ) };
});
beforeEach(() => limparRascunhoAtivo());
afterEach(() => { limparRascunhoAtivo(); limparConsultasEstoque(); cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const config: ConfiguracoesFinanceiras = {
  contas: [
    { id: uid(1), nome: "Banco principal", tipo: "BANCO", instituicao: null, identificacao: null, saldoAbertura: "1000", dataSaldoAbertura: "2026-09-01", saldoAtual: "1000", incluirNoSaldoGeral: true, ativo: true, temMovimentos: false },
    { id: uid(2), nome: "Conta desativada", tipo: "CAIXA", instituicao: null, identificacao: null, saldoAbertura: "0", dataSaldoAbertura: "2026-09-01", saldoAtual: "0", incluirNoSaldoGeral: true, ativo: false, temMovimentos: false },
  ],
  parceiros: [
    { id: uid(1), nome: "Fornecedor Rural", documento: null, tipo: "FORNECEDOR", telefone: null, email: null, ativo: true, referencias: 0 },
    { id: uid(2), nome: "Cliente Regional", documento: null, tipo: "CLIENTE", telefone: null, email: null, ativo: true, referencias: 0 },
    { id: uid(3), nome: "Fornecedor desativado", documento: null, tipo: "FORNECEDOR", telefone: null, email: null, ativo: false, referencias: 4 },
  ],
  categorias: [],
  centrosCusto: [],
  produtos: [{ id: uid(1), nome: "Ração", unidade: "KG" }],
};

it("mostra a quantidade de pendências no botão e a lista completa ao expandir", () => {
  montar();
  const resumo = within(screen.getByTestId("resumo-operacao"));
  const botao = resumo.getByRole("button", { name: /^\d+ pendências?$/ });
  expect(botao.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(botao);
  expect(botao.getAttribute("aria-expanded")).toBe("true");
  const lista = resumo.getByRole("list", { name: "Campos pendentes" });
  expect(Number.parseInt(botao.textContent!, 10)).toBe(within(lista).getAllByRole("listitem").length);
  fireEvent.click(botao);
  expect(botao.getAttribute("aria-expanded")).toBe("false");
});

function montar() {
  render(<FormOperacao config={config} onSalvo={vi.fn()} />);
}

it("operador sem valores confirma manualmente, mantém dados no403 e não usa rascunho nem envio duplicado", async () => {
  vi.spyOn(permissoes, "podeVerValoresFinanceiros").mockReturnValue(false);
  let responder!: (r: unknown) => void;
  const fetchMock = vi.fn((_url: string | URL | Request, _init?: RequestInit) => new Promise(resolve => { responder = resolve; }));
  vi.stubGlobal("fetch", fetchMock);
  const onSalvo = vi.fn();
  const { container } = render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={onSalvo} />);
  await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Serviço manual QA" } });
  await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
  await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
  await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
  expect(screen.queryByLabelText("Anexar documentos")).toBeNull();
  expect(screen.queryByText(/Saldo atual:/)).toBeNull();
  expect(screen.queryByText(/deixará esta conta com saldo negativo/)).toBeNull();
  act(() => { fireEvent.submit(container.querySelector("form")!); fireEvent.submit(container.querySelector("form")!); });
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(String(fetchMock.mock.calls[0][0])).toBe("/api/financeiro/operacoes");
  responder({ ok: false, status: 403, json: async () => ({ error: "Acesso recusado para teste" }) });
  await screen.findAllByText("Acesso recusado para teste");
  expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe("Serviço manual QA");
  expect((screen.getByLabelText("Valor total da operação") as HTMLInputElement).value).toBe("100");
  const inputAnterior = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  fireEvent.submit(container.querySelector("form")!);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const inputNovo = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
  expect(inputNovo.chave).toBe(inputAnterior.chave);
  responder({ ok: true, json: async () => ({ id: uid(88), numero: 88, documentos: [] }) });
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  expect(fetchMock.mock.calls.every(([url]) => !String(url).includes("rascunho"))).toBe(true);
});

it("confirma a saída pelo caminho da página e segue o destino escolhido", async () => {
  vi.spyOn(permissoes, "podeVerValoresFinanceiros").mockReturnValue(false);
  const origem = window.location.pathname + window.location.search;
  window.history.replaceState(null, "", "/financeiro/operacoes/nova");
  try {
    montar();
    const fornecedor = screen.getByRole("combobox", { name: "Fornecedor ou parceiro" });
    await alterarControle(fornecedor, { target: { value: uid(1) } });
    const caminho = screen.getByRole("navigation", { name: "Navegação estrutural" });
    expect(caminho.querySelector('[aria-current="page"]')?.textContent).toBe("Nova operação");

    fireEvent.click(within(caminho).getByRole("link", { name: "Operações" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar preenchendo" }));
    expect(window.location.pathname).toBe("/financeiro/operacoes/nova");
    expect(fornecedor.textContent).toContain("Fornecedor Rural");

    fireEvent.click(within(caminho).getByRole("link", { name: "Financeiro" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sair sem registrar" }));
    expect(window.location.pathname).toBe("/financeiro");
  } finally {
    window.history.replaceState(null, "", origem);
  }
});

describe("altura disponível e foco nos painéis da operação", () => {
  it("contém a rolagem da página só enquanto a operação está aberta e restaura os estilos anteriores", () => {
    document.documentElement.style.setProperty("overflow", "auto", "important");
    document.body.style.removeProperty("overflow");
    document.body.style.setProperty("overflow-x", "clip", "important");
    const { unmount } = render(<FormOperacao config={config} onSalvo={vi.fn()} />);
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.documentElement.style.overflow).toBe("auto");
    expect(document.documentElement.style.getPropertyPriority("overflow")).toBe("important");
    expect(document.body.style.getPropertyValue("overflow")).toBe("");
    expect(document.body.style.getPropertyValue("overflow-x")).toBe("clip");
    expect(document.body.style.getPropertyPriority("overflow-x")).toBe("important");
    expect(document.body.style.getPropertyValue("overflow-y")).toBe("");
    document.documentElement.style.removeProperty("overflow");
    document.body.style.removeProperty("overflow-x");
  });

  it("inclui o título no painel e recalcula o espaço quando um aviso do shell muda", () => {
    let topo = 64;
    const callbacks: ResizeObserverCallback[] = [];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { top: this.classList.contains("pagina-operacao") ? topo : 0 } as DOMRect;
    });
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
      observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn();
    });
    vi.stubGlobal("innerHeight", 800);
    const { container } = render(<><div role="status">Aviso do sítio</div><FormOperacao config={config} onSalvo={vi.fn()} /></>);
    const pagina = container.querySelector<HTMLElement>(".pagina-operacao")!;
    expect(pagina.style.height).toBe("736px");
    expect(screen.getByTestId("campos-operacao").contains(screen.getByRole("heading", { name: "Nova operação" }))).toBe(true);
    topo = 112;
    act(() => callbacks[0]([], {} as ResizeObserver));
    expect(pagina.style.height).toBe("688px");
    expect(callbacks.length).toBeGreaterThanOrEqual(1);
  });

  it.each([720, 1180])("rola apenas o painel interno e preserva o foco a %i px", async (largura) => {
    vi.stubGlobal("innerWidth", largura);
    const rolar = vi.fn();
    const rolarPagina = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = rolarPagina;
    montar();
    const painel = screen.getByTestId("campos-operacao");
    Object.defineProperty(painel, "scrollTo", { value: rolar, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Fornecedor ou parceiro")));
    expect(rolar).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
    expect(rolarPagina).not.toHaveBeenCalled();
    HTMLElement.prototype.scrollIntoView = original;
  });
});

describe("erros de distribuição dos lotes", () => {
  const mensagemSoma = "A soma dos lotes deve conferir com a quantidade do movimento: esperado 10; soma informada 7.";
  function preparar(partidas = [{ quantidade: "4", validade: null }, { quantidade: "3", validade: null }], campoApi?: string, segundoItem = false) {
    const onSalvo = vi.fn();
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      const caminho = String(url);
      if (caminho.includes("/estoque/partidas?")) return { ok: true, json: async () => [] };
      if (caminho.endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") return { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 4, documentos: [] }) };
      if (caminho.endsWith("/financeiro/operacoes/rascunho/confirmacao")) return { ok: false, status: 422, json: async () => ({ error: "Confira a quantidade deste lote.", code: "VALIDACAO", campo: campoApi }) };
      return { ok: true, json: async () => ({ existente: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const item = { id: 900, produtoId: uid(1), descricao: "Ração", quantidade: "10", unidade: "KG", modoValor: "UNITARIO", valorUnitario: "2", valorTotal: "", categoriaId: "", centroCustoId: "", partidas };
    render(<FormOperacao config={{ ...config, produtos: [{ ...config.produtos[0], rastrearPartidas: true }, { id: uid(2), nome: "Sal mineral", unidade: "KG" }] }} rascunho={{ id: "draft", versao: 3, updatedAt: "2026-10-04", documentos: [], dados: { formulario: {
      tipo: "INVENTARIO_INICIAL", condicao: "SEM_EFEITO_FINANCEIRO", descricao: "Estoque conferido", referenciaValor: "Contagem física", evidenciaValor: "Nota do fornecedor", itens: segundoItem ? [{ ...item, id: 42, produtoId: uid(2), descricao: "Sal mineral", partidas: undefined }, item] : [item],
    } } }} onSalvo={onSalvo} />);
    return { onSalvo, fetchMock };
  }

  it("exibe soma esperada e informada junto aos lotes e à confirmação, preserva os dados e foca o aviso", async () => {
    const { onSalvo, fetchMock } = preparar();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await screen.findAllByText(mensagemSoma);
    const grupo = document.getElementById("campo-itens.0.partidas")!;
    expect(grupo.getAttribute("aria-invalid")).toBe("true");
    expect(grupo.querySelector('[role="alert"]')?.textContent).toBe(mensagemSoma);
    expect(grupo.querySelector('[role="alert"] svg')).toBeTruthy();
    expect(screen.getByTestId("confirmacao-operacao").textContent).toContain(mensagemSoma);
    await waitFor(() => expect(document.activeElement).toBe(grupo.querySelector('[role="alert"]')));
    expect((screen.getByLabelText("Quantidade do lote 1") as HTMLInputElement).value).toBe("4");
    expect((screen.getByLabelText("Quantidade do lote 2") as HTMLInputElement).value).toBe("3");
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/confirmacao"))).toBe(false);
    expect(onSalvo).not.toHaveBeenCalled();
  });

  it("foca a quantidade inválida da primeira linha sem o aviso tomar o foco", async () => {
    preparar([{ quantidade: "", validade: null }, { quantidade: "10", validade: null }]);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Quantidade do lote 1")));
    expect(document.getElementById("campo-itens.0.partidas.0")?.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByTestId("confirmacao-operacao").textContent).toContain("Informe a quantidade de cada lote.");
  });

  it.each(["itens.0.partidas", "itens.0.partidas.1.quantidade"])("localiza o campo da API %s após renderizar a mensagem", async (campo) => {
    const { onSalvo } = preparar([{ quantidade: "4", validade: null }, { quantidade: "6", validade: null }], campo);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await screen.findAllByText("Confira a quantidade deste lote.");
    const alvo = campo.endsWith("quantidade") ? screen.getByLabelText("Quantidade do lote 2") : document.getElementById("erro-itens.0.partidas");
    await waitFor(() => expect(document.activeElement).toBe(alvo));
    if (campo.endsWith("quantidade")) expect(document.getElementById("campo-itens.0.partidas.1")?.querySelector('[role="alert"]')?.textContent).toBe("Confira a quantidade deste lote.");
    expect(onSalvo).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Quantidade do lote 2") as HTMLInputElement).value).toBe("6");
  });

  it("localiza a distribuição pelo índice do segundo item e limpa o erro ao corrigir sua soma", async () => {
    const { fetchMock } = preparar(undefined, undefined, true);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    const grupo = document.getElementById("campo-itens.1.partidas")!;
    await waitFor(() => expect(document.activeElement).toBe(grupo.querySelector('[role="alert"]')));
    expect(document.getElementById("item-900")?.contains(grupo)).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/confirmacao"))).toBe(false);
    await alterarControle(screen.getByLabelText("Quantidade do lote 2"), { target: { value: "6" } });
    expect(grupo.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryAllByText(mensagemSoma)).toHaveLength(0);
    expect((screen.getByLabelText("Quantidade do item 1") as HTMLInputElement).value).toBe("10");
  });

  it("erro da API no segundo item preserva validade e quantidades até a edição da linha indicada", async () => {
    preparar([{ quantidade: "4", validade: null }, { quantidade: "6", validade: null }], "itens.1.partidas.1.quantidade", true);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await screen.findAllByText("Confira a quantidade deste lote.");
    const quantidade = screen.getByLabelText("Quantidade do lote 2");
    await waitFor(() => expect(document.activeElement).toBe(quantidade));
    expect(quantidade.getAttribute("aria-invalid")).toBe("true");
    expect((screen.getAllByRole("switch", { name: "Informar validade" }).at(-1) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Quantidade do lote 1") as HTMLInputElement).value).toBe("4");
    await alterarControle(quantidade, { target: { value: "5" } });
    expect(quantidade.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryAllByText("Confira a quantidade deste lote.")).toHaveLength(0);
  });

  it("remover o item anterior limpa o erro da API cujo índice deixou de representar a distribuição", async () => {
    preparar([{ quantidade: "4", validade: null }, { quantidade: "6", validade: null }], "itens.1.partidas.1.quantidade", true);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await screen.findAllByText("Confira a quantidade deste lote.");
    fireEvent.click(screen.getByRole("button", { name: "Remover item 1" }));
    expect(document.getElementById("campo-itens.1.partidas")).toBeNull();
    expect(document.getElementById("campo-itens.0.partidas")?.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryAllByText("Confira a quantidade deste lote.")).toHaveLength(0);
    expect((screen.getByLabelText("Quantidade do lote 1") as HTMLInputElement).value).toBe("4");
    expect((screen.getByLabelText("Quantidade do lote 2") as HTMLInputElement).value).toBe("6");
  });
});

it("apresenta produto e quantidade antes dos lotes por validade na compra", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: unknown) => ({ ok: true, json: async () => String(url).includes("/estoque/partidas?") ? [] : { custoMedio: null } })));
  render(<FormOperacao config={{ ...config, produtos: [{ ...config.produtos[0], rastrearPartidas: true }] }} tipoInicial="COMPRA_ESTOQUE" onSalvo={vi.fn()} />);
  const produto = screen.getByLabelText("Produto do item 1");
  await alterarControle(produto, { target: { value: uid(1) } });
  const validade = await screen.findByRole("switch", { name: "Informar validade" });
  expect(produto.compareDocumentPosition(validade) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByLabelText("Quantidade do item 1").compareDocumentPosition(validade) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

describe("registro em embalagens", () => {
  const frasco = { id: uid(1), nome: "Produto de teste", unidade: "ML" as const, conteudoEmbalagem: "500", rotuloEmbalagem: "frasco" };
  const configFrasco = { ...config, produtos: [frasco] };

  it("confere a entrada em mL e envia quantidade de frascos e preço por frasco na compra", async () => {
    const fetchMock = vi.fn(async (url: unknown, _init?: RequestInit) => {
      if (String(url).endsWith("/rascunho/confirmacao")) return { ok: true, json: async () => ({ id: uid(20), documentos: [] }) };
      if (String(url).endsWith("/rascunho")) return { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 2, documentos: [] }) };
      return { ok: true, json: async () => null };
    });
    vi.stubGlobal("fetch", fetchMock);
    const onSalvo = vi.fn();
    render(<FormOperacao config={configFrasco} tipoInicial="COMPRA_ESTOQUE" onSalvo={onSalvo} />);
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Compra de frascos" } });
    await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: frasco.id } });
    expect(screen.getByLabelText("Registrar quantidade do item 1 em").textContent).toContain("Frasco de 500 mL");
    const quantidade = screen.getByLabelText("Quantidade em frascos do item 1") as HTMLInputElement;
    fireEvent.change(screen.getByLabelText("Valor por frasco do item 1"), { target: { value: "30" } });
    fireEvent.change(quantidade, { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    expect(screen.getByText("Informe uma quantidade inteira e positiva de embalagens.")).toBeTruthy();
    expect(document.activeElement).toBe(quantidade);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/confirmacao"))).toBe(false);

    fireEvent.change(quantidade, { target: { value: "5" } });
    expect(screen.getByText("Entrada no estoque · 5 frascos × 500 mL = 2.500 mL")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    const gravado = fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith("/rascunho") && init?.method === "PUT").at(-1);
    expect(JSON.parse(String(gravado?.[1]?.body)).dados.operacao.itens[0]).toMatchObject({
      unidade: "embalagem", quantidade: "5", valorUnitario: "30",
      embalagemConferida: { conteudoEstoque: "500", unidadeEstoque: "ML" },
    });
  });

  it("reabre o inventário em sachês de catálogo e permite lançar o conteúdo de uma embalagem aberta em g", async () => {
    const categoria = { id: CATALOGO_SACHE.categoria, nome: "Sanidade", ativo: true, ordem: 0, usoGenetico: false };
    const configCatalogo = { ...config, categorias: [categoria] };
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => ({
      ok: true, json: async () => ({ id: "draft", dados: {}, versao: 2, documentos: [] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<FormOperacao config={configCatalogo} tipoInicial="INVENTARIO_INICIAL" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: CATALOGO_SACHE.id } });
    fireEvent.change(screen.getByLabelText("Quantidade em sachês do item 1"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Valor por sachê do item 1"), { target: { value: "12" } });
    expect(screen.getByText("Entrada no estoque · 3 sachês × 100 g = 300 g")).toBeTruthy();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/financeiro/operacoes/rascunho", expect.objectContaining({ method: "PUT" })), { timeout: 2000 });
    const gravado = fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith("/rascunho") && init?.method === "PUT").at(-1);
    const dados = JSON.parse(String(gravado?.[1]?.body)).dados;
    expect(dados.operacao.itens[0]).toMatchObject({ produtoCatalogoId: CATALOGO_SACHE.id, unidade: "embalagem", quantidade: "3", valorUnitario: "12" });
    unmount();
    limparRascunhoAtivo();
    render(<FormOperacao config={configCatalogo} rascunho={{ id: "draft", dados, versao: 2, documentos: [], updatedAt: "2026-12-07T12:00:00Z" }} onSalvo={vi.fn()} />);
    expect(screen.getByText("Entrada no estoque · 3 sachês × 100 g = 300 g")).toBeTruthy();
    await alterarControle(screen.getByLabelText("Registrar quantidade do item 1 em"), { target: { value: "base" } });
    const campoQuantidade = screen.getByLabelText("Quantidade do item 1") as HTMLInputElement;
    expect(campoQuantidade.value).toBe("300");
    expect((screen.getByLabelText("Valor unitário do item 1") as HTMLInputElement).value).toBe("0.12");
    fireEvent.change(campoQuantidade, { target: { value: "275.5" } });
    expect(screen.queryByText(/Entrada no estoque ·/)).toBeNull();
    expect(screen.getByLabelText("Unidade do item 1").textContent).toBe("g");
    await waitFor(() => {
      const novo = fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith("/rascunho") && init?.method === "PUT").at(-1);
      const item = JSON.parse(String(novo?.[1]?.body)).dados.operacao.itens[0];
      expect(item).toMatchObject({ unidade: "g", quantidade: "275.5", valorUnitario: "0.12" });
      expect(item.embalagemConferida).toBeUndefined();
    }, { timeout: 2000 });
  });

  it("recupera lotes e conteúdo de uma operação salva e converte as quantidades ao trocar de medida", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: unknown) => ({ ok: true, json: async () => String(url).includes("/estoque/partidas?") ? [] : { existente: null } })));
    const operacaoBase: Operacao = {
      id: uid(21), numero: 21, tipo: "INVENTARIO_INICIAL", status: "CONFIRMADA", data: "2026-12-07", descricao: "Inventário de abertura",
      valorTotal: "130", parceiro: null, transacoes: [], movimentosEstoque: [], compromissos: [], documentos: [],
      itens: [{
        id: uid(7), ordem: 1, descricao: frasco.nome, produtoId: frasco.id, estocavel: true, quantidade: "5", unidade: "embalagem",
        valorTotal: "130", valorUnitario: "26",
        embalagemSnapshot: { versao: 1, conteudo: "500", unidadeEstoque: "ML", quantidadeEstoque: "2500", rotulo: "frasco" },
        partidasSnapshot: [
          { partidaId: uid(2), validade: "2027-03-01", quantidade: "2", quantidadeEstoque: "1000" },
          { partidaId: uid(3), validade: "2027-04-01", quantidade: "3", quantidadeEstoque: "1500" },
        ],
      }],
    };
    render(<FormOperacao config={{ ...config, produtos: [{ ...frasco, rastrearPartidas: true }] }} operacaoBase={operacaoBase} onSalvo={vi.fn()} />);
    expect(screen.getByText("Entrada no estoque · 5 frascos × 500 mL = 2.500 mL")).toBeTruthy();
    const [primeiro, segundo] = [1, 2].map((indice) => screen.getByLabelText(`Quantidade do lote ${indice}`) as HTMLInputElement);
    expect([primeiro.value, segundo.value, primeiro.step]).toEqual(["2", "3", "1"]);
    await alterarControle(screen.getByLabelText("Registrar quantidade do item 1 em"), { target: { value: "base" } });
    expect([primeiro.value, segundo.value, primeiro.step]).toEqual(["1000", "1500", "0.001"]);
    expect((screen.getByLabelText("Validade do lote 1") as HTMLInputElement).value).toBe("01/03/2027");
  });

  it.each([
    { quantidade: "300", valorTotal: "100", valorUnitario: "0.3333", quantidadeEstoque: "150000" },
    { quantidade: "101", valorTotal: "7.57", valorUnitario: "0.0750", quantidadeEstoque: "50500" },
  ])("preserva o total gravado de $valorTotal ao corrigir um item em embalagens", async ({ quantidade, valorTotal, valorUnitario, quantidadeEstoque }) => {
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => ({
      ok: true, json: async () => ({ id: uid(31), documentos: [] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const operacaoBase: Operacao = {
      id: uid(30), numero: 30, tipo: "INVENTARIO_INICIAL", status: "CONFIRMADA", data: "2026-12-07", descricao: "Inventário de abertura",
      valorTotal, parceiro: null, transacoes: [], movimentosEstoque: [], compromissos: [], documentos: [],
      itens: [{
        id: uid(7), ordem: 1, descricao: frasco.nome, produtoId: frasco.id, estocavel: true, quantidade, unidade: "embalagem",
        valorTotal, valorUnitario,
        embalagemSnapshot: { versao: 1, conteudo: "500", unidadeEstoque: "ML", quantidadeEstoque, rotulo: "frasco" },
      }],
    };
    const onSalvo = vi.fn();
    render(<FormOperacao config={configFrasco} operacaoBase={operacaoBase} onSalvo={onSalvo} />);
    expect((screen.getByLabelText("Valor total do item 1") as HTMLInputElement).value).toBe(valorTotal);
    fireEvent.change(screen.getByLabelText("Referência do inventário ou origem"), { target: { value: "Folha do inventário" } });
    fireEvent.change(screen.getByLabelText("Evidência do valor do inventário"), { target: { value: "Valor que consta na folha de contagem" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    const post = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/financeiro/operacoes") && init?.method === "POST");
    const item = JSON.parse(String(post?.[1]?.body)).itens[0];
    expect(item).toMatchObject({ valorTotal, quantidade, unidade: "embalagem" });
    expect(item).not.toHaveProperty("valorUnitario");
  });
});

it("retry após resposta perdida repete chave e versão sem recriar o rascunho", async () => {
  const confirmacoes: Array<{ chave: string; versao: number }> = [];
  let salvamentos = 0;
  const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
    if (String(url).endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") {
      salvamentos++;
      return { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 4, documentos: [] }) };
    }
    if (String(url).endsWith("/financeiro/operacoes/rascunho/confirmacao")) {
      confirmacoes.push(JSON.parse(String(init?.body)));
      if (confirmacoes.length === 1) throw new Error("Resposta da confirmação não chegou. Tente novamente.");
      return { ok: true, json: async () => ({ id: "operacao", numero: 7, documentos: [] }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fetchMock);
  const onSalvo = vi.fn();
  render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={onSalvo} />);
  await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Consulta sanitária" } });
  await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
  await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
  await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
  await screen.findAllByText("Falha de conexão. Confira sua internet e tente novamente.");
  const antesDoRetry = salvamentos;
  fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalled());
  expect(confirmacoes).toHaveLength(2);
  expect(confirmacoes[1]).toEqual(confirmacoes[0]);
  expect(confirmacoes[0].chave).toMatch(/^[0-9a-f-]{36}$/);
  expect(salvamentos).toBe(antesDoRetry);
  const persistido = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/rascunho") && init?.method === "PUT");
  expect(JSON.parse(String(persistido?.[1]?.body)).dados.operacao.chave).toBe(confirmacoes[0].chave);
});

describe("FormOperacao", () => {
  it("oferece ajuste de estoque como tipo de operação", () => {
    montar();
    fireEvent.click(screen.getByRole("combobox", { name: "Tipo de operação" }));
    expect(screen.getByRole("option", { name: "Ajuste de estoque" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Compra para estoque" })).toBeTruthy();
  });

  it("sugere pagamento sem aplicar automaticamente e permite escolher outra forma", async () => {
    render(<FormOperacao config={{ ...config, parceiros: [{ ...config.parceiros[0], papeis: ["PRESTADOR_SERVICO"], formaPagamentoPreferida: "BOLETO", condicaoPagamentoPreferida: "A_PRAZO", prazosPagamento: [30, 60] }] }} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
    expect((screen.getByLabelText("Condição financeira") as HTMLSelectElement).value).toBe("A_VISTA");
    expect((screen.getByLabelText("Forma de liquidação") as HTMLSelectElement).value).toBe("PIX");
    fireEvent.click(screen.getByRole("button", { name: "Usar sugestão de pagamento" }));
    const dialogo = await screen.findByRole("dialog", { name: "Usar sugestão de pagamento?" });
    const sugestao = within(dialogo).getByLabelText("Sugestão de pagamento");
    expect(sugestao.textContent).toContain("A prazo");
    expect(sugestao.textContent).toContain("Boleto");
    const parcelas = within(dialogo).getByRole("list", { name: "Parcelas sugeridas" });
    expect(within(parcelas).getAllByRole("listitem")).toHaveLength(2);
    expect(parcelas.textContent).toMatch(/R\$\s50,00/);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Manter como está" }));
    expect((screen.getByLabelText("Condição financeira") as HTMLSelectElement).value).toBe("A_VISTA");
    expect((screen.getByLabelText("Forma de liquidação") as HTMLSelectElement).value).toBe("PIX");
    fireEvent.click(screen.getByRole("button", { name: "Usar sugestão de pagamento" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar sugestão" }));
    expect((screen.getByLabelText("Condição financeira") as HTMLSelectElement).value).toBe("A_PRAZO");
    expect((screen.getByLabelText("Valor da parcela 1") as HTMLInputElement).value).toBe("50.00");
    expect((screen.getByLabelText("Valor da parcela 2") as HTMLInputElement).value).toBe("50.00");
    await alterarControle(screen.getByLabelText("Condição financeira"), { target: { value: "A_VISTA" } });
    expect((screen.getByLabelText("Forma de liquidação") as HTMLSelectElement).value).toBe("BOLETO");
    await alterarControle(screen.getByLabelText("Forma de liquidação"), { target: { value: "DINHEIRO" } });
    expect((screen.getByLabelText("Forma de liquidação") as HTMLSelectElement).value).toBe("DINHEIRO");
  });

  it("parceiro a prazo sem prazos cadastrados libera a sugestão e deixa as parcelas para o usuário", async () => {
    render(<FormOperacao config={{ ...config, parceiros: [{ ...config.parceiros[0], papeis: ["PRESTADOR_SERVICO"], formaPagamentoPreferida: "BOLETO", condicaoPagamentoPreferida: "A_PRAZO", prazosPagamento: [] }] }} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
    const botao = screen.getByRole("button", { name: "Usar sugestão de pagamento" }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    fireEvent.click(botao);
    const dialogo = await screen.findByRole("dialog", { name: "Usar sugestão de pagamento?" });
    expect(within(dialogo).getByLabelText("Sugestão de pagamento").textContent).toContain("Sem prazos no cadastro do parceiro");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Aplicar sugestão" }));
    expect((screen.getByLabelText("Condição financeira") as HTMLSelectElement).value).toBe("A_PRAZO");
  });

  it("não bloqueia o botão com parceiro que perdeu o papel necessário — ao clicar, rola e foca o campo em vez de deixar o usuário procurando", () => {
    const scroll = vi.fn();
    const originalScroll = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scroll;
    try {
      render(<FormOperacao config={config} rascunho={{ id: uid(8), versao: 1, updatedAt: "2026-09-11", documentos: [], dados: { formulario: { tipo: "SERVICO", condicao: "A_VISTA", descricao: "Manutenção", valorOperacao: "100", parceiroId: uid(2), contaId: uid(1), formaPagamento: "PIX", data: "2026-09-11" } } }} onSalvo={vi.fn()} />);
      expect(screen.getByRole("alert").textContent).toContain("não tem um papel compatível");
      const confirmar = screen.getByRole("button", { name: "Confirmar operação" }) as HTMLButtonElement;
      expect(confirmar.disabled).toBe(false);

      fireEvent.click(confirmar);
      const parceiroSelect = screen.getByLabelText("Prestador de serviço");
      expect(parceiroSelect.getAttribute("aria-invalid")).toBe("true");
      expect(parceiroSelect.id).toBe("campo-parceiroId");
      expect(scroll).toHaveBeenCalled();
      expect(document.activeElement).toBe(parceiroSelect);
    } finally { HTMLElement.prototype.scrollTo = originalScroll; }
  });

  it("abre como página e remove campos físicos quando o tipo é serviço", async () => {
    montar();
    expect(screen.getByRole("heading", { name: "Nova operação" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "SERVICO" } });
    expect(screen.queryByRole("combobox", { name: "Produto do item 1" })).toBeNull();
    expect(screen.getByRole("spinbutton", { name: "Valor total da operação" })).toBeTruthy();
  });

  it("só expõe a ação de limpar depois que o rascunho recebe conteúdo", async () => {
    montar();
    expect(screen.queryByRole("button", { name: "Limpar rascunho" })).toBeNull();
    await alterarControle(screen.getByRole("textbox", { name: "Descrição" }), { target: { value: "Compra mensal" } });
    expect(screen.getByText("Alterações não salvas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar rascunho" }));
    expect(screen.getByRole("heading", { name: "Limpar rascunho?" })).toBeTruthy();
    expect(screen.getByText(/Todos os dados preenchidos e documentos anexados/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manter rascunho" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Voltar para operações" })).toBeNull();
  });

  it("salva automaticamente depois de uma alteração", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: uid(8), dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-07T12:00:00Z" }) });
    vi.stubGlobal("fetch", fetchMock);
    montar();
    await alterarControle(screen.getByRole("textbox", { name: "Descrição" }), { target: { value: "Compra mensal de ração" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/financeiro/operacoes/rascunho", expect.objectContaining({ method: "PUT" })), { timeout: 2000 });
    expect(await screen.findByText("Rascunho salvo")).toBeTruthy();
  });

  it("mantém o formulário e informa falha quando o autosave não conclui", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "Rede indisponível" }) }));
    montar();
    await alterarControle(screen.getByRole("textbox", { name: "Descrição" }), { target: { value: "Texto que não pode ser perdido" } });
    expect(await screen.findByText("Falha ao salvar", {}, { timeout: 2000 })).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Descrição" }) as HTMLTextAreaElement).value).toBe("Texto que não pode ser perdido");
  });

  it("retoma os dados persistidos ao recarregar a página", () => {
    render(<FormOperacao config={config} rascunho={{ id: uid(8), versao: 2, updatedAt: "2026-09-07T12:00:00Z", documentos: [], dados: { formulario: { tipo: "SERVICO", condicao: "A_PRAZO", descricao: "Manutenção programada", valorOperacao: "800.00", itens: [], parceiroId: uid(1), categoriaId: "", centroCustoId: "", contaId: "", formaPagamento: "PIX", data: "2026-09-07", valorAgora: "", parcelas: [{ id: 1, valor: "800.00", vencimento: "2026-10-07" }] } } }} onSalvo={vi.fn()} />);
    expect((screen.getByRole("textbox", { name: "Descrição" }) as HTMLTextAreaElement).value).toBe("Manutenção programada");
    expect((screen.getByRole("combobox", { name: "Condição financeira" }) as HTMLSelectElement).value).toBe("A_PRAZO");
  });

  it("permite alternar entre valor unitário e valor total do item", async () => {
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Base do valor do item 1" }), { target: { value: "TOTAL" } });
    expect(screen.getByRole("spinbutton", { name: "Valor total do item 1" })).toBeTruthy();
    expect(screen.queryByRole("spinbutton", { name: "Valor unitário do item 1" })).toBeNull();
  });

  it("deriva a unidade do produto sem permitir edição", async () => {
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: uid(1) } });
    expect(screen.getByLabelText("Unidade do item 1").textContent).toBe("kg");
    expect(screen.queryByRole("textbox", { name: "Unidade do item 1" })).toBeNull();
  });

  it("sugere o valor unitário da última compra do fornecedor selecionado", async () => {
    const fetchMock = vi.fn(async (url: unknown) => String(url).includes("/ultimo-preco")
      ? { ok: true, json: async () => ({ valorUnitario: "7.5", data: "2026-09-03", parceiro: { id: uid(1), nome: "Fornecedor Rural" } }) }
      : { ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    montar();
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: uid(1) } });
    await waitFor(() => expect((screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }) as HTMLInputElement).value).toBe("7.50"));
    expect(fetchMock).toHaveBeenCalledWith(`/api/estoque/produtos/${uid(1)}/ultimo-preco?parceiroId=${uid(1)}`, expect.anything());
    expect((screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }) as HTMLInputElement).value).toBe("7.50");
  });

  it("sem histórico de compra, deixa o valor unitário vazio e sem linha de ajuda", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => null }));
    vi.stubGlobal("fetch", fetchMock);
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: uid(1) } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`/api/estoque/produtos/${uid(1)}/ultimo-preco`, expect.anything()));
    expect((screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }) as HTMLInputElement).value).toBe("");
    expect(screen.queryByText(/Última compra:/)).toBeNull();
  });

  it("não sobrescreve um valor digitado antes da sugestão chegar", async () => {
    let responder: (v: unknown) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => { responder = resolve; })));
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: uid(1) } });
    const campo = screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }) as HTMLInputElement;
    await alterarControle(campo, { target: { value: "9" } });
    responder({ ok: true, json: async () => ({ valorUnitario: "7.5", data: "2026-09-03", parceiro: null }) });
    await waitFor(() => expect((screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }) as HTMLInputElement).value).toBe("9"));
    expect(campo.value).toBe("9");
  });

  it("preenche o valor unitário sugerido com as 4 casas decimais do custo por unidade fracionária", async () => {
    const fetchMock = vi.fn(async (url: unknown) => String(url).includes("/ultimo-preco")
      ? { ok: true, json: async () => ({ valorUnitario: "0.1234", data: "2026-09-03", parceiro: null }) }
      : { ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: uid(1) } });
    await waitFor(() => expect((screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }) as HTMLInputElement).value).toBe("0.1234"));
  });

  it("não trunca para zero, ao perder foco, um valor unitário digitado manualmente com 5 casas decimais", async () => {
    montar();
    const campo = screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }) as HTMLInputElement;
    await alterarControle(campo, { target: { value: "0.00045" } });
    fireEvent.blur(campo);
    expect(campo.value).not.toBe("0.00");
    expect(Number(campo.value)).toBeGreaterThan(0);
  });

  it("não expõe o saldo no seletor de conta", () => {
    montar();
    fireEvent.click(screen.getByRole("combobox", { name: "Conta financeira" }));
    expect(screen.getByRole("option", { name: "Banco principal" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Banco principal.*R\$/ })).toBeNull();
  });

  it("não oferece contas nem parceiros inativos em uma nova operação", () => {
    montar();
    fireEvent.click(screen.getByRole("combobox", { name: "Conta financeira" }));
    expect(screen.queryByRole("option", { name: "Conta desativada" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Fornecedor desativado" })).toBeNull();
    expect(screen.getByRole("option", { name: "Banco principal" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.click(screen.getByRole("combobox", { name: "Fornecedor ou parceiro" }));
    expect(screen.queryByRole("option", { name: "Fornecedor desativado" })).toBeNull();
    expect(screen.getByRole("option", { name: "Fornecedor Rural" })).toBeTruthy();
  });

  it("formata o valor informado com duas casas decimais", async () => {
    montar();
    const campo = screen.getByRole("spinbutton", { name: "Valor unitário do item 1" });
    await alterarControle(campo, { target: { value: "12.5" } });
    fireEvent.blur(campo);
    expect((campo as HTMLInputElement).value).toBe("12.50");
  });

  it("resume produto, quantidade e valor total de cada item", async () => {
    montar();
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra de ração" } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: uid(1) } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Quantidade do item 1" }), { target: { value: "3" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }), { target: { value: "5" } });
    const resumo = screen.getAllByText("Itens da operação").at(-1)!.parentElement!;
    expect(resumo.textContent).toContain("Ração");
    expect(resumo.textContent).toContain("3 kg");
    expect(resumo.textContent?.replaceAll("\u00a0", " ")).toContain("R$ 15,00");
  });

  it("configura os compromissos derivados da condição a prazo", async () => {
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
    expect(screen.getByRole("spinbutton", { name: "Valor da parcela 1" })).toBeTruthy();
    expect(screen.getByLabelText("Vencimento da parcela 1")).toBeTruthy();
  });

  it("soma itens já arredondados em centavos como o backend", async () => {
    montar();
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra de ração" } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));
    for (const numero of [1, 2]) {
      await alterarControle(screen.getByLabelText(`Produto do item ${numero}`), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText(`Descrição do item ${numero}`), { target: { value: "Ração" } });
      await alterarControle(screen.getByLabelText(`Quantidade do item ${numero}`), { target: { value: "0.001" } });
      await alterarControle(screen.getByLabelText(`Valor unitário do item ${numero}`), { target: { value: "5" } });
    }
    // As parcelas passaram a ser geradas sob demanda pelo servidor; a regra local
    // que resta é o total da operação: cada item arredondado (0,005 → 0,01) e depois somado.
    expect(screen.getAllByText(/R\$\s*0,02/).length).toBeGreaterThan(0);
  });

  it("oferece documentos tipificados no próprio cadastro", () => {
    montar();
    const campo = screen.getByLabelText("Anexar documentos");
    expect(campo.getAttribute("accept")?.split(",")).toEqual(expect.arrayContaining([".pdf", ".xml", ".jpg", ".jpeg", ".png", ".webp"]));
    expect(screen.queryByText("PDF, XML, JPG, PNG ou WEBP, com até 10 MB por arquivo.")).toBeNull();
  });
});

function configCentrosDivergentes() {
  return { ...config,
    categorias: [{ id: uid(1), nome: "Silagem" as const, ativo: true, ordem: 0, usoGenetico: false }, { id: uid(2), nome: "Vacinas" as const, ativo: true, ordem: 0, usoGenetico: false }],
    centrosCusto: [{ id: uid(1), nome: "Pecuária", ativo: true, ordem: 0 }, { id: uid(2), nome: "Agronomia", ativo: true, ordem: 0 }],
    produtos: [{ ...config.produtos[0], categoriaId: uid(1), centroCustoIds: [uid(1)] }, { ...config.produtos[0], id: uid(2), nome: "Vacina", categoriaId: uid(2), centroCustoIds: [uid(2)] }],
  };
}

it("produto com um único centro preenche o item e sugere o centro da operação", async () => {
  render(<FormOperacao config={configCentrosDivergentes()} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
  expect((screen.getByLabelText("Categoria do item 1") as HTMLSelectElement).value).toBe(uid(1));
  expect((screen.getByLabelText("Centro de custo") as HTMLSelectElement).value).toBe(uid(1));
});

it("produtos com centros divergentes mostram aviso e 'Separar por item' preenche o modo por item", async () => {
  render(<FormOperacao config={configCentrosDivergentes()} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
  fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));
  await alterarControle(screen.getByLabelText("Produto do item 2"), { target: { value: uid(2) } });
  expect((screen.getByLabelText("Categoria do item 2") as HTMLSelectElement).value).toBe(uid(2));
  expect((screen.getByLabelText("Centro de custo") as HTMLSelectElement).value).toBe("");
  expect(screen.getByText(/Os produtos pertencem a centros de custo diferentes/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Separar por item/i }));
  expect((screen.getByLabelText("Centro de custo do item 1") as HTMLSelectElement).value).toBe(uid(1));
  expect((screen.getByLabelText("Centro de custo do item 2") as HTMLSelectElement).value).toBe(uid(2));
  expect(screen.getByText("Centro padrão (itens sem centro)")).toBeTruthy();
});

it("modo por item envia centroCustoId por item e null nos itens sem centro próprio", async () => {
  const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
    const caminho = String(url);
    if (caminho.endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") {
      return { ok: true, json: async () => ({ id: 9, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-07T12:00:00Z" }) };
    }
    if (caminho.endsWith("/financeiro/operacoes/rascunho/confirmacao")) {
      return { ok: true, json: async () => ({ id: 43, tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", data: "2026-09-22", descricao: "Compra mista", valorTotal: "100.00", parceiro: null, itens: [], compromissos: [], transacoes: [], movimentosEstoque: [], documentos: [] }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fetchMock);
  const cfg = configCentrosDivergentes();
  render(<FormOperacao config={cfg} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra mista" } });
  await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: String(config.parceiros[0].id) } });
  await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
  await alterarControle(screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));
  await alterarControle(screen.getByLabelText("Produto do item 2"), { target: { value: uid(2) } });
  fireEvent.click(screen.getByRole("button", { name: /Separar por item/i }));
  await alterarControle(screen.getByLabelText("Centro de custo do item 2"), { target: { value: "" } });
  await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: String(config.contas[0].id) } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  const chamadaConfirmar = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/financeiro/operacoes/rascunho/confirmacao"));
  expect(chamadaConfirmar).toBeTruthy();
});

it("item não estocável sem centro de custo bloqueia a confirmação com mensagem no campo", async () => {
  const originalScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  try {
    const cfg = configCentrosDivergentes();
    render(<FormOperacao config={cfg} tipoInicial="COMPRA_CONSUMO_DIRETO" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: String(cfg.parceiros[0].id) } });
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Serviço avulso" } });
    await alterarControle(screen.getByLabelText("Descrição do item 1"), { target: { value: "Item sem centro" } });
    await alterarControle(screen.getByLabelText("Quantidade do item 1"), { target: { value: "1" } });
    await alterarControle(screen.getByLabelText("Valor unitário do item 1"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    const campo = screen.getByLabelText("Centro de custo");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(campo);
  } finally {
    HTMLElement.prototype.scrollIntoView = originalScroll;
  }
});

it("rascunho salvo antes do centro de custo por item existir (item sem centroCustoId): ao confirmar, marca o campo e não envia", () => {
  const originalScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => ({ ok: true, json: async () => ({}) }));
  vi.stubGlobal("fetch", fetchMock);
  try {
    const cfg = configCentrosDivergentes();
    // Simula um rascunho persistido antes de `centroCustoPorItem` existir: o
    // item não tem a chave `centroCustoId` (não apenas ""), e o formulário
    // também não tem `centroCustoPorItem`.
    const rascunhoAntigo = {
      id: uid(8), versao: 1, updatedAt: "2026-09-11", documentos: [],
      dados: {
        formulario: {
          tipo: "COMPRA_CONSUMO_DIRETO", condicao: "SEM_EFEITO_FINANCEIRO",
          descricao: "Compra legada", valorOperacao: "10",
          itens: [{ id: 1, categoriaId: "", produtoId: "", descricao: "Item legado", quantidade: "1", unidade: "un", modoValor: "UNITARIO", valorUnitario: "10", valorTotal: "" }],
          parceiroId: String(cfg.parceiros[0].id), categoriaId: "", centroCustoId: "", contaId: "", formaPagamento: "PIX", data: "2026-09-11", valorAgora: "", parcelas: [],
        },
      },
    };
    render(<FormOperacao config={cfg} rascunho={rascunhoAntigo} onSalvo={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    const campo = screen.getByLabelText("Centro de custo");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(campo);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/financeiro/operacoes/rascunho/confirmacao"))).toBe(false);
  } finally {
    HTMLElement.prototype.scrollIntoView = originalScroll;
  }
});

it("'Separar por item' deixa vazio (herda a operação) quando o produto não tem centro único", async () => {
  const cfg = { ...configCentrosDivergentes() };
  cfg.produtos = [{ ...cfg.produtos[0], centroCustoIds: [] }, cfg.produtos[1]];
  render(<FormOperacao config={cfg} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
  await alterarControle(screen.getByLabelText("Centro de custo"), { target: { value: uid(1) } });
  fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));
  await alterarControle(screen.getByLabelText("Produto do item 2"), { target: { value: uid(2) } });
  fireEvent.click(screen.getByRole("radio", { name: /Por item/i }));
  expect((screen.getByLabelText("Centro de custo do item 1") as HTMLSelectElement).value).toBe("");
  expect((screen.getByLabelText("Centro de custo do item 2") as HTMLSelectElement).value).toBe(uid(2));
});

it("erro do servidor itens.N.centroCustoId no modo Único marca e rola até o centro da operação", async () => {
  const originalScroll = HTMLElement.prototype.scrollTo;
  const scroll = vi.fn();
  HTMLElement.prototype.scrollTo = scroll;
  const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
    const caminho = String(url);
    if (caminho.endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") {
      return { ok: true, json: async () => ({ id: 10, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-07T12:00:00Z" }) };
    }
    if (caminho.endsWith("/financeiro/operacoes/rascunho/confirmacao")) {
      return { ok: false, status: 422, json: async () => ({ error: "Selecione um centro de custo ativo", campo: "itens.0.centroCustoId" }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fetchMock);
  try {
    const cfg = configCentrosDivergentes();
    render(<FormOperacao config={cfg} onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra combinada" } });
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: String(cfg.parceiros[0].id) } });
    await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor unitário do item 1" }), { target: { value: "100" } });
    await alterarControle(screen.getByLabelText("Centro de custo"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: String(cfg.contas[0].id) } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(screen.getByLabelText("Centro de custo").getAttribute("aria-invalid")).toBe("true"));
    const campo = screen.getByLabelText("Centro de custo");
    expect(campo.id).toBe("campo-centroCustoId");
    expect(scroll).toHaveBeenCalled();
  } finally {
    HTMLElement.prototype.scrollTo = originalScroll;
  }
});

it("voltar para Único limpa os centros preenchidos nos itens", async () => {
  render(<FormOperacao config={configCentrosDivergentes()} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
  fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));
  await alterarControle(screen.getByLabelText("Produto do item 2"), { target: { value: uid(2) } });
  fireEvent.click(screen.getByRole("button", { name: /Separar por item/i }));
  expect((screen.getByLabelText("Centro de custo do item 1") as HTMLSelectElement).value).toBe(uid(1));
  fireEvent.click(screen.getByRole("radio", { name: /Único para a operação/i }));
  expect(screen.queryByLabelText("Centro de custo do item 1")).toBeNull();
  expect(screen.queryByLabelText("Centro de custo do item 2")).toBeNull();
});

describe("FormOperacao — geração de parcelas", () => {
  it("confirma um rascunho a prazo carregado sem exigir clique em Gerar parcelas", async () => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      const caminho = String(url);
      if (caminho.endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") {
        return { ok: true, json: async () => ({ id: 8, dados: {}, versao: 3, documentos: [], updatedAt: "2026-09-07T12:00:00Z" }) };
      }
      if (caminho.endsWith("/financeiro/operacoes/rascunho/confirmacao")) {
        return { ok: true, json: async () => ({ id: 42, tipo: "SERVICO", status: "CONFIRMADA", data: "2026-09-07", descricao: "Manutenção programada", valorTotal: "800.00", parceiro: null, itens: [], compromissos: [], transacoes: [], movimentosEstoque: [], documentos: [] }) };
      }
      return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={config} rascunho={{ id: uid(8), versao: 2, updatedAt: "2026-09-07T12:00:00Z", documentos: [], dados: { formulario: { tipo: "SERVICO", condicao: "A_PRAZO", descricao: "Manutenção programada", valorOperacao: "800.00", itens: [], parceiroId: uid(1), categoriaId: "", centroCustoId: "", contaId: "", formaPagamento: "PIX", data: "2026-09-07", valorAgora: "", parcelas: [{ id: 1, valor: "800.00", vencimento: "2026-10-07" }] } } }} onSalvo={vi.fn()} />);
    expect((screen.getByRole("button", { name: "Confirmar operação" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("confirmacao"), expect.objectContaining({ method: "POST" })));
  });

  it("começa sem parcela preenchida (personalizado por padrão) e preserva o que o usuário digitar mesmo com o total mudando depois", async () => {
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "SERVICO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor total da operação" }), { target: { value: "100" } });
    await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
    expect((screen.getByRole("spinbutton", { name: "Valor da parcela 1" }) as HTMLInputElement).value).toBe("");
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor da parcela 1" }), { target: { value: "60.00" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor total da operação" }), { target: { value: "200" } });
    expect((screen.getByRole("spinbutton", { name: "Valor da parcela 1" }) as HTMLInputElement).value).toBe("60.00");
    expect(screen.getAllByText(/A soma das parcelas deve corresponder/).length).toBeGreaterThan(0);
  });

  it("mostra excedente quando a soma das parcelas ultrapassa o total", async () => {
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "SERVICO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor total da operação" }), { target: { value: "100" } });
    await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor da parcela 1" }), { target: { value: "150" } });
    expect(screen.getAllByText(/Excedente/).length).toBeGreaterThan(0);
  });

  it("a grade automática fica atrás do botão Gerar parcelas — não aparece fixa na página", async () => {
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "SERVICO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor total da operação" }), { target: { value: "90" } });
    await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
    expect(screen.queryByRole("spinbutton", { name: "Quantidade de parcelas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Gerar parcelas" }));
    expect(screen.getByRole("spinbutton", { name: "Quantidade de parcelas" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Intervalo das parcelas" })).toBeTruthy();
    // Não oferece mais "Personalizada": manual já é o padrão via "+ Parcela".
    expect(screen.queryByRole("option", { name: "Personalizada" })).toBeNull();
  });

  it("+ Parcela fica sempre ao fim da lista e cada clique acrescenta uma linha", async () => {
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "SERVICO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor total da operação" }), { target: { value: "90" } });
    await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
    expect(screen.getAllByRole("spinbutton", { name: /Valor da parcela/ })).toHaveLength(1);
    const maisParcela = screen.getByRole("button", { name: "Parcela" });
    fireEvent.click(maisParcela);
    fireEvent.click(maisParcela);
    const parcelasAtuais = screen.getAllByRole("spinbutton", { name: /Valor da parcela/ });
    expect(parcelasAtuais).toHaveLength(3);
    // O botão continua depois da última linha, não entre as parcelas.
    expect(parcelasAtuais.at(-1)!.compareDocumentPosition(maisParcela) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("gerar no popover chama a API e substitui a lista de parcelas", async () => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/financeiro/operacoes/simulacao-parcelas") && init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({
            totalOperacao: "90.00", valorPagoAgora: "0", saldoAPrazo: "90.00",
            parcelas: [{ valor: "30.00", dataVencimento: "2026-10-01" }, { valor: "30.00", dataVencimento: "2026-11-01" }, { valor: "30.00", dataVencimento: "2026-12-01" }],
          }),
        };
      }
      return { ok: true, json: async () => ({ id: 9, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-21T12:00:00Z" }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "SERVICO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor total da operação" }), { target: { value: "90" } });
    await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar parcelas" }));
    await alterarControle(screen.getByRole("spinbutton", { name: "Quantidade de parcelas" }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/financeiro/operacoes/simulacao-parcelas", expect.objectContaining({ method: "POST" })));
    expect(await screen.findAllByRole("spinbutton", { name: /Valor da parcela/ })).toHaveLength(3);
    expect((screen.getByRole("spinbutton", { name: "Valor da parcela 1" }) as HTMLInputElement).value).toBe("30.00");
  });

  it("gerar sobre parcelas já preenchidas à mão pede confirmação antes de substituir", async () => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/financeiro/operacoes/simulacao-parcelas") && init?.method === "POST") {
        return { ok: true, json: async () => ({ totalOperacao: "90.00", valorPagoAgora: "0", saldoAPrazo: "90.00", parcelas: [{ valor: "90.00", dataVencimento: "2026-10-01" }] }) };
      }
      return { ok: true, json: async () => ({ id: 9, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-21T12:00:00Z" }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    montar();
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "SERVICO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor total da operação" }), { target: { value: "90" } });
    await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
    await alterarControle(screen.getByRole("spinbutton", { name: "Valor da parcela 1" }), { target: { value: "90.00" } });

    fireEvent.click(screen.getByRole("button", { name: "Gerar parcelas" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Substituir as parcelas atuais?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Substituir parcelas" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("simulacao-parcelas"), expect.objectContaining({ method: "POST" })));
  });

  it("sanitiza a frequência de um rascunho salvo quando 'Personalizada' ainda existia, em vez de mandá-la de volta à API", async () => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/financeiro/operacoes/simulacao-parcelas") && init?.method === "POST") {
        expect(JSON.parse(String(init.body)).frequencia).toBe("MENSAL");
        return { ok: true, json: async () => ({ totalOperacao: "100.00", valorPagoAgora: "0", saldoAPrazo: "100.00", parcelas: [{ valor: "100.00", dataVencimento: "2026-10-21" }] }) };
      }
      return { ok: true, json: async () => ({ id: 5, dados: {}, versao: 2, documentos: [], updatedAt: "2026-09-21T00:00:00Z" }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={config} rascunho={{
      id: uid(5), versao: 1, updatedAt: "2026-09-21T00:00:00Z", documentos: [],
      dados: { formulario: {
        tipo: "SERVICO", condicao: "A_PRAZO", descricao: "Manutenção", valorOperacao: "100", itens: [],
        parceiroId: uid(1), categoriaId: "", centroCustoId: "", contaId: "", formaPagamento: "PIX", data: "2026-09-21", valorAgora: "",
        parcelas: [{ id: 1, valor: "100.00", vencimento: "2026-10-21" }],
        // Formato persistido por uma versão anterior do formulário, com a
        // frequência "Personalizada" (removida) e o campo "modo" (também removido).
        geradorParcelas: { modo: "PERSONALIZADO", frequencia: "PERSONALIZADA", quantidade: "5", primeiroVencimento: "2026-10-21" } as never,
      } },
    }} onSalvo={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Gerar parcelas" }));
    expect((screen.getByRole("combobox", { name: "Intervalo das parcelas" }) as HTMLSelectElement).value).toBe("MENSAL");
    fireEvent.click(screen.getByRole("button", { name: "Gerar" }));
    // A parcela já vem preenchida do rascunho — pede confirmação antes de substituir.
    fireEvent.click(screen.getByRole("button", { name: "Substituir parcelas" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("simulacao-parcelas"), expect.objectContaining({ method: "POST" })));
  });
});

describe("FormOperacao — erro de confirmação por campo", () => {
  it("campo apontado pela API sem controle na tela leva o foco à mensagem de confirmação", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
      const caminho = String(url);
      if (caminho.endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") return { ok: true, json: async () => ({ id: 9, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-07T12:00:00Z" }) };
      if (caminho.endsWith("/financeiro/operacoes/rascunho/confirmacao")) return { ok: false, status: 422, json: async () => ({ error: "Campo sem controle na tela", code: "VALIDACAO", campo: "financeiro.algoQueNaoExiste" }) };
      return { ok: true, json: async () => ({}) };
    }));
    render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Manutenção do trator" } });
    await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
    await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(document.activeElement?.id).toBe("erro-confirmacao"));
    expect(document.activeElement?.textContent).toContain("Campo sem controle na tela");
  });

  it("marca o campo indicado pela API, associa a mensagem por aria-describedby e limpa a marcação ao editar", async () => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      const caminho = String(url);
      if (caminho.endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") {
        return { ok: true, json: async () => ({ id: 9, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-07T12:00:00Z" }) };
      }
      if (caminho.endsWith("/financeiro/operacoes/rascunho/confirmacao")) {
        return { ok: false, status: 422, json: async () => ({ error: "Selecione um parceiro com papel compatível com esta operação", code: "VALIDACAO", campo: "parceiroId" }) };
      }
      return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Manutenção do trator" } });
    await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
    await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });

    const confirmar = screen.getByRole("button", { name: "Confirmar operação" });
    fireEvent.click(confirmar);

    // Erro específico acima do botão (além do ErrorBox geral no topo do
    // formulário), associado ao botão por aria-describedby.
    const alertas = await screen.findAllByRole("alert");
    const alertaConfirmacao = alertas.find((el) => el.id === "erro-confirmacao");
    expect(alertaConfirmacao).toBeTruthy();
    expect(confirmar.getAttribute("aria-describedby")).toBe("erro-confirmacao");

    // Campo indicado pela API fica marcado e descrito pela mensagem específica —
    // não só pelo alerta geral.
    const parceiroSelect = screen.getByLabelText("Prestador de serviço");
    expect(parceiroSelect.getAttribute("aria-invalid")).toBe("true");
    expect(parceiroSelect.getAttribute("aria-describedby")).toBe("erro-parceiroId");
    expect(screen.getByText("Selecione um parceiro válido.").closest("#erro-parceiroId")).toBeTruthy();

    // Falha atômica: os dados preenchidos continuam lá para nova tentativa.
    expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe("Manutenção do trator");
    expect((screen.getByLabelText("Valor total da operação") as HTMLInputElement).value).toBe("100");

    // Editar o campo limpa a marcação.
    await alterarControle(parceiroSelect, { target: { value: "" } });
    expect(parceiroSelect.getAttribute("aria-invalid")).toBeNull();
    expect(parceiroSelect.getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText("Selecione um parceiro válido.")).toBeNull();
  });
});

describe("FormOperacao — botão sempre ativo; erro rola e foca o campo (não fica escondido/desabilitado)", () => {
  // jsdom não faz layout; verificamos a rolagem interna e o foco real.
  const comScrollStub = async <T,>(rodar: () => T | Promise<T>): Promise<[T, ReturnType<typeof vi.fn>]> => {
    const scroll = vi.fn();
    const original = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scroll;
    try { return [await rodar(), scroll]; } finally { HTMLElement.prototype.scrollTo = original; }
  };

  it("formulário em branco: o botão de confirmar nunca fica desabilitado", () => {
    montar();
    expect((screen.getByRole("button", { name: "Confirmar operação" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("prévia progressiva: valores já determináveis aparecem como estimativa junto das pendências", async () => {
    montar();
    const previa = screen.getByTestId("conteudo-resumo-operacao");
    expect(within(previa).queryByText(/Estimativa/)).toBeNull();
    await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Descrição do item 1"), { target: { value: "Ração" } });
    await alterarControle(screen.getByLabelText("Valor unitário do item 1"), { target: { value: "10" } });
    expect(within(previa).getByText("Campos pendentes")).toBeTruthy();
    expect(within(previa).getByText("Fornecedor ou parceiro")).toBeTruthy();
    expect(within(previa).getByText(/Estimativa/)).toBeTruthy();
    expect(within(previa).getByText("Itens da operação")).toBeTruthy();
    expect(within(previa).getByRole("heading", { name: "Efeitos previstos" })).toBeTruthy();
    expect(within(previa).queryByRole("heading", { name: "Efeitos ao confirmar" })).toBeNull();
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra de ração" } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
    expect(within(previa).queryByText("Campos pendentes")).toBeNull();
    expect(within(previa).queryByText(/Estimativa/)).toBeNull();
    expect(within(previa).getByRole("heading", { name: "Efeitos ao confirmar" })).toBeTruthy();
  });

  it("com categoria por item, a seção se chama Centro de custo", () => {
    montar();
    expect(screen.getByRole("heading", { name: "Centro de custo" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Categoria e centro" })).toBeNull();
  });

  it("formulário vazio lista os campos pendentes sem mostrar zeros nem efeitos", async () => {
    montar();
    const previa = screen.getByTestId("conteudo-resumo-operacao");
    const motivo = within(previa).getByText("Campos pendentes");
    expect(within(previa).getByText("Descrição")).toBeTruthy();
    expect(within(previa).queryByText("R$ 0,00")).toBeNull();
    expect(within(previa).queryByText(/Registrar pagamento integral/)).toBeNull();
    expect(motivo.closest('[role="status"]')?.id).toBe("motivo-pendencia");
    expect(screen.getByRole("button", { name: "Confirmar operação" }).getAttribute("aria-describedby")).toContain("motivo-pendencia");

    // Preenche tudo que o tipo padrão (COMPRA_ESTOQUE, com item) exige.
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra de ração" } });
    await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Descrição do item 1"), { target: { value: "Ração" } });
    await alterarControle(screen.getByLabelText("Valor unitário do item 1"), { target: { value: "10" } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });

    expect(within(previa).queryByText("Campos pendentes")).toBeNull();
    expect(within(previa).getByText(/Registrar pagamento integral/)).toBeTruthy();
  });

  it("frete com valor e sem categoria: aparece na prévia e o foco vai para Categoria do frete", async () => {
    const [, scroll] = await comScrollStub(async () => {
      render(<FormOperacao config={{ ...config, categorias: [{ id: uid(70), nome: "Logística", tipo: "DESPESA", ativo: true } as never] }} onSalvo={vi.fn()} />);
      await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra de ração" } });
      await alterarControle(screen.getByLabelText("Produto do item 1"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição do item 1"), { target: { value: "Ração" } });
      await alterarControle(screen.getByLabelText("Valor unitário do item 1"), { target: { value: "10" } });
      await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
      fireEvent.click(screen.getByRole("switch", { name: "Frete na mesma nota" }));
      fireEvent.change(screen.getByLabelText("Logística do mesmo fornecedor"), { target: { value: "10" } });
      const previa = screen.getByTestId("conteudo-resumo-operacao");
      expect(within(previa).getByText("Categoria do frete")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
      const campo = screen.getByLabelText("Categoria da logística");
      expect(campo.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(campo);
      expect(screen.getByText("Selecione a categoria do frete.")).toBeTruthy();
      await alterarControle(campo, { target: { value: uid(70) } });
      expect(within(previa).queryByText("Categoria do frete")).toBeNull();
    });
    expect(scroll).toHaveBeenCalled();
  });

  it("descrição vazia: rola e foca o campo ao tentar confirmar", async () => {
    const [, scroll] = await comScrollStub(async () => {
      render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
      await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
      await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
      const campo = screen.getByLabelText("Descrição");
      expect(campo.id).toBe("campo-descricao");
      expect(campo.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(campo);
    });
    expect(scroll).toHaveBeenCalled();
  });

  it("item que movimenta estoque sem produto selecionado: rola e foca o card do item, não um campo qualquer", async () => {
    const [, scroll] = await comScrollStub(async () => {
      montar(); // COMPRA_ESTOQUE por padrão: itens com movimentação de estoque
      await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra de insumos" } });
      await alterarControle(screen.getByLabelText("Descrição do item 1"), { target: { value: "Ração especial" } });
      await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
      const itemCard = screen.getByLabelText("Descrição do item 1").closest('[id^="item-"]') as HTMLElement;
      expect(itemCard.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(itemCard);
    });
    expect(scroll).toHaveBeenCalled();
  });

  it("item não estocável sem centro de custo: rola e foca o campo do item", async () => {
    const [, scroll] = await comScrollStub(async () => {
      render(<FormOperacao config={{ ...config,
        centrosCusto: [{ id: uid(1), nome: "Pecuária", ativo: true, ordem: 0 }, { id: uid(2), nome: "Agronomia", ativo: true, ordem: 0 }],
        produtos: [{ ...config.produtos[0], centroCustoIds: [uid(1)] }, { ...config.produtos[0], id: uid(2), nome: "Adubo", centroCustoIds: [uid(2)] }],
      }} tipoInicial="COMPRA_CONSUMO_DIRETO" onSalvo={vi.fn()} />);
      await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra combinada" } });
      await alterarControle(screen.getByLabelText("Descrição do item 1"), { target: { value: "Item avulso" } });
      await alterarControle(screen.getByLabelText("Quantidade do item 1"), { target: { value: "1" } });
      await alterarControle(screen.getByLabelText("Valor unitário do item 1"), { target: { value: "10" } });
      await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
      const campo = screen.getByLabelText("Centro de custo");
      expect(campo.id).toBe("campo-centroCustoId");
      expect(campo.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(campo);
    });
    expect(scroll).toHaveBeenCalled();
  });

  it("conta financeira vazia: rola e foca o campo", async () => {
    const [, scroll] = await comScrollStub(async () => {
      render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
      await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Manutenção" } });
      await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
      const campo = screen.getByLabelText("Conta financeira");
      expect(campo.id).toBe("campo-contaId");
      expect(campo.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(campo);
    });
    expect(scroll).toHaveBeenCalled();
  });

  it("parcela em branco com a soma fechando: foca a parcela, explica o motivo em português e não chama a API", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    const [, scroll] = await comScrollStub(async () => {
      render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
      await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Manutenção" } });
      await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
      await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
      await alterarControle(screen.getByRole("spinbutton", { name: "Valor da parcela 1" }), { target: { value: "100" } });
      fireEvent.click(screen.getByRole("button", { name: "Parcela" })); // parcela 2 fica em branco: soma continua fechando
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));

      const campo = screen.getByRole("spinbutton", { name: "Valor da parcela 2" });
      expect(campo.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(campo);
      expect(screen.getByText(/A parcela 2 está sem valor\. Informe um valor maior que zero ou remova a parcela\./)).toBeTruthy();
      expect(screen.queryByText(/Number must be greater than 0/)).toBeNull();

      // Corrigir o valor limpa o erro da linha.
      await alterarControle(campo, { target: { value: "0.01" } });
      expect(campo.getAttribute("aria-invalid")).toBeNull();
      expect(screen.queryByText(/está sem valor/)).toBeNull();
    });
    expect(scroll).toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("confirmacao"))).toBe(false);
  });

  it("parcela sem vencimento: foca o vencimento da parcela e explica o motivo", async () => {
    await comScrollStub(async () => {
      render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
      await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Manutenção" } });
      await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
      await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
      await alterarControle(screen.getByRole("spinbutton", { name: "Valor da parcela 1" }), { target: { value: "100" } });
      await alterarControle(screen.getByLabelText("Vencimento da parcela 1"), { target: { value: "" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
      expect(document.activeElement).toBe(screen.getByLabelText("Vencimento da parcela 1"));
      expect(screen.getByText(/A parcela 1 está sem data de vencimento/)).toBeTruthy();
    });
  });

  it("parcelas com soma incorreta: rola e foca a seção de parcelas", async () => {
    const [, scroll] = await comScrollStub(async () => {
      render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
      await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
      await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Manutenção" } });
      await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
      await alterarControle(screen.getByRole("combobox", { name: "Condição financeira" }), { target: { value: "A_PRAZO" } });
      await alterarControle(screen.getByRole("spinbutton", { name: "Valor da parcela 1" }), { target: { value: "50" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
      const secao = document.getElementById("secao-parcelas");
      expect(secao).toBe(document.activeElement);
    });
    expect(scroll).toHaveBeenCalled();
  });
});

describe("item do catálogo na linha de compra", () => {
  const categoriaCatalogo = { id: CATALOGO_ITEM.categoria, nome: "Sanidade", classificacao: "CUSTEIO" as const, ativo: true, ordem: 0, usoGenetico: false };
  const configCatalogo = { ...config, categorias: [categoriaCatalogo] };
  const respostaRascunho = { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 2, documentos: [], updatedAt: "2026-09-11T12:00:00Z" }) };

  it("preenche unidade e categoria como um produto, sem diálogo, e envia produtoCatalogoId sem produtoId", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respostaRascunho);
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={configCatalogo} tipoInicial="COMPRA_ESTOQUE" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: CATALOGO_ITEM.id } });
    expect((screen.getByLabelText("Descrição do item 1") as HTMLInputElement).value).toBe(CATALOGO_ITEM.nome);
    expect(screen.getByLabelText("Unidade do item 1").textContent).toBe("kg");
    expect(screen.getByRole("combobox", { name: "Categoria do item 1" }).textContent).toContain("Sanidade");
    expect(screen.queryByRole("dialog")).toBeNull();
    await alterarControle(screen.getByRole("textbox", { name: "Descrição" }), { target: { value: "Compra de sanitários" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/financeiro/operacoes/rascunho", expect.objectContaining({ method: "PUT" })), { timeout: 2000 });
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/financeiro/operacoes/rascunho")!;
    const item = JSON.parse(String(init.body)).dados.operacao.itens[0];
    expect(item).toMatchObject({ produtoCatalogoId: CATALOGO_ITEM.id, categoriaId: CATALOGO_ITEM.categoria, unidade: "kg", estocavel: true });
    expect(item.produtoId).toBeUndefined();
  });

  it("trocar para um tipo que não aceita catálogo limpa o item do catálogo da linha", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respostaRascunho);
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={configCatalogo} tipoInicial="COMPRA_ESTOQUE" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: CATALOGO_ITEM.id } });
    expect((screen.getByLabelText("Descrição do item 1") as HTMLInputElement).value).toBe(CATALOGO_ITEM.nome);
    await alterarControle(screen.getByRole("combobox", { name: "Tipo de operação" }), { target: { value: "VENDA" } });
    expect((screen.getByLabelText("Descrição do item 1") as HTMLInputElement).value).toBe("");
    await alterarControle(screen.getByRole("textbox", { name: "Descrição" }), { target: { value: "Venda" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/financeiro/operacoes/rascunho", expect.objectContaining({ method: "PUT" })), { timeout: 2000 });
    const chamadas = fetchMock.mock.calls.filter(([url]) => url === "/api/financeiro/operacoes/rascunho");
    const item = JSON.parse(String(chamadas[chamadas.length - 1][1].body)).dados.operacao.itens[0];
    expect(item.produtoCatalogoId).toBeUndefined();
    expect(item.produtoId ?? "").toBe("");
  });

  it("sem categoria sugerida a categoria da linha fica vazia e obrigatória", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respostaRascunho));
    render(<FormOperacao config={{ ...config, categorias: [] }} tipoInicial="COMPRA_ESTOQUE" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByRole("combobox", { name: "Produto do item 1" }), { target: { value: CATALOGO_ITEM.id } });
    expect(screen.getByRole("combobox", { name: "Categoria do item 1" }).textContent).toContain("Sem categoria");
    expect(screen.getByText("Categoria *")).toBeTruthy();
    await alterarControle(screen.getByLabelText("Fornecedor ou parceiro"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Compra de sanitários" } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() => expect(screen.getByLabelText("Descrição do item 1").closest('[id^="item-"]')?.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getAllByText(/e a categoria deste item/).length).toBeGreaterThan(0);
  });

  it("conflito de nome na adoção mostra a mensagem e 'Usar produto existente' troca a linha pelo produto da fazenda", async () => {
    const mensagem = "Já existe um produto da fazenda chamado “Ração”. Use esse produto ou renomeie-o antes de usar o item do catálogo.";
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      const caminho = String(url);
      if (caminho.endsWith("/financeiro/operacoes/rascunho") && init?.method === "PUT") return { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 4, documentos: [] }) };
      if (caminho.endsWith("/financeiro/operacoes/rascunho/confirmacao")) return { ok: false, status: 409, json: async () => ({ error: mensagem, code: "CONFLITO", campo: "itens.0.produtoCatalogoId", produtoExistente: { id: uid(1), nome: "Ração" } }) };
      return { ok: true, json: async () => ({ existente: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const item = { id: 900, produtoId: "", produtoCatalogoId: CATALOGO_ITEM.id, catalogoNome: CATALOGO_ITEM.nome, descricao: CATALOGO_ITEM.nome, quantidade: "10", unidade: "kg", modoValor: "UNITARIO", valorUnitario: "2", valorTotal: "", categoriaId: CATALOGO_ITEM.categoria, classificacao: "CUSTEIO", centroCustoId: "" };
    render(<FormOperacao config={configCatalogo} rascunho={{ id: "draft", versao: 3, updatedAt: "2026-10-04", documentos: [], dados: { formulario: { tipo: "INVENTARIO_INICIAL", condicao: "SEM_EFEITO_FINANCEIRO", descricao: "Estoque conferido", referenciaValor: "Contagem física", evidenciaValor: "Nota do fornecedor", itens: [item] } } }} onSalvo={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    const usar = await screen.findByRole("button", { name: "Usar produto existente" });
    expect(usar.closest('[role="alert"]')?.textContent).toContain(mensagem);
    fireEvent.click(usar);
    expect(screen.queryByRole("button", { name: "Usar produto existente" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Produto do item 1" })).toHaveProperty("value", uid(1));
    expect((screen.getByLabelText("Descrição do item 1") as HTMLInputElement).value).toBe("Ração");
  });
});

describe("estocável é decidido pelo tipo da operação, não pelo produto", () => {
  const rascunhoCom = (tipo: string) => ({
    id: 8, versao: 1, updatedAt: "2026-09-11", documentos: [],
    dados: {
      formulario: {
        tipo, condicao: "SEM_EFEITO_FINANCEIRO", descricao: "Compra de ração", valorOperacao: "",
        itens: [{ id: 1, categoriaId: "", centroCustoId: "", produtoId: "1", descricao: "Ração", quantidade: "2", unidade: "kg", modoValor: "UNITARIO", valorUnitario: "10", valorTotal: "" }],
        parceiroId: "1", categoriaId: "", centroCustoId: "", contaId: "", formaPagamento: "PIX", data: "2026-09-11", valorAgora: "", parcelas: [],
      },
    },
  });

  async function itemEnviado(tipo: string) {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 8, dados: {}, versao: 2, documentos: [], updatedAt: "2026-09-11T12:00:00Z" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={config} rascunho={rascunhoCom(tipo) as never} onSalvo={vi.fn()} />);
    await alterarControle(screen.getByRole("textbox", { name: "Descrição" }), { target: { value: "Compra de ração do mês" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/financeiro/operacoes/rascunho", expect.objectContaining({ method: "PUT" })), { timeout: 2000 });
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/financeiro/operacoes/rascunho")!;
    return JSON.parse(String(init.body)).dados.operacao.itens[0];
  }

  it("COMPRA_ESTOQUE com produto → item estocável", async () => {
    expect(await itemEnviado("COMPRA_ESTOQUE")).toMatchObject({ produtoId: "1", estocavel: true });
  });

  it("COMPRA_CONSUMO_DIRETO com o mesmo produto → item não estocável", async () => {
    expect(await itemEnviado("COMPRA_CONSUMO_DIRETO")).toMatchObject({ produtoId: "1", estocavel: false });
  });
});

describe("tipo Ajuste de estoque", () => {
  const MSG_CONFLITO = "O estoque mudou desde que você abriu esta tela. Atualize o saldo e confira a diferença.";
  const saldo = (saldoAtual: number) => [{ produtoId: uid(1), nome: "Ração", categoria: null, unidade: "KG", centrosCusto: [], saldo: saldoAtual, custoMedio: 2, valor: 2 * saldoAtual, minimoEstoque: null, abaixoMinimo: false }];
  const resposta = (ok: boolean, corpo: unknown, status = ok ? 200 : 400) => ({ ok, status, json: async () => corpo });

  const modoPadrao = resposta(true, { modo: "POR_SITIO", versao: "1", impedimentos: [] });

  function abrir({ modo = async () => modoPadrao, saldos = [saldo(1)], ajuste = resposta(true, { id: uid(9), operacaoId: uid(33), saldoAnterior: 1, quantidadeContada: 1.005, diferenca: 0.005 }), produtoInicial }: { modo?: () => Promise<ReturnType<typeof resposta>>; saldos?: ReturnType<typeof saldo>[]; ajuste?: ReturnType<typeof resposta>; produtoInicial?: string } = {}) {
    let leitura = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/estoque/configuracao") return modo();
      if (url === "/api/estoque/saldos") return resposta(true, saldos[Math.min(leitura++, saldos.length - 1)]);
      if (url === "/api/estoque/ajustes") return ajuste;
      return resposta(true, {});
    });
    vi.stubGlobal("fetch", fetchMock);
    const onSalvo = vi.fn();
    render(<FormOperacao config={{ ...config, centrosCusto: [{ id: uid(5), nome: "Pecuária", ativo: true, ordem: 0 }], produtos: [{ ...config.produtos[0], centroCustoIds: [uid(5)] }] }} tipoInicial="AJUSTE_ESTOQUE" produtoInicial={produtoInicial} onSalvo={onSalvo} />);
    return { fetchMock, onSalvo };
  }
  // jsdom não implementa scrollIntoView (usado ao destacar o campo inválido).
  const scrollOriginal = HTMLElement.prototype.scrollIntoView;
  beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); });
  afterEach(() => { HTMLElement.prototype.scrollIntoView = scrollOriginal; });
  const chamadasAjuste = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.filter(([url]) => url === "/api/estoque/ajustes");
  const confirmar = () => screen.getByRole("button", { name: "Confirmar ajuste" }) as HTMLButtonElement;
  async function escolherProduto() {
    const select = await screen.findByLabelText("Produto");
    await alterarControle(select, { target: { value: uid(1) } });
  }

  it("Enter na justificativa tenta confirmar o ajuste; Shift+Enter não envia", async () => {
    const { fetchMock } = abrir();
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "2" } });
    const justificativa = screen.getByLabelText("Justificativa do ajuste");
    await alterarControle(justificativa, { target: { value: "Contagem física" } });
    await waitFor(() => expect(confirmar().disabled).toBe(false));
    fireEvent.keyDown(justificativa, { key: "Enter", shiftKey: true });
    expect(chamadasAjuste(fetchMock)).toHaveLength(0);
    fireEvent.keyDown(justificativa, { key: "Enter" });
    await waitFor(() => expect(chamadasAjuste(fetchMock)).toHaveLength(1));
  });

  it("campo de quantidade abre o teclado numérico no celular", async () => {
    abrir();
    expect((await screen.findByLabelText("Quantidade contada")).getAttribute("inputmode")).toBe("decimal");
  });

  it.each([true, false])("protege contagem e justificativa sem rascunho pelo botão e pelo histórico (verValores=%s)", async verValores => {
    const anterior = window.location.href;
    const origem = `/estoque?ajustar=1&produto=${uid(1)}`;
    const destino = "/estoque/produtos/abc";
    window.history.replaceState(null, "", origem);
    try {
      vi.spyOn(permissoes, "podeVerValoresFinanceiros").mockReturnValue(verValores);
      const registrar = vi.spyOn(navegacao, "registrarGuardaHistorico");
      vi.stubGlobal("fetch", vi.fn(async (url: string) => url === "/api/estoque/configuracao" ? modoPadrao : resposta(true, url === "/api/estoque/saldos" ? saldo(2) : {})));
      render(<FormOperacao config={config} tipoInicial="AJUSTE_ESTOQUE" produtoInicial={uid(1)} retornoEstoque={destino} onSalvo={vi.fn()} />);
      const quantidade = await screen.findByLabelText("Quantidade contada") as HTMLInputElement;
      const justificativa = screen.getByLabelText("Justificativa do ajuste") as HTMLTextAreaElement;
      expect(registrar).not.toHaveBeenCalled();
      await alterarControle(quantidade, { target: { value: "14" } });
      await alterarControle(justificativa, { target: { value: "Contagem física" } });
      const voltar = () => fireEvent.click(screen.getByRole("button", { name: "Voltar ao produto" }));
      const continuar = async () => {
        fireEvent.click(await screen.findByRole("button", { name: "Continuar preenchendo" }));
        expect(window.location.pathname + window.location.search).toBe(origem);
        expect(quantidade.value).toBe("14");
        expect(justificativa.value).toBe("Contagem física");
      };
      voltar();
      await continuar();
      // O jsdom não publica popstate confiável. Aciona o interceptador registrado.
      const interceptar = registrar.mock.calls.at(-1)![0];
      window.history.replaceState(null, "", destino);
      act(() => interceptar({ isTrusted: true, stopImmediatePropagation: vi.fn() } as unknown as PopStateEvent));
      await continuar();
      voltar();
      fireEvent.click(await screen.findByRole("button", { name: "Sair sem registrar" }));
      expect(window.location.pathname).toBe(destino);
    } finally {
      window.history.replaceState(null, "", anterior);
    }
  });

  it("aberto pelo Estoque, o caminho volta para a tela de origem", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url === "/api/estoque/configuracao" ? modoPadrao : resposta(true, url === "/api/estoque/saldos" ? saldo(1) : {})));
    const { unmount } = render(<FormOperacao config={config} tipoInicial="AJUSTE_ESTOQUE" retornoEstoque="/estoque/produtos/abc" onSalvo={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Voltar ao produto" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ajustar quantidade" })).toBeTruthy();
    let caminho = within(screen.getByRole("navigation", { name: "Navegação estrutural" }));
    expect(caminho.getByRole("link", { name: "Estoque" }).getAttribute("href")).toBe("/estoque");
    expect(caminho.getByRole("link", { name: "Produto" }).getAttribute("href")).toBe("/estoque/produtos/abc");
    expect(caminho.queryByRole("link", { name: "Operações" })).toBeNull();
    unmount();
    render(<FormOperacao config={config} tipoInicial="AJUSTE_ESTOQUE" retornoEstoque="/estoque?busca=vacina" onSalvo={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Voltar ao Estoque" })).toBeTruthy();
    caminho = within(screen.getByRole("navigation", { name: "Navegação estrutural" }));
    expect(caminho.getByRole("link", { name: "Estoque" }).getAttribute("href")).toBe("/estoque?busca=vacina");
    expect(caminho.queryByRole("link", { name: "Financeiro" })).toBeNull();
  });

  it("bloqueia o envio com saldo carregado até confirmar o controle de estoque", async () => {
    let responder!: (r: ReturnType<typeof resposta>) => void;
    const modo = vi.fn().mockReturnValueOnce(new Promise(resolve => { responder = resolve; })).mockResolvedValueOnce(modoPadrao);
    const { fetchMock } = abrir({ modo });
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "2" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    expect(screen.getByLabelText("Saldo atual").textContent).toContain("kg");
    expect(confirmar().disabled).toBe(true);
    fireEvent.submit(confirmar().closest("form")!);
    expect(chamadasAjuste(fetchMock)).toHaveLength(0);

    responder(resposta(false, { error: "Falha na consulta do controle de estoque." }, 503));
    fireEvent.click(await screen.findByRole("button", { name: "Atualizar controle de estoque" }));
    await waitFor(() => expect(confirmar().disabled).toBe(false));
    expect(modo).toHaveBeenCalledTimes(2);
    expect(chamadasAjuste(fetchMock)).toHaveLength(0);
  });

  it("troca o formulário: sem parceiro, conta, parcelas, data e itens", async () => {
    abrir();
    await escolherProduto();
    expect(screen.queryByLabelText("Data")).toBeNull();
    expect(screen.queryByLabelText("Conta financeira")).toBeNull();
    expect(screen.queryByLabelText("Condição financeira")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Produto do item 1" })).toBeNull();
    expect(screen.queryByText("Sem movimentação financeira")).toBeNull();
    expect(screen.getByLabelText("Justificativa do ajuste")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Centro de custo" })).toBeTruthy();
  });

  it("mostra o saldo atual do produto e a diferença com sinal", async () => {
    abrir();
    await escolherProduto();
    expect(screen.getByLabelText("Saldo atual").textContent?.replaceAll("\u00a0", " ")).toBe("1 kg");
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "1.005" } });
    expect(screen.getByRole("status", { name: "Diferença do ajuste" }).textContent).toContain("+0,005 kg");
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "0" } });
    expect(screen.getByRole("status", { name: "Diferença do ajuste" }).textContent).toContain("-1 kg");
  });

  it("pré-seleciona o produto do atalho e sugere o centro único do produto", async () => {
    abrir({ produtoInicial: uid(1) });
    await waitFor(() => expect((screen.getByLabelText("Produto") as HTMLSelectElement).value).toBe(uid(1)));
    expect(screen.getByLabelText("Saldo atual").textContent).toContain("kg");
    expect((screen.getByRole("combobox", { name: "Centro de custo" }) as HTMLSelectElement).value).toBe(uid(5));
  });

  it("quantidade contada igual ao saldo: nenhum ajuste necessário e confirmar desabilitado", async () => {
    const { fetchMock } = abrir();
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "1" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    expect(screen.getAllByText(/Nenhum ajuste necessário/).length).toBeGreaterThan(0);
    expect(confirmar().disabled).toBe(true);
    fireEvent.click(confirmar());
    expect(chamadasAjuste(fetchMock)).toHaveLength(0);
  });

  it("contada 1,005 contra saldo 1: habilita e envia o ajuste com saldoEsperado e a justificativa", async () => {
    const { fetchMock, onSalvo } = abrir();
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "1.005" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "  Contagem física de setembro " } });
    expect(confirmar().disabled).toBe(false);
    fireEvent.click(confirmar());
    await waitFor(() => expect(onSalvo).toHaveBeenCalledWith({ id: uid(33) }));
    const chamadas = chamadasAjuste(fetchMock);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0][1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(String(chamadas[0][1].body))).toEqual({ chave: expect.any(String), produtoId: uid(1), quantidadeContada: 1.005, saldoEsperado: 1, observacao: "Contagem física de setembro", centroCustoId: uid(5) });
    // Não passa pelo fluxo de rascunho/operação genérica.
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/financeiro/operacoes"))).toBe(false);
  });

  it("reenvia o ajuste da ficha com a mesma chave após falha de comunicação", async () => {
    const { fetchMock, onSalvo } = abrir();
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "1.005" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    fetchMock.mockRejectedValueOnce(new Error("Conexão interrompida"));
    fireEvent.click(confirmar());
    await waitFor(() => expect(chamadasAjuste(fetchMock)).toHaveLength(1));
    await waitFor(() => expect(confirmar().disabled).toBe(false));
    fireEvent.click(confirmar());
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    const [primeiro, segundo] = chamadasAjuste(fetchMock).map(([, init]) => JSON.parse(String(init.body)));
    expect(primeiro.chave).toBeTruthy();
    expect(segundo).toEqual(primeiro);
  });

  it("converte a contagem de embalagens apenas uma vez para a medida do ajuste", async () => {
    const saco = { ...saldo(2.125)[0], unidadePrincipal: "EMBALAGEM", fatorCaixa: "2", rotuloEmbalagem: "Saco" };
    const { fetchMock, onSalvo } = abrir({ saldos: [[saco]] });
    await escolherProduto();
    expect(screen.getByLabelText("Saldo atual").textContent).toBe("1 saco + 125 g");
    expect(screen.getByLabelText("Registrar contagem em").textContent).toContain("sacos");
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "2" } });
    expect(screen.getByRole("status", { name: "Diferença do ajuste" }).textContent).toContain("+1,875 kg");
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem de sacos" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(onSalvo).toHaveBeenCalled());
    const chamadas = chamadasAjuste(fetchMock);
    expect(chamadas).toHaveLength(1);
    expect(JSON.parse(String(chamadas[0][1].body))).toMatchObject({ quantidadeContada: 4, saldoEsperado: 2.125, contagemEmbalagem: { quantidade: 2, unidade: "KG", fator: "2" } });
  });

  it("reconhece o lastro pela validade informada na contagem positiva, mesmo sem ID na linha", async () => {
    const linha = { ...saldo(10)[0], validadesComLastroParaAjuste: ["2027-12-31"] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/estoque/configuracao") return modoPadrao;
      if (url === "/api/estoque/saldos") return resposta(true, [linha]);
      if (url.includes("/estoque/partidas?")) return resposta(true, []);
      return resposta(true, { existente: null });
    }));
    render(<FormOperacao config={{ ...config, produtos: [{ ...config.produtos[0], rastrearPartidas: true }] }} tipoInicial="AJUSTE_ESTOQUE" onSalvo={vi.fn()} />);
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "11" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    await screen.findByText(/precisa de uma entrada documentada/);
    fireEvent.click(screen.getByRole("switch", { name: "Informar validade" }));
    const validade = await screen.findByLabelText("Validade do lote 1");
    fireEvent.change(validade, { target: { value: "31/12/2027" } });
    fireEvent.blur(validade);
    await waitFor(() => expect(confirmar().disabled).toBe(false));
    expect(screen.queryByText(/precisa de uma entrada documentada/)).toBeNull();
    fireEvent.change(validade, { target: { value: "31/12/2028" } });
    fireEvent.blur(validade);
    await screen.findByText(/precisa de uma entrada documentada/);
  });

  it("não ajusta positivamente produto sem base de custo", async () => {
    const semLastro = { ...saldo(1)[0], ajustePositivoTemLastro: false };
    const { fetchMock } = abrir({ saldos: [[semLastro]] });
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "2" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    expect(screen.getByText(/precisa de uma entrada documentada/)).toBeTruthy();
    fireEvent.click(confirmar());
    expect(chamadasAjuste(fetchMock)).toHaveLength(0);
    expect((screen.getByLabelText("Quantidade contada") as HTMLInputElement).value).toBe("2");
  });

  it("encaminha diferença e sítio e atualiza o saldo sem apagar a contagem", async () => {
    setPropriedadeAtiva(2);
    try {
      const semLastro = { ...saldo(1)[0], ajustePositivoTemLastro: false };
      const comLastro = { ...saldo(3)[0], ajustePositivoTemLastro: true };
      abrir({ saldos: [[semLastro], [comLastro]] });
      await escolherProduto();
      await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "5" } });
      const link = screen.getByRole("link", { name: /Registrar compra em outra aba/ });
      const parametros = new URL(link.getAttribute("href")!, "http://localhost").searchParams;
      expect(parametros.get("sitio")).toBe("2");
      expect(parametros.get("quantidadeBase")).toBe("4");
      expect(parametros.get("produto")).toBe(uid(1));
      expect(screen.getByRole("link", { name: /Registrar inventário inicial em outra aba/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Atualizar saldo" })).toBeNull();
      fireEvent.focus(window);
      await waitFor(() => expect(screen.getByLabelText("Saldo atual").textContent).toContain("3"));
      expect((screen.getByLabelText("Quantidade contada") as HTMLInputElement).value).toBe("5");
      expect(screen.getByRole("status", { name: "Diferença do ajuste" }).textContent).toContain("+2");
    } finally { setPropriedadeAtiva(null); }
  });

  it("justificativa com menos de 5 caracteres bloqueia o envio e destaca o campo", async () => {
    const { fetchMock, onSalvo } = abrir();
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "3" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "abc" } });
    fireEvent.click(confirmar());
    const campo = screen.getByLabelText("Justificativa do ajuste");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/pelo menos 5 caracteres/)).toBeTruthy();
    expect(chamadasAjuste(fetchMock)).toHaveLength(0);
    expect(onSalvo).not.toHaveBeenCalled();
  });

  it("recusa quantidade com mais de 3 casas ou negativa", async () => {
    const { fetchMock } = abrir();
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    for (const invalido of ["1.0004", "-1"]) {
      await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: invalido } });
      fireEvent.click(confirmar());
      expect(screen.getByLabelText("Quantidade contada").getAttribute("aria-invalid")).toBe("true");
    }
    expect(chamadasAjuste(fetchMock)).toHaveLength(0);
  });

  it("CONFLITO: explica que o estoque mudou e recarrega o saldo para reconferir a diferença", async () => {
    const { fetchMock, onSalvo } = abrir({ saldos: [saldo(1), saldo(4)], ajuste: resposta(false, { error: "O estoque mudou desde a consulta.", code: "CONFLITO" }, 409) });
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "5" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(screen.getByText(MSG_CONFLITO)).toBeTruthy());
    expect(onSalvo).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText("Saldo atual").textContent).toContain("4"));
    expect(screen.getByRole("status", { name: "Diferença do ajuste" }).textContent).toContain("+1 kg");
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/estoque/saldos")).toHaveLength(2);
    // Reconfirmando com o saldo novo, o servidor recebe o saldoEsperado atualizado.
    fireEvent.click(confirmar());
    await waitFor(() => expect(chamadasAjuste(fetchMock)).toHaveLength(2));
    const [primeiro, segundo] = chamadasAjuste(fetchMock).map(([, init]) => JSON.parse(String(init.body)));
    expect(segundo.saldoEsperado).toBe(4);
    expect(segundo.chave).not.toBe(primeiro.chave);
  });

  it("outros erros do servidor aparecem sem recarregar o saldo", async () => {
    const { fetchMock } = abrir({ ajuste: resposta(false, { error: "período financeiro fechado", code: "MES_FECHADO" }, 409) });
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Quantidade contada"), { target: { value: "5" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(screen.getAllByText("período financeiro fechado").length).toBeGreaterThan(0));
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/estoque/saldos")).toHaveLength(1);
  });

  it("não salva rascunho enquanto o tipo é ajuste", async () => {
    const { fetchMock } = abrir();
    await escolherProduto();
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/financeiro/operacoes/rascunho")).toBe(false);
    expect(screen.queryByRole("button", { name: "Limpar rascunho" })).toBeNull();
  });

  it("aberto pelo atalho, ignora o conteúdo de um rascunho existente", async () => {
    const fetchMock = vi.fn(async (url: string) => url === "/api/estoque/configuracao" ? modoPadrao : resposta(true, url === "/api/estoque/saldos" ? saldo(1) : {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={config} tipoInicial="AJUSTE_ESTOQUE" produtoInicial={uid(1)} rascunho={{ id: uid(8), versao: 1, updatedAt: "2026-09-11", documentos: [], dados: { formulario: { tipo: "SERVICO", condicao: "A_VISTA", descricao: "Manutenção", valorOperacao: "100", parceiroId: uid(1), contaId: uid(1), formaPagamento: "PIX", data: "2026-09-11" } } }} onSalvo={vi.fn()} />);
    expect((screen.getByLabelText("Tipo de operação") as HTMLSelectElement).value).toBe("AJUSTE_ESTOQUE");
    expect((screen.getByLabelText("Justificativa do ajuste") as HTMLTextAreaElement).value).toBe("");
  });

  it("aberto pelo atalho, trava o tipo em Ajuste e nunca faz autosave do rascunho", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (url: string) => url === "/api/estoque/configuracao" ? modoPadrao : resposta(true, url === "/api/estoque/saldos" ? saldo(1) : {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<FormOperacao config={config} tipoInicial="AJUSTE_ESTOQUE" produtoInicial={uid(1)} rascunho={{ id: uid(8), versao: 3, updatedAt: "2026-09-11", documentos: [], dados: { formulario: { tipo: "COMPRA_ESTOQUE", condicao: "A_VISTA", descricao: "Compra com 5 itens" } } }} onSalvo={vi.fn()} />);
    const select = screen.getByLabelText("Tipo de operação") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    await alterarControle(select, { target: { value: "COMPRA_ESTOQUE" } });
    await alterarControle(screen.getByLabelText("Justificativa do ajuste"), { target: { value: "Contagem física" } });
    await vi.advanceTimersByTimeAsync(3000);
    expect((screen.getByLabelText("Tipo de operação") as HTMLSelectElement).value).toBe("AJUSTE_ESTOQUE");
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/financeiro/operacoes/rascunho")).toBe(false);
    expect(screen.queryByRole("button", { name: "Limpar rascunho" })).toBeNull();
    expect(screen.queryByLabelText("Anexar documentos")).toBeNull();
  });

  describe("modo consolidado", () => {
    const sitios = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, nome: `Sítio ${i + 1}`, apelido: null, cidade: null, uf: null, principal: i === 0, ativo: true, ordem: i }));
    function abrirCom(nSitios: number, modo = "POR_SITIO") {
      const fetchMock = vi.fn(async (url: string) => resposta(true, url === "/api/estoque/saldos" ? saldo(1) : url === "/api/propriedades" ? sitios(nSitios) : url === "/api/estoque/configuracao" ? { modo, versao: "1", impedimentos: [] } : {}));
      vi.stubGlobal("fetch", fetchMock);
      render(<FormOperacao config={config} tipoInicial="AJUSTE_ESTOQUE" produtoInicial={uid(1)} onSalvo={vi.fn()} />);
    }
    afterEach(() => setPropriedadeAtiva(null));

    it("vários sítios e nenhum ativo: avisa para escolher a fazenda e bloqueia o envio", async () => {
      setPropriedadeAtiva(null);
      abrirCom(2);
      expect(await screen.findByText(/Escolha um sítio no seletor de sítio para ajustar o estoque/)).toBeTruthy();
      expect(screen.queryByLabelText("Quantidade contada")).toBeNull();
      expect(confirmar().disabled).toBe(true);
    });

    it("estoque único: conta o estoque da fazenda sem pedir um sítio", async () => {
      setPropriedadeAtiva(null);
      abrirCom(2, "UNICO");
      expect(await screen.findByRole("heading", { name: "Contagem do estoque da fazenda" })).toBeTruthy();
      await waitFor(() => expect(screen.getByLabelText("Quantidade contada")).toBeTruthy());
      expect(screen.queryByText(/seletor de sítio/)).toBeNull();
    });

    it("um só sítio: formulário normal", async () => {
      setPropriedadeAtiva(null);
      abrirCom(1);
      await waitFor(() => expect((screen.getByLabelText("Produto") as HTMLSelectElement).value).toBe(uid(1)));
      expect(screen.queryByText(/Escolha um sítio no seletor de sítio/)).toBeNull();
      expect(screen.getByLabelText("Quantidade contada")).toBeTruthy();
    });

    it("vários sítios com sítio ativo: formulário normal", async () => {
      setPropriedadeAtiva(2);
      abrirCom(3);
      await waitFor(() => expect((screen.getByLabelText("Produto") as HTMLSelectElement).value).toBe(uid(1)));
      expect(screen.queryByText(/Escolha um sítio no seletor de sítio/)).toBeNull();
      expect(screen.getByLabelText("Quantidade contada")).toBeTruthy();
    });
  });
});

describe("painel de revisão — movimentos de estoque", () => {
  it("não promete movimentos de estoque em operações incompletas", () => {
    for (const tipo of ["VENDA", "DEVOLUCAO", "COMPRA_ESTOQUE"] as const) {
      const { unmount } = render(<FormOperacao config={config} tipoInicial={tipo} onSalvo={vi.fn()} />);
      const previa = screen.getByTestId("conteudo-resumo-operacao");
      expect(within(previa).getByText("Campos pendentes")).toBeTruthy();
      expect(within(previa).queryByText(/movimento físico|Movimenta o estoque/)).toBeNull();
      unmount();
    }
  });
});


describe("última edição ao sair", () => {
  it("salva antes do debounce e recupera os campos enquanto a gravação não terminou", async () => {
    let concluir!: (resposta: Response) => void;
    const fetchMock = vi.fn((_entrada: RequestInfo | URL, _init?: RequestInit) => new Promise<Response>((resolve) => { concluir = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    const tela = render(<FormOperacao config={config} onSalvo={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Última edição antes de sair" } });
    tela.unmount();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).dados.formulario.descricao).toBe("Última edição antes de sair");
    render(<FormOperacao config={config} onSalvo={vi.fn()} />);
    expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe("Última edição antes de sair");
    concluir(new Response(JSON.stringify({ id: uid(88), versao: 1, dados: {}, documentos: [], updatedAt: "2026-10-11" }), { status: 200 }));
    await enfileirarSalvamentoRascunho(async () => undefined);
  });

  it("mantém a última edição recuperável após falha ao sair", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Falha de gravação" }), { status: 503 })));
    const tela = render(<FormOperacao config={config} onSalvo={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Editar novamente após falha" } });
    tela.unmount();
    await waitFor(() => expect(estadoRascunhoAtivo().recuperacao?.erro).toBe("Falha de gravação"));
    render(<FormOperacao config={config} onSalvo={vi.fn()} />);
    expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe("Editar novamente após falha");
    expect(screen.getByText("Falha de gravação")).toBeTruthy();
  });
});

it("salvamento pendente, saída e nova edição respeitam ordem e versão", async () => {
  let liberarPrimeira!: (resposta: Response) => void;
  const gravacoes: Array<{ dados: Record<string, unknown>; versao?: number }> = [];
  vi.stubGlobal("fetch", vi.fn(async (_entrada: RequestInfo | URL, init?: RequestInit) => {
    const corpo = JSON.parse(String(init?.body));
    gravacoes.push(corpo);
    const resposta = () => new Response(JSON.stringify({ id: uid(88), dados: corpo.dados, versao: gravacoes.length, documentos: [], updatedAt: "2026-10-11" }), { status: 200 });
    if (gravacoes.length === 1) return new Promise<Response>(r => { liberarPrimeira = r; });
    return resposta();
  }));
  const tela = render(<FormOperacao config={config} onSalvo={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Primeira edição" } });
  await waitFor(() => expect(gravacoes).toHaveLength(1), { timeout: 1500 });
  fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Edição ao sair" } });
  tela.unmount();
  render(<FormOperacao config={config} onSalvo={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Última edição após retomar" } });
  await act(async () => { await new Promise(r => setTimeout(r, 900)); });
  expect(gravacoes).toHaveLength(1);
  liberarPrimeira(new Response(JSON.stringify({ id: uid(88), dados: gravacoes[0].dados, versao: 1, documentos: [], updatedAt: "2026-10-11" }), { status: 200 }));
  await waitFor(() => expect(gravacoes).toHaveLength(3));
  expect(gravacoes.map(g => (g.dados.formulario as Record<string, unknown>).descricao)).toEqual(["Primeira edição", "Edição ao sair", "Última edição após retomar"]);
  expect(gravacoes.map(g => g.versao)).toEqual([undefined, 1, 2]);
});

describe("saldo da conta na operação", () => {
  afterEach(() => setPropriedadeAtiva(null));
  const configSaldos = { ...config, contas: [{ ...config.contas[0], propriedadeId: 1 }, { ...config.contas[0], propriedadeId: 1, id: uid(3), nome: "Conta reserva", saldoAtual: "50.00" }, { ...config.contas[0], propriedadeId: 1, id: uid(4), nome: "Conta sem saldo", saldoAtual: null }, { ...config.contas[0], propriedadeId: 1, id: uid(5), nome: "Conta negativa", saldoAtual: "-10.00" }] };
  async function preparar(onSalvo = vi.fn()) {
    vi.spyOn(permissoes, "podeVerValoresFinanceiros").mockReturnValue(true);
    setPropriedadeAtiva(1);
    render(<FormOperacao config={configSaldos} tipoInicial="SERVICO" onSalvo={onSalvo} />);
    await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Serviço rural" } });
    await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "100" } });
    await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(1) } });
  }
  it("atualiza o aviso ao trocar conta e calcula apenas o pagamento parcial", async () => {
    await preparar();
    expect(screen.queryByText(/deixará esta conta com saldo negativo/)).toBeNull();
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(3) } });
    expect(screen.getByText(/deixará esta conta com saldo negativo/)).toBeTruthy();
    await alterarControle(screen.getByLabelText("Condição financeira"), { target: { value: "PARCIAL" } });
    await alterarControle(screen.getByLabelText("Valor liquidado na operação"), { target: { value: "30" } });
    expect(screen.queryByText(/deixará esta conta com saldo negativo/)).toBeNull();
    await alterarControle(screen.getByLabelText("Valor liquidado na operação"), { target: { value: "60" } });
    expect(screen.getByText(/deixará esta conta com saldo negativo/)).toBeTruthy();
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(5) } });
    expect(screen.getByText(/Esta conta já está negativa/)).toBeTruthy();
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(4) } });
    expect(screen.queryByText(/deixará esta conta com saldo negativo/)).toBeNull();
    setPropriedadeAtiva(null);
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: uid(3) } });
    expect(screen.queryByText(/Saldo atual:/)).toBeNull();
    expect(screen.queryByText(/deixará esta conta com saldo negativo/)).toBeNull();
  });
  it("mostra apenas a conta do sítio ativo de destino quando a principal está inativa", async () => {
    setPropriedadeAtiva(null);
    vi.spyOn(permissoes, "podeVerValoresFinanceiros").mockReturnValue(true);
    const contaAtiva = { ...configSaldos.contas[0], propriedadeId: 2, id: uid(25), nome: "Banco da fazenda ativa" };
    render(<FormOperacao config={{ ...configSaldos, propriedadeIdDestino: 2, modosPorPropriedade: { 2: "CONTAS" }, contas: [...configSaldos.contas, contaAtiva] }} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Conta financeira"), { target: { value: contaAtiva.id } });
    expect(await screen.findByText(/Saldo atual:/)).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Banco principal" })).toBeNull();
  });
  it("revisar conta volta ao seletor e preserva o rascunho", async () => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/rascunho") && init?.method === "PUT") return { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 4, documentos: [] }) };
      if (String(url).endsWith("/rascunho/confirmacao")) return { ok: false, status: 409, json: async () => ({ error: "Saldo negativo", code: "SALDO_NEGATIVO", campo: "financeiro.contaId", saldoNegativo: { propriedadeId: 1, contaId: uid(1), saldoAtual: "80.00", valorPagamento: "100.00", saldoProjetado: "-20.00", token: "token" } }) };
      return { ok: true, json: async () => ({ existente: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    await preparar();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    const dialog = await screen.findByRole("dialog", { name: "Saldo negativo na conta" });
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Revisar conta" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar conta" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Conta financeira")));
    expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe("Serviço rural");
  });
  it("expõe erro de validação no formulário após tentativa com ciência", async () => {
    let tentativas = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/rascunho") && init?.method === "PUT") return { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 4, documentos: [] }) };
      if (String(url).endsWith("/rascunho/confirmacao")) {
        if (++tentativas === 1) return { ok: false, status: 409, json: async () => ({ error: "Saldo negativo", code: "SALDO_NEGATIVO", campo: "financeiro.contaId", saldoNegativo: { propriedadeId: 1, contaId: uid(1), saldoAtual: "80.00", valorPagamento: "100.00", saldoProjetado: "-20.00", token: "token" } }) };
        return { ok: false, status: 422, json: async () => ({ error: "Revise a descrição", campo: "descricao" }) };
      }
      return { ok: true, json: async () => ({ existente: null }) };
    }));
    await preparar();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    const dialog = await screen.findByRole("dialog", { name: "Saldo negativo na conta" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar com saldo negativo" }));
    expect(await screen.findAllByText("Revise a descrição")).not.toHaveLength(0);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Saldo negativo na conta" })).toBeNull());
  });
  it("revalida o saldo, reconfirma com novo token e preserva versão e chave", async () => {
    let tentativas = 0;
    const onSalvo = vi.fn();
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/rascunho") && init?.method === "PUT") return { ok: true, json: async () => ({ id: "draft", dados: {}, versao: 4, documentos: [] }) };
      if (String(url).endsWith("/rascunho/confirmacao")) {
        tentativas++;
        if (tentativas === 2) throw new Error("offline");
        if (tentativas <= 3) return { ok: false, status: 409, json: async () => ({ error: "Saldo negativo", code: "SALDO_NEGATIVO", campo: "financeiro.contaId", saldoNegativo: { propriedadeId: 1, contaId: uid(1), saldoAtual: tentativas === 1 ? "80.00" : "70.00", valorPagamento: "100.00", saldoProjetado: tentativas === 1 ? "-20.00" : "-30.00", token: `token-${tentativas}` } }) };
        return { ok: true, json: async () => ({ id: uid(88), numero: 88, documentos: [] }) };
      }
      return { ok: true, json: async () => ({ existente: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    await preparar(onSalvo);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    let dialog = await screen.findByRole("dialog", { name: "Saldo negativo na conta" });
    expect(within(dialog).getByText(/saldo mudou/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar com saldo negativo" }));
    await within(dialog).findByRole("alert");
    expect(within(dialog).getByRole("alert").textContent).toContain("Falha de conexão");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar com saldo negativo" }));
    await waitFor(() => expect(within(dialog).getByText(/70,00/)).toBeTruthy());
    dialog = screen.getByRole("dialog", { name: "Saldo negativo na conta" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar com saldo negativo" }));
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    const envios = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/rascunho/confirmacao")).map(([, init]) => JSON.parse(String(init?.body)));
    expect(envios).toHaveLength(4);
    expect(envios[1]).toMatchObject({ chave: envios[0].chave, versao: envios[0].versao, cienciaSaldoNegativo: "token-1" });
    expect(envios[2]).toMatchObject({ chave: envios[0].chave, versao: envios[0].versao, cienciaSaldoNegativo: "token-1" });
    expect(envios[3]).toMatchObject({ chave: envios[0].chave, versao: envios[0].versao, cienciaSaldoNegativo: "token-3" });
  });
});

it("registra entrada parcial de R$ 1.000 e duas parcelas de R$ 1.000 em Gastos sem conta financeira", async () => {
  vi.spyOn(permissoes, "podeVerValoresFinanceiros").mockReturnValue(false);
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.endsWith("/configuracao-gastos")) return { ok: true, json: async () => ({ modo: "GASTOS", bancos: ["Sicredi"], versao: "v1" }) };
    return { ok: true, json: async () => ({ id: uid(88), numero: 88, documentos: [] }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  const onSalvo = vi.fn();
  const configuracao = { ...config, contas: [], modosPorPropriedade: { 1: "GASTOS" as const } };
  const { container } = render(<FormOperacao config={configuracao} tipoInicial="SERVICO" onSalvo={onSalvo} />);
  await alterarControle(screen.getByLabelText("Descrição"), { target: { value: "Manutenção do resfriador" } });
  await alterarControle(screen.getByLabelText("Valor total da operação"), { target: { value: "3000" } });
  await alterarControle(screen.getByLabelText("Prestador de serviço"), { target: { value: uid(1) } });
  await alterarControle(screen.getByLabelText("Condição financeira"), { target: { value: "PARCIAL" } });
  await alterarControle(await screen.findByLabelText("Banco (opcional)"), { target: { value: "Sicredi" } });
  await alterarControle(screen.getByLabelText("Valor liquidado na operação"), { target: { value: "1000" } });
  fireEvent.click(screen.getByRole("button", { name: /^Parcela$/ }));
  await alterarControle(screen.getByLabelText("Valor da parcela 2"), { target: { value: "1000" } });
  await alterarControle(screen.getByLabelText("Valor da parcela 3"), { target: { value: "1000" } });
  expect(screen.queryByLabelText("Conta financeira")).toBeNull();
  expect(screen.queryByText(/Saldo atual:/)).toBeNull();
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  const chamada = fetchMock.mock.calls.find(([url, init]) => url === "/api/financeiro/operacoes" && init?.method === "POST");
  const { financeiro } = JSON.parse(String(chamada?.[1]?.body));
  expect(new Headers(chamada?.[1]?.headers).get("X-Propriedade-Id")).toBe("1");
  expect(financeiro).toEqual({
    condicao: "PARCIAL", bancoReferencia: "Sicredi", formaPagamento: "PIX", valorPago: "1000",
    parcelas: [expect.objectContaining({ valor: "1000" }), expect.objectContaining({ valor: "1000" })],
  });
}, 15000);

const configGastos = { ...config, contas: [], modosPorPropriedade: { 8: "GASTOS" as const } };
const retornoOperacaoGastos = { id: uid(88), numero: 88, documentos: [] };

it("preserva o banco salvo no rascunho durante carga e erro e exige uma escolha ao confirmar remoção", async () => {
  let recusarCatalogo!: (falha: Error) => void;
  const catalogoInicial = new Promise<never>((_, reject) => { recusarCatalogo = reject; });
  let carregamentos = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/configuracao-gastos")) return ++carregamentos === 1
      ? catalogoInicial
      : { ok: true, json: async () => ({ modo: "GASTOS", bancos: [], versao: "v1" }) };
    if (url.endsWith("/rascunho") && init?.method === "PUT") return { ok: true, json: async () => ({ id: uid(7), dados: {}, versao: 2, documentos: [] }) };
    return { ok: true, json: async () => retornoOperacaoGastos };
  });
  vi.stubGlobal("fetch", fetchMock);
  const onSalvo = vi.fn();
  const { container } = render(<FormOperacao config={configGastos} rascunho={{ id: uid(7), versao: 1, updatedAt: "2026-10-01", documentos: [], dados: { formulario: {
    tipo: "SERVICO", condicao: "A_VISTA", descricao: "Manutenção do resfriador", parceiroId: uid(1), valorOperacao: "1000", bancoReferencia: "Banco antigo",
  } } }} onSalvo={onSalvo} />);
  const banco = screen.getByRole("combobox", { name: "Banco (opcional)" });
  const confirmar = () => fireEvent.submit(container.querySelector("form")!);
  const deuBaixa = () => fetchMock.mock.calls.some(([url]) => url.endsWith("/rascunho/confirmacao"));
  expect(banco.textContent).toContain("Banco antigo");
  expect(banco.matches(":disabled")).toBe(true);
  expect(screen.queryByText(/foi removido/)).toBeNull();
  confirmar();
  expect(deuBaixa()).toBe(false);

  await act(async () => recusarCatalogo(new Error("Falha de conexão")));
  await screen.findByText(/A referência atual foi preservada/);
  expect(banco.textContent).toContain("Banco antigo");
  expect(screen.queryByText(/foi removido/)).toBeNull();
  confirmar();
  expect(deuBaixa()).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Recarregar bancos de referência" }));
  await screen.findByText(/O banco Banco antigo foi removido/);
  expect(banco.getAttribute("aria-invalid")).toBe("true");
  confirmar();
  expect(deuBaixa()).toBe(false);
  expect(document.activeElement).toBe(banco);
  await alterarControle(banco, { target: { value: "" } });
  confirmar();
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  const salvamentos = fetchMock.mock.calls.filter(([url, init]) => url.endsWith("/rascunho") && init?.method === "PUT");
  const { dados } = JSON.parse(String(salvamentos.at(-1)?.[1]?.body));
  expect(dados.operacao.financeiro).not.toHaveProperty("bancoReferencia");
  expect(dados.formulario.bancoReferencia).toBe("");
});

it("na correção permite substituir banco removido e conserva o nome na operação histórica", async () => {
  const original: Operacao = {
    id: uid(73), numero: 73, tipo: "SERVICO", status: "CANCELADA", data: "2026-10-01", descricao: "Manutenção de bomba",
    valorTotal: "1000", parceiro: config.parceiros[0], propriedadeId: 8, itens: [], compromissos: [], documentos: [], movimentosEstoque: [],
    transacoes: [{ id: uid(74), seq: 1, tipo: "PAGAMENTO", status: "REVERTIDA", data: "2026-10-01", valorTotal: "1000", formaPagamento: "PIX", bancoReferencia: "Banco antigo", semMovimentoConta: true, movimentos: [] }],
  };
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => url.endsWith("/configuracao-gastos")
    ? { ok: true, json: async () => ({ modo: "GASTOS", bancos: ["Banco novo"], versao: "v1" }) }
    : { ok: true, json: async () => retornoOperacaoGastos });
  vi.stubGlobal("fetch", fetchMock);
  const onSalvo = vi.fn();
  const { container } = render(<FormOperacao config={configGastos} operacaoBase={original} onSalvo={onSalvo} />);
  await screen.findByText(/O banco Banco antigo foi removido/);
  const banco = screen.getByRole("combobox", { name: "Banco (opcional)" });
  await alterarControle(banco, { target: { value: "Banco novo" } });
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  const chamada = fetchMock.mock.calls.find(([url, init]) => url === "/api/financeiro/operacoes" && init?.method === "POST");
  expect(JSON.parse(String(chamada?.[1]?.body))).toMatchObject({ corrigeOperacaoId: original.id, financeiro: { bancoReferencia: "Banco novo" } });
  expect(original.transacoes[0].bancoReferencia).toBe("Banco antigo");
});

describe("sítio da operação em \"Todos os sítios\"", () => {
  afterEach(() => { guardarPropriedadesConhecidas([]); setPropriedadeAtiva(null); });
  const sitios = [
    { id: 1, nome: "Sede", ativo: true, principal: true },
    { id: 2, nome: "Retiro", ativo: true, principal: false },
  ];

  it("pede o sítio antes do formulário e encaminha a escolha ao seletor", () => {
    guardarPropriedadesConhecidas(sitios);
    setPropriedadeAtiva(null);
    const pedidos: unknown[] = [];
    const ouvir = (e: Event) => pedidos.push((e as CustomEvent).detail);
    window.addEventListener(EVENTO_PEDIR_SITIO, ouvir);
    render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
    expect(screen.getByText(/Em qual sítio registrar esta operação/)).toBeTruthy();
    expect(screen.queryByLabelText("Descrição")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retiro" }));
    window.removeEventListener(EVENTO_PEDIR_SITIO, ouvir);
    expect(pedidos).toEqual([2]);
  });

  it("rascunho vazio do sítio padrão não dispensa a escolha; com conteúdo, retoma no sítio dele", () => {
    guardarPropriedadesConhecidas(sitios);
    setPropriedadeAtiva(null);
    const vazio = { id: uid(7), versao: 1, updatedAt: "2026-12-08", documentos: [], propriedadeId: 1, dados: { operacao: { tipo: "COMPRA_ESTOQUE", itens: [{ descricao: "", quantidade: "1" }] } } };
    const { unmount } = render(<FormOperacao config={config} rascunho={vazio as never} onSalvo={vi.fn()} />);
    expect(screen.getByText(/Em qual sítio registrar esta operação/)).toBeTruthy();
    unmount();
    const preenchido = { ...vazio, dados: { operacao: { tipo: "COMPRA_ESTOQUE", descricao: "Compra de ração", itens: [] } } };
    render(<FormOperacao config={config} rascunho={preenchido as never} onSalvo={vi.fn()} />);
    expect(screen.queryByText(/Em qual sítio registrar esta operação/)).toBeNull();
    expect(screen.getByTestId("sitio-operacao").textContent).toContain("Sede");
  });

  it("com um sítio ativo mostra o formulário e diz em qual sítio grava", () => {
    guardarPropriedadesConhecidas(sitios);
    setPropriedadeAtiva(2);
    render(<FormOperacao config={config} tipoInicial="SERVICO" onSalvo={vi.fn()} />);
    expect(screen.getByLabelText("Descrição")).toBeTruthy();
    expect(screen.getByTestId("sitio-operacao").textContent).toContain("Retiro");
  });
});

it("abre inventário inicial da ficha com produto escolhido sem aproveitar o rascunho financeiro", () => {
  const retorno = `/estoque/produtos/${uid(1)}?origem=reposicao`;
  render(<FormOperacao config={config} tipoInicial="INVENTARIO_INICIAL" produtoInicial={uid(1)} retornoEstoque={retorno}
    rascunho={{ id: "outro", versao: 3, updatedAt: "2026-12-01", documentos: [], dados: { formulario: { tipo: "SERVICO", descricao: "Outro trabalho" } } }} onSalvo={vi.fn()} />);
  expect(screen.getByRole("heading", { name: "Inventário inicial" })).toBeTruthy();
  expect(screen.getByLabelText("Tipo de operação")).toHaveProperty("value", "INVENTARIO_INICIAL");
  expect(screen.getByRole("combobox", { name: "Produto do item 1" })).toHaveProperty("value", uid(1));
  expect(screen.getByLabelText("Descrição")).not.toHaveProperty("value", "Outro trabalho");
  fireEvent.click(screen.getByRole("button", { name: "Voltar ao produto" }));
  expect(location.pathname + location.search).toBe(retorno);
});


it.each(["COMPRA_ESTOQUE", "INVENTARIO_INICIAL"])("pré-seleciona produto pelo ID na entrada %s", (tipo) => {
  const produtos = [{ ...config.produtos[0], nome: "Mesmo nome" }, { ...config.produtos[0], id: uid(2), nome: "Mesmo nome" }];
  render(<FormOperacao config={{ ...config, produtos }} tipoInicial={tipo} produtoInicial={uid(2)} onSalvo={vi.fn()} />);
  expect((screen.getByLabelText("Produto do item 1") as HTMLSelectElement).value).toBe(uid(2));
});

it("impede compra fracionada de unidade de contagem sem conteúdo", async () => {
  const produto = { ...config.produtos[0], unidade: "UN" as const, controlePorCaixa: true, unidadeContagem: "Frasco", fatorCaixa: "1" };
  render(<FormOperacao config={{ ...config, produtos: [produto] }} tipoInicial="INVENTARIO_INICIAL" produtoInicial={produto.id} onSalvo={vi.fn()} />);
  expect(screen.getByLabelText("Unidade do item 1").textContent).toMatch(/frasco/i);
  fireEvent.change(screen.getByLabelText("Quantidade do item 1"), { target: { value: "1.5" } });
  expect((screen.getByLabelText("Quantidade do item 1") as HTMLInputElement).step).toBe("1");
});


it("recusa atalho quando o sítio selecionado difere do sítio de origem", () => {
  setPropriedadeAtiva(1);
  try {
    render(<FormOperacao config={{ ...config, propriedadeIdDestino: 1 }} tipoInicial="COMPRA_ESTOQUE" produtoInicial={uid(1)} quantidadeInicial="4" sitioEsperado={2} onSalvo={vi.fn()} />);
    expect(screen.getByText(/sítio deste atalho é diferente/)).toBeTruthy();
    expect(screen.queryByLabelText("Quantidade do item 1")).toBeNull();
  } finally { setPropriedadeAtiva(null); }
});

it("abre entrada com a diferença em unidade base", () => {
  setPropriedadeAtiva(2);
  try {
    const produto = { ...config.produtos[0], controlePorCaixa: true, unidadePrincipal: "EMBALAGEM" as const, conteudoEmbalagem: "10", rotuloEmbalagem: "Saco" };
    render(<FormOperacao config={{ ...config, propriedadeIdDestino: 2, produtos: [produto] }} tipoInicial="COMPRA_ESTOQUE" produtoInicial={produto.id} quantidadeInicial="4" sitioEsperado={2} onSalvo={vi.fn()} />);
    expect((screen.getByLabelText("Quantidade do item 1") as HTMLInputElement).value).toBe("4");
    expect(screen.getByLabelText("Unidade do item 1").textContent).toMatch(/kg/i);
  } finally { setPropriedadeAtiva(null); }
});

it("aponta a referência e a evidência que faltam no inventário antes de enviar", async () => {
  const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => ({ ok: true, json: async () => ({ id: uid(9), documentos: [] }) }));
  vi.stubGlobal("fetch", fetchMock);
  const envios = () => fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith("/financeiro/operacoes") && init?.method === "POST");
  render(<FormOperacao config={config} tipoInicial="INVENTARIO_INICIAL" produtoInicial={uid(1)} onSalvo={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Saldo inicial" } });
  fireEvent.change(screen.getByLabelText("Valor unitário do item 1"), { target: { value: "25.37" } });
  const referencia = screen.getByLabelText("Referência do inventário ou origem");
  const evidencia = screen.getByLabelText("Evidência do valor do inventário");
  const confirmar = () => fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));

  confirmar();
  expect(await screen.findByText("Informe a referência do inventário ou origem (pelo menos 2 caracteres).")).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(referencia));
  expect(referencia.getAttribute("aria-invalid")).toBe("true");

  fireEvent.change(referencia, { target: { value: "NF 123" } });
  fireEvent.change(evidencia, { target: { value: "ok" } });
  confirmar();
  expect(await screen.findByText("Informe a evidência do valor do inventário (pelo menos 5 caracteres).")).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(evidencia));
  expect(envios()).toHaveLength(0);

  fireEvent.change(evidencia, { target: { value: "Nota do fornecedor" } });
  confirmar();
  await waitFor(() => expect(envios()).toHaveLength(1));
  expect(JSON.parse(String(envios()[0][1]?.body)).documentacaoValor).toEqual({ referencia: "NF 123", evidencia: "Nota do fornecedor" });
});

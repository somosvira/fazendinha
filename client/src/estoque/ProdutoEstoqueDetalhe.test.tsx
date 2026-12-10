// @vitest-environment jsdom
import { alterarControle } from "../lib/controles.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ProdutoEstoqueDetalhe } from "./ProdutoEstoqueDetalhe";
import { obterConfiguracaoEstoque, obterProdutoEstoque, editarProduto, listarCentrosCusto, listarLotesProduto, listarMovimentosProduto, listarProdutos, renomearLoteProduto } from "./api";
import { getUsuario } from "../lib/auth";
import { setPropriedadeAtiva } from "../propriedadeScope";
vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), obterConfiguracaoEstoque: vi.fn(), obterProdutoEstoque: vi.fn(), editarProduto: vi.fn(), listarProdutos: vi.fn(), listarCentrosCusto: vi.fn().mockResolvedValue([]), listarLotesProduto: vi.fn(), listarMovimentosProduto: vi.fn(), renomearLoteProduto: vi.fn() }));
vi.mock("../api/propriedades", () => ({ listarPropriedades: vi.fn().mockResolvedValue([{ id: 1, nome: "Fazenda Rio Novo", ativo: true }, { id: 2, nome: "Sítio Novo", ativo: true }]) }));
vi.mock("../lib/auth", async (original) => ({ ...(await original<typeof import("../lib/auth")>()), getUsuario: vi.fn() }));
vi.mock("../financeiro/FormProduto", async (original) => ({ ...(await original<typeof import("../financeiro/FormProduto")>()), FormProduto: ({ somenteLeitura }: { somenteLeitura?: boolean }) => <div role="dialog" aria-label="Cadastro do produto">{somenteLeitura ? "Cadastro somente leitura" : "Cadastro editável"}</div> }));
vi.mock("./PartidasProduto", () => ({ PartidasProduto: () => <p>Controle avançado</p> }));
const produto = { id: "p", nome: "Ração", unidade: "KG" as const, rastrearPartidas: true, saldo: "25", custoMedio: null, valor: null, propriedadeId: null, totalLotes: 1, lotesComSaldo: 1 };
const lote = { id: "l", nome: "Vence dezembro", codigo: "AUTO", validade: "2026-12-31", saldo: "25", origemRastreio: "INFORMADA" };
beforeEach(() => {
  history.replaceState(null, "", "/estoque/produtos/p");
  vi.clearAllMocks(); setPropriedadeAtiva(null); vi.mocked(getUsuario).mockReturnValue(null);
  vi.mocked(obterProdutoEstoque).mockResolvedValue(produto);
  vi.mocked(obterConfiguracaoEstoque).mockResolvedValue({ modo: "POR_SITIO", versao: "1", impedimentos: [] });
  vi.mocked(listarProdutos).mockResolvedValue([produto]);
  vi.mocked(listarCentrosCusto).mockResolvedValue([]);
  vi.mocked(listarLotesProduto).mockResolvedValue({ itens: [lote], total: 16, pagina: 1, porPagina: 15 });
  vi.mocked(listarMovimentosProduto).mockResolvedValue({ itens: [], total: 0 });
  vi.mocked(renomearLoteProduto).mockResolvedValue(lote);
});
afterEach(cleanup);
describe("ficha do produto", () => {
  it("encaminha o produto genético adotado sem material ao cadastro de vínculo", async () => {
    const pendente = { ...produto, usoGenetico: true, materialGeneticoId: null, produtoCatalogoId: "comercial" };
    vi.mocked(obterProdutoEstoque).mockResolvedValue(pendente);
    vi.mocked(listarProdutos).mockResolvedValue([pendente]);
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    fireEvent.click(await screen.findByRole("button", { name: "Vincular material do catálogo" }));
    expect(await screen.findByRole("dialog", { name: "Cadastro do produto" })).toBeTruthy();
  });
  it("produto adotado mostra a origem de cada campo e os princípios ativos; Restaurar envia null e recarrega", async () => {
    const adotado = { ...produto, nome: "Biomox da fazenda", apresentacao: "sachê 100 g", fabricante: { id: "f", nome: "Vetbrands", ativo: true }, classificacaoTecnica: null, produtoCatalogoId: "c1", nomeAlterado: true,
      origemCampos: { nome: "fazenda", apresentacao: "catalogo", fabricante: "fazenda", classificacaoTecnica: "catalogo" } as const,
      principiosAtivos: [{ id: "pa1", nome: "Amoxicilina", ordem: 1 }, { id: "pa2", nome: "Colistina", ordem: 2 }] };
    vi.mocked(obterProdutoEstoque).mockResolvedValueOnce(adotado as never);
    vi.mocked(editarProduto).mockResolvedValue(adotado as never);
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    const secao = await screen.findByRole("region", { name: "Cadastro" });
    expect(within(secao).getByText("Amoxicilina, Colistina")).toBeTruthy();
    expect(Array.from(secao.querySelectorAll("[data-origem]")).map((e) => e.getAttribute("data-origem"))).toEqual(["fazenda", "catalogo", "fazenda", "catalogo"]);
    fireEvent.click(within(secao).getByRole("button", { name: "Restaurar fabricante do catálogo" }));
    await waitFor(() => expect(editarProduto).toHaveBeenCalledWith("p", { fabricanteId: null }));
    await waitFor(() => expect(obterProdutoEstoque).toHaveBeenCalledTimes(2));
  });
  it("produto manual mostra o cadastro sem origem do catálogo", async () => {
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await screen.findByText("Saldo consolidado");
    const secao = await screen.findByRole("region", { name: "Cadastro" });
    expect(secao.querySelectorAll("[data-origem]").length).toBe(0);
    expect(within(secao).queryByText("Princípios ativos")).toBeNull();
  });
  it("permite restaurar do catálogo a apresentação que está só na embalagem estruturada", async () => {
    const adotado = {
      ...produto, apresentacao: "Frasco 250 mL", produtoCatalogoId: "c1",
      origemCampos: { nome: "catalogo", apresentacao: "catalogo", fabricante: "catalogo", classificacaoTecnica: "catalogo" } as const,
    };
    const local = { ...adotado, embalagemPropria: { conteudo: "500", unidadeConteudo: "ML" as const, rotulo: "Frasco" } };
    vi.mocked(obterProdutoEstoque).mockResolvedValueOnce(local).mockResolvedValueOnce(adotado);
    vi.mocked(editarProduto).mockResolvedValue(adotado);
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    expect(await screen.findByText("Frasco de 500 mL")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Restaurar apresentação do catálogo" }));
    await waitFor(() => expect(editarProduto).toHaveBeenCalledWith("p", { restaurarApresentacao: true }));
    expect(await screen.findByText("Frasco 250 mL")).toBeTruthy();
  });
  it("preserva nome após 403 e bloqueia renomeações concorrentes", async () => {
    let recusar!: (erro: Error) => void;
    vi.mocked(renomearLoteProduto).mockImplementationOnce(() => new Promise((_, reject) => { recusar = reject; }));
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await screen.findByText("Saldo consolidado");
    await screen.findByRole("table", { name: "Saldo por validade" });
    fireEvent.pointerDown(screen.getAllByRole("button", { name: "Ações do lote Vence dezembro" })[0], { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Renomear lote" }));
    const nome = screen.getByLabelText("Novo nome");
    fireEvent.change(nome, { target: { value: "Lote revisado" } });
    const form = nome.closest("form")!;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(renomearLoteProduto).toHaveBeenCalledTimes(1);
    await act(async () => { recusar(new Error("Acesso negado (403)")); });
    expect(nome).toHaveProperty("value", "Lote revisado");
    expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toContain("403");
    fireEvent.submit(form);
    await waitFor(() => expect(renomearLoteProduto).toHaveBeenCalledTimes(2));
  });
  it("monta o resumo consolidado sem criar estoque", async () => {
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await screen.findByText("Saldo consolidado");
    expect(document.querySelector(".estoque-ficha-saldo")?.textContent).toBe("25 kg");
    expect(screen.queryByText(/Custo médio:/)).toBeNull();
    expect(screen.queryByLabelText("Sítio da ficha")).toBeNull();
  });
  it("mostra o saldo e cada validade também na embalagem de contagem", async () => {
    const saco = { conteudoEmbalagem: "25", rotuloEmbalagem: "Saco", embalagem: { conteudo: "25", unidadeConteudo: "KG" as const, rotulo: "Saco" } };
    vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, ...saco, saldo: "37.5" });
    vi.mocked(listarLotesProduto).mockResolvedValue({ itens: [lote, { ...lote, id: "l2", nome: "Vence março", validade: "2027-03-31", saldo: "12.5" }], total: 2, pagina: 1, porPagina: 15 });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await screen.findByText("Saldo consolidado");
    expect(document.querySelector(".produto-ficha-equivalencia")?.textContent).toBe("saco de 25 kg");
    const tabela = within(await screen.findByRole("table", { name: "Saldo por validade" }));
    expect(tabela.getAllByText("equivalente a 1 saco de 25 kg").length).toBeGreaterThan(0);
  });

  it("pagina validades e abre as movimentações do Resumo filtradas pelo lote", async () => {
    render(<ProdutoEstoqueDetalhe produtoId="p" />); await screen.findByText("Saldo consolidado");
    await screen.findByRole("table", { name: "Saldo por validade" });
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() => expect(listarLotesProduto).toHaveBeenLastCalledWith("p", expect.objectContaining({ pagina: 2 })));
    fireEvent.pointerDown((await screen.findAllByRole("button", { name: "Ações do lote Vence dezembro" }))[0], { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ver movimentações" }));
    await waitFor(() => expect(listarMovimentosProduto).toHaveBeenCalledWith("p", expect.objectContaining({ partidaId: "l", pagina: 1 })));
    await screen.findByText("Nenhum movimento neste escopo.");
    expect(screen.queryByRole("tab")).toBeNull();
  });
  it("renomeia por ação explícita auditada", async () => {
    render(<ProdutoEstoqueDetalhe produtoId="p" />); await screen.findByText("Saldo consolidado");
    await screen.findByRole("table", { name: "Saldo por validade" });
    fireEvent.pointerDown(screen.getAllByRole("button", { name: "Ações do lote Vence dezembro" })[0], { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Renomear lote" }));
    await alterarControle(screen.getByLabelText("Novo nome"), { target: { value: "Lote dezembro" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nome" }));
    await waitFor(() => expect(renomearLoteProduto).toHaveBeenCalledWith("l", "Lote dezembro"));
  });
  it("mostra o breadcrumb e preserva origem e estado dos movimentos na tabela", async () => {
    vi.mocked(listarMovimentosProduto).mockResolvedValue({ total: 1, itens: [{ id: "mov", seq: 1, produtoId: "p", produto: "Ração", materialGeneticoId: null, centrosCusto: [], tipo: "SAIDA", origem: "PERDA", status: "REVERTIDO", reversaoDeId: null, data: "2026-10-01", quantidade: 2, custoUnitario: null, valorTotal: null, fornecedor: null, observacao: null, operacaoId: null, operacaoNumero: null, vinculo: null }] });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await screen.findByText("Saldo consolidado");
    expect(within(screen.getByRole("navigation", { name: "Navegação estrutural" })).getByRole("link", { name: "Estoque" }).getAttribute("href")).toBe("/estoque");
    const tabela = within(await screen.findByRole("table", { name: "Movimentações do produto" }));
    expect(tabela.getByText("Estornado")).toBeTruthy();
    expect(tabela.getByText("−2 kg")).toBeTruthy();
  });
  it("oferece nova tentativa quando a ficha falha", async () => {
    vi.mocked(obterProdutoEstoque).mockRejectedValueOnce(new Error("Não conseguimos carregar."));
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await screen.findByText("Saldo consolidado");
  });
  it("consulta sem ações e sem custos para acesso de pecuária", async () => {
    vi.mocked(getUsuario).mockReturnValue({ id: 1, nome: "Leitor", email: "leitor@fazenda.test", papel: "OPERADOR", abas: [], areas: ["pecuaria"], flags: [], status: "ATIVO", dono: false });
    render(<ProdutoEstoqueDetalhe produtoId="p" />); await screen.findByText("Saldo consolidado");
    expect(screen.queryByRole("button", { name: "Editar produto" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ajustar quantidade" })).toBeNull();
    await screen.findByRole("table", { name: "Saldo por validade" });
    expect(screen.queryByRole("button", { name: "Renomear lote" })).toBeNull();
  });
  it("as movimentações reúnem entradas com fornecedor e compra e buscam pela barra padrão", async () => {
    vi.mocked(listarMovimentosProduto).mockResolvedValue({ total: 1, itens: [{ id: "e", seq: 1, produtoId: "p", produto: "Ração", materialGeneticoId: null, centrosCusto: [], tipo: "ENTRADA", origem: "COMPRA", status: "CONFIRMADO", reversaoDeId: null, data: "2026-10-02", quantidade: 25, custoUnitario: 4, valorTotal: 100, fornecedor: "Cooperativa", observacao: null, operacaoId: "op", operacaoNumero: 5, vinculo: null }] });
    render(<ProdutoEstoqueDetalhe produtoId="p" />); await screen.findByText("Saldo consolidado");
    const tabela = within(await screen.findByRole("table", { name: "Movimentações do produto" }));
    expect(tabela.getAllByText("Cooperativa").length).toBeGreaterThan(0);
    expect(tabela.getAllByRole("link", { name: "Compra OP-0005" })[0].getAttribute("href")).toBe("/financeiro/operacoes/op");
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar movimento" }), { target: { value: "Coop" } });
    await waitFor(() => expect(listarMovimentosProduto).toHaveBeenLastCalledWith("p", expect.objectContaining({ q: "Coop", pagina: 1 })));
    expect(screen.getByRole("button", { name: /Filtros/ })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Filtrar histórico por sítio" })).toBeNull();
  });
  it("links antigos de movimentos e origens abrem o Resumo com as movimentações", async () => {
    history.replaceState(null, "", "/estoque/produtos/p?aba=origens");
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await screen.findByText("Nenhum movimento neste escopo.");
    expect(screen.queryByRole("tab")).toBeNull();
  });
  it("produto sem controle por validade mostra a ativação na seção Validades", async () => {
    setPropriedadeAtiva(1);
    vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, rastrearPartidas: false });
    render(<ProdutoEstoqueDetalhe produtoId="p" />); await screen.findByText(/Saldo em/);
    await screen.findByRole("heading", { name: "Validades" });
    expect(screen.getByText("Sem controle por validade")).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Saldo por validade" })).toBeNull();
    expect(screen.getByText("Controle avançado")).toBeTruthy();
  });
  it("resumo destaca o consumo dos últimos 30 dias e lista as movimentações na tabela padrão", async () => {
    const saida = { id: "s", seq: 2, produtoId: "p", produto: "Ração", materialGeneticoId: null, centrosCusto: [], tipo: "SAIDA" as const, origem: "NUTRICAO" as const, status: "CONFIRMADO" as const, reversaoDeId: null, data: "2026-12-01", quantidade: 15, custoUnitario: null, valorTotal: null, fornecedor: null, observacao: null, operacaoId: null, operacaoNumero: null, vinculo: null };
    vi.mocked(listarMovimentosProduto).mockResolvedValue({ total: 1, itens: [saida] });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    const consumo = within(await screen.findByLabelText("Consumo recente"));
    expect(await consumo.findByText("15 kg")).toBeTruthy();
    expect(consumo.getByText("50 dias")).toBeTruthy();
    expect(consumo.getByText("de estoque no ritmo atual")).toBeTruthy();
    const movimentos = within(await screen.findByRole("table", { name: "Movimentações do produto" }));
    expect(movimentos.getAllByText("−15 kg").length).toBeGreaterThan(0);
    expect(screen.queryByText("Última entrada")).toBeNull();
    expect(listarMovimentosProduto).toHaveBeenCalledWith("p", expect.objectContaining({ tipo: "SAIDA", porPagina: 100, de: expect.any(String) }));
    const validades = within(await screen.findByRole("table", { name: "Saldo por validade" }));
    expect(validades.getAllByText("31/12/2026").length).toBeGreaterThan(0);
    expect(validades.getAllByText("Vence dezembro").length).toBeGreaterThan(0);
  });
});

it("recebe lote do produto por link e consulta seus movimentos exatos", async () => {
  history.replaceState(null, "", "/estoque/produtos/p?partidaId=l");
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  await waitFor(() => expect(listarMovimentosProduto).toHaveBeenCalledWith("p", expect.objectContaining({ partidaId: "l" })));
  history.pushState(null, "", "/estoque/produtos/p?partidaId=outro"); fireEvent.popState(window);
  await waitFor(() => expect(listarMovimentosProduto).toHaveBeenLastCalledWith("p", expect.objectContaining({ partidaId: "outro" })));
});

it("consulta abre cadastro em somente leitura e conserva histórico e saldo", async () => {
  vi.mocked(getUsuario).mockReturnValue({ id: 1, nome: "Leitor", email: "leitor@fazenda.test", papel: "OPERADOR", abas: [], areas: ["pecuaria"], flags: [], status: "ATIVO", dono: false });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  await screen.findByText("Saldo consolidado");
  expect(screen.queryByRole("button", { name: "Editar produto" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Consultar cadastro" }));
  expect(await screen.findByText("Cadastro somente leitura")).toBeTruthy();
  expect(screen.queryByText("Cadastro editável")).toBeNull();
  expect(document.querySelector(".estoque-ficha-saldo")?.textContent).toBe("25 kg");
});

it("apresenta saldo da fazenda e filtra as movimentações pelo sítio da barra lateral, sem seletor próprio", async () => {
  setPropriedadeAtiva(1);
  vi.mocked(obterConfiguracaoEstoque).mockResolvedValue({ modo: "UNICO", versao: "2", impedimentos: [] });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  expect(await screen.findByRole("heading", { name: "Saldo da fazenda" })).toBeTruthy();
  expect(obterProdutoEstoque).toHaveBeenLastCalledWith("p", undefined);
  await waitFor(() => expect(listarMovimentosProduto).toHaveBeenCalledWith("p", expect.objectContaining({ propriedadeId: 1 })));
  expect(screen.queryByRole("combobox", { name: "Filtrar histórico por sítio" })).toBeNull();
  expect(obterProdutoEstoque).toHaveBeenLastCalledWith("p", undefined);
});

const operadorEstoque = { id: 1, nome: "Operador", email: "op@fazenda.test", papel: "OPERADOR", abas: [], areas: ["pecuaria"], flags: ["lancar"], status: "ATIVO", dono: false };

it("oferece baixa com o sítio resolvido pela ficha quando a barra lateral está consolidada", async () => {
  vi.mocked(getUsuario).mockReturnValue(operadorEstoque);
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, propriedadeId: 1, rastrearPartidas: false });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  fireEvent.click(await screen.findByRole("button", { name: "Dar baixa" }));
  const painel = await screen.findByRole("dialog", { name: "Dar baixa" });
  await waitFor(() => expect(within(painel).getByLabelText("Sítio de origem").textContent).toContain("Fazenda Rio Novo"));
  expect(obterProdutoEstoque).toHaveBeenCalledWith("p", 1);
});

it.each([
  { ativo: true, porSitio: [{ propriedadeId: 1, saldo: 5 }, { propriedadeId: 2, saldo: -10 }], disponivel: true },
  { ativo: false, porSitio: [{ propriedadeId: 1, saldo: 5 }], disponivel: false },
  { ativo: true, porSitio: [{ propriedadeId: 1, saldo: -5 }], disponivel: false },
])("usa o saldo por sítio para oferecer a baixa consolidada ($disponivel)", async ({ ativo, porSitio, disponivel }) => {
  vi.mocked(getUsuario).mockReturnValue(operadorEstoque);
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, saldo: "-5", ativo, porSitio });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  await screen.findByRole("heading", { name: "Saldo consolidado" });
  if (disponivel) expect(await screen.findByRole("button", { name: "Dar baixa" })).toBeTruthy();
  else expect(screen.queryByRole("button", { name: "Dar baixa" })).toBeNull();
});

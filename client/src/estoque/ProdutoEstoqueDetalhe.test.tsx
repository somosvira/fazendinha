// @vitest-environment jsdom
import { alterarControle } from "../lib/controles.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limparConsultasEstoque } from "./cacheConsulta";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ProdutoEstoqueDetalhe } from "./ProdutoEstoqueDetalhe";
import { obterConfiguracaoEstoque, obterProdutoEstoque, editarProduto, listarCentrosCusto, listarLotesProduto, listarMovimentosProduto, listarProdutos, renomearLoteProduto, registrarRetiradaCaixas, registrarBaixaEstoque, consultarValorizacao } from "./api";
import { getUsuario } from "../lib/auth";
import { setPropriedadeAtiva } from "../propriedadeScope";
import { listarPartidasNutricionais } from "../pecuaria/rebanho/nutricao/api";
vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), obterConfiguracaoEstoque: vi.fn(), obterProdutoEstoque: vi.fn(), editarProduto: vi.fn(), listarProdutos: vi.fn(), listarCentrosCusto: vi.fn().mockResolvedValue([]), listarLotesProduto: vi.fn(), listarMovimentosProduto: vi.fn(), renomearLoteProduto: vi.fn(), registrarRetiradaCaixas: vi.fn(), registrarBaixaEstoque: vi.fn(), consultarValorizacao: vi.fn() }));
vi.mock("../api/propriedades", () => ({ listarPropriedades: vi.fn().mockResolvedValue([{ id: 1, nome: "Fazenda Rio Novo", ativo: true }, { id: 2, nome: "Sítio Novo", ativo: true }]) }));
vi.mock("../lib/auth", async (original) => ({ ...(await original<typeof import("../lib/auth")>()), getUsuario: vi.fn() }));
vi.mock("../financeiro/FormProduto", async (original) => ({ ...(await original<typeof import("../financeiro/FormProduto")>()), FormProduto: ({ somenteLeitura, onRastreioMudou, onFechar, propriedadeId }: { somenteLeitura?: boolean; onRastreioMudou?: () => void; onFechar: () => void; propriedadeId?: number }) => <div role="dialog" aria-label="Cadastro do produto">{somenteLeitura ? "Cadastro somente leitura" : "Cadastro editável"}<span>Sítio: {propriedadeId ?? "consolidado"}</span><button onClick={onRastreioMudou}>Simular ativação</button><button onClick={onFechar}>Fechar cadastro</button></div> }));
vi.mock("../pecuaria/rebanho/nutricao/api", async (original) => ({ ...(await original<typeof import("../pecuaria/rebanho/nutricao/api")>()), listarPartidasNutricionais: vi.fn() }));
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
afterEach(() => { cleanup(); limparConsultasEstoque(); vi.unstubAllGlobals(); });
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
  it("oculta Validades quando o controle está desativado e mantém acesso à edição", async () => {
    setPropriedadeAtiva(1);
    vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, rastrearPartidas: false });
    render(<ProdutoEstoqueDetalhe produtoId="p" />); await screen.findByText(/Saldo em/);
    expect(screen.queryByRole("heading", { name: "Validades" })).toBeNull();
    expect(screen.queryByRole("table", { name: "Saldo por validade" })).toBeNull();
    expect(screen.queryByText("Controle avançado")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Editar produto" }));
    expect(await screen.findByRole("dialog", { name: "Cadastro do produto" })).toBeTruthy();
  });
  it("mostra Validades e o estado vazio quando o controle está ativo sem lotes", async () => {
    setPropriedadeAtiva(1);
    vi.mocked(listarLotesProduto).mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 15 });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    expect(await screen.findByRole("heading", { name: "Validades" })).toBeTruthy();
    expect(await screen.findByText("Nenhum lote neste escopo.")).toBeTruthy();
    expect(screen.getByText("Controle avançado")).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Saldo por validade" })).toBeNull();
  });
  it("recarrega a ficha no mesmo sítio após ativação imediata e fechamento sem salvar", async () => {
    history.replaceState(null, "", "/estoque/produtos/p?origem=reposicao&sitioProduto=2");
    vi.mocked(obterProdutoEstoque).mockResolvedValueOnce({ ...produto, rastrearPartidas: false }).mockResolvedValue({ ...produto, rastrearPartidas: true });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar produto" }));
    const dialogo = within(await screen.findByRole("dialog", { name: "Cadastro do produto" }));
    expect(dialogo.getByText("Sítio: 2")).toBeTruthy();
    fireEvent.click(dialogo.getByRole("button", { name: "Simular ativação" }));
    fireEvent.click(dialogo.getByRole("button", { name: "Fechar cadastro" }));
    expect(await screen.findByRole("heading", { name: "Validades" })).toBeTruthy();
    expect(obterProdutoEstoque).toHaveBeenLastCalledWith("p", 2);
  });
  it("resumo destaca o consumo dos últimos 30 dias e lista as movimentações na tabela padrão", async () => {
    const saida = { id: "s", seq: 2, produtoId: "p", produto: "Ração", materialGeneticoId: null, centrosCusto: [], tipo: "SAIDA" as const, origem: "NUTRICAO" as const, status: "CONFIRMADO" as const, reversaoDeId: null, data: "2026-12-01", quantidade: 15, custoUnitario: null, valorTotal: null, fornecedor: null, observacao: null, operacaoId: null, operacaoNumero: null, vinculo: null };
    vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, consumoOperacional30Dias: 15 });
    vi.mocked(listarMovimentosProduto).mockResolvedValue({ total: 1, itens: [saida] });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    const consumo = within(await screen.findByLabelText("Consumo recente"));
    expect(await consumo.findByText("15 kg")).toBeTruthy();
    expect(consumo.getByText("50 dias")).toBeTruthy();
    expect(consumo.getByText("de estoque no ritmo atual")).toBeTruthy();
    const movimentos = within(await screen.findByRole("table", { name: "Movimentações do produto" }));
    expect(movimentos.getAllByText("−15 kg").length).toBeGreaterThan(0);
    expect(screen.queryByText("Última entrada")).toBeNull();
    expect(consumo.getByText("de consumo operacional nos últimos 30 dias")).toBeTruthy();
    expect(listarMovimentosProduto).toHaveBeenCalledTimes(1);
    expect(listarMovimentosProduto).toHaveBeenCalledWith("p", expect.objectContaining({ porPagina: 15 }));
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

const luvas = { ...produto, nome: "Luvas de procedimento", unidade: "UN" as const, fatorCaixa: "100", saldo: "800", controlePorCaixa: true, temMovimentacao: true, rastrearPartidas: false };

it("mostra que o produto sem embalagem ainda não recebeu entrada", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, saldo: "0", saldoDisponivel: 0, temMovimentacao: false });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  expect(await screen.findByText("Sem entrada")).toBeTruthy();
});

it("mantém o alerta de reposição no consolidado e mostra o saldo físico separado", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({
    ...luvas, saldo: "600", saldoDisponivel: 500, saldoVencido: 100, minimoEstoque: "100",
    porSitioReposicao: [
      { propriedadeId: 1, saldo: 100, saldoDisponivel: 0, saldoVencido: 100 },
      { propriedadeId: 2, saldo: 500, saldoDisponivel: 500 },
    ],
  });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  expect(await screen.findByText("1 sítio precisa repor")).toBeTruthy();
  expect(screen.getByText("5 caixas")).toBeTruthy();
  expect(screen.getByText("Saldo físico: 600 un")).toBeTruthy();
  expect(screen.getByText("Vencido: 100 un")).toBeTruthy();
  expect(screen.queryByText("Acima do mínimo")).toBeNull();
});

it("mostra caixas registradas e mantém em unidades os lançamentos sem conversão de origem", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, minimoEstoque: "300", avisoReposicao: "600" });
  const entrada = { id: "m1", data: "2026-12-12", tipo: "ENTRADA", origem: "INVENTARIO_INICIAL", status: "CONFIRMADO", quantidade: 800 } as const;
  vi.mocked(listarMovimentosProduto).mockResolvedValue({
    itens: [{ ...entrada, quantidadeCaixasLancadas: 8 }, { ...entrada, id: "m2" }] as never, total: 2,
  });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  const historico = within(await screen.findByRole("table", { name: "Movimentações do produto" }));
  expect(within(screen.getByRole("region", { name: "Cadastro" })).queryByText("Controle de estoque")).toBeNull();
  expect(historico.getByText("+8 caixas")).toBeTruthy();
  expect(historico.getByText("+800 un")).toBeTruthy();
  expect(screen.queryByText(/Saldo de 800 un/)).toBeNull();
  fireEvent.mouseEnter(screen.getByRole("button", { name: "Detalhes das caixas disponíveis" }));
  expect(await screen.findByText("Saldo de 800 un. Cada caixa contém 100 un.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Detalhes do estoque mínimo" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Detalhes do aviso de reposição" })).toBeTruthy();
});

it("registra caixas inteiras uma única vez e atualiza saldo e histórico", async () => {
  setPropriedadeAtiva(1);
  vi.mocked(obterProdutoEstoque).mockResolvedValueOnce(luvas).mockResolvedValue({ ...luvas, saldo: "600" });
  let efetivar!: (retirada: Awaited<ReturnType<typeof registrarRetiradaCaixas>>) => void;
  vi.mocked(registrarRetiradaCaixas).mockImplementationOnce(() => new Promise(resolve => { efetivar = resolve; }));
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  const botao = await screen.findByRole("button", { name: "Registrar retirada" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Editar produto" })).toBeTruthy();
  fireEvent.click(botao);
  const dialogo = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  const quantidade = dialogo.getByLabelText("Quantas caixas você retirou?");
  fireEvent.change(quantidade, { target: { value: "1.5" } });
  expect(dialogo.getByText("Informe uma quantidade inteira e positiva de caixas.")).toBeTruthy();
  expect(dialogo.getByRole("button", { name: "Confirmar retirada" })).toHaveProperty("disabled", true);
  fireEvent.change(quantidade, { target: { value: "2" } });
  expect(dialogo.getByText("8 caixas")).toBeTruthy();
  expect(dialogo.getByText("6 caixas")).toBeTruthy();
  expect(dialogo.getByText("Baixa de 200 un do estoque.")).toBeTruthy();
  const formulario = quantidade.closest("form")!;
  act(() => { fireEvent.submit(formulario); fireEvent.submit(formulario); });
  expect(registrarRetiradaCaixas).toHaveBeenCalledTimes(1);
  expect(registrarRetiradaCaixas).toHaveBeenCalledWith({ produtoId: "p", quantidadeCaixas: 2, fatorCaixaConferido: "100", chaveIdempotencia: expect.any(String), propriedadeId: 1, partidas: undefined });
  expect(dialogo.getByRole("button", { name: "Registrando…" })).toHaveProperty("disabled", true);
  expect(dialogo.getByRole("button", { name: "Fechar" })).toHaveProperty("disabled", true);
  await act(async () => efetivar({ movimentoId: "m", quantidadeCaixas: 2, quantidadeEstoque: "200", saldoAnterior: "800", saldo: "600" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("Retirada de 2 caixas registrada.")).toBeNull();
  expect(await screen.findByText("6 caixas")).toBeTruthy();
  expect(obterProdutoEstoque).toHaveBeenCalledTimes(2);
  expect(listarMovimentosProduto).toHaveBeenCalledTimes(2);
});

it("dono vê o custo médio por caixa e o valor do saldo recarrega depois da retirada", async () => {
  vi.mocked(getUsuario).mockReturnValue({ id: 1, nome: "Dono", email: "dono@fazenda.test", papel: "ADMIN", abas: [], areas: ["financeiro", "pecuaria"], flags: [], status: "ATIVO", dono: true });
  setPropriedadeAtiva(1);
  const comCusto = { ...luvas, unidadePrincipal: "EMBALAGEM" as const, custoMedio: "0.5", valor: "400" };
  vi.mocked(obterProdutoEstoque).mockResolvedValue(comCusto);
  const grupo = (quantidade: string, valor: string) => ({ produtoId: "p", propriedadeId: 1, data: "2026-12-14", revisao: quantidade, retroatividade: { permitido: true, posteriores: [], aberturasPosteriores: 0, motivo: null }, legado: "",
    grupos: [{ partidaId: null, grupoNome: "Sem rastreio — aquisições", codigo: null, validade: null, quantidade, quantidadeValorizada: quantidade, estadoValor: "CONHECIDO", valor, metodo: "FIFO_AQUISICAO_V1" }] });
  vi.mocked(consultarValorizacao).mockResolvedValueOnce(grupo("800", "400.00") as never).mockResolvedValue(grupo("600", "300.00") as never);
  vi.mocked(registrarRetiradaCaixas).mockResolvedValue({ movimentoId: "m", quantidadeCaixas: 2, quantidadeEstoque: "200", saldoAnterior: "800", saldo: "600" });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  const custo = (await screen.findByText("Custo médio")).closest("div")!;
  expect(within(custo).getByText("R$ 50,00")).toBeTruthy();
  expect(within(custo).getByText(/por caixa/)).toBeTruthy();
  await waitFor(() => expect(consultarValorizacao).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Registrar retirada" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  fireEvent.change(dialogo.getByLabelText("Quantas caixas você retirou?"), { target: { value: "2" } });
  fireEvent.click(dialogo.getByRole("button", { name: "Confirmar retirada" }));
  await waitFor(() => expect(consultarValorizacao).toHaveBeenCalledTimes(2));
});

it("reenvia a mesma chave após falha de conexão e permite cancelar", async () => {
  setPropriedadeAtiva(1);
  vi.mocked(obterProdutoEstoque).mockResolvedValue(luvas);
  vi.mocked(registrarRetiradaCaixas).mockRejectedValueOnce(new Error("Conexão interrompida")).mockRejectedValueOnce(new Error("Sem resposta"));
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  fireEvent.click(await screen.findByRole("button", { name: "Registrar retirada" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  fireEvent.click(dialogo.getByRole("button", { name: "Confirmar retirada" }));
  expect(await dialogo.findByText("Conexão interrompida")).toBeTruthy();
  fireEvent.click(dialogo.getByRole("button", { name: "Confirmar retirada" }));
  expect(await dialogo.findByText("Sem resposta")).toBeTruthy();
  expect(vi.mocked(registrarRetiradaCaixas).mock.calls[1][0]).toEqual(vi.mocked(registrarRetiradaCaixas).mock.calls[0][0]);
  fireEvent.click(dialogo.getByRole("button", { name: "Fechar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("leva o saldo sem abertura ao inventário e preserva o retorno à ficha", async () => {
  setPropriedadeAtiva(1);
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, saldo: "0", temMovimentacao: false });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  const abrirInventario = await screen.findByRole("button", { name: "Registrar inventário inicial" });
  expect(screen.queryByRole("link", { name: "Ver reposição" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Registrar retirada" })).toBeNull();
  fireEvent.click(abrirInventario);
  expect(location.pathname).toBe("/financeiro/operacoes/nova");
  const parametros = new URLSearchParams(location.search);
  expect(parametros.get("tipo")).toBe("INVENTARIO_INICIAL");
  expect(parametros.get("produto")).toBe("p");
  expect(parametros.get("returnTo")).toBe("/estoque/produtos/p");
});

it("no celular volta à reposição pela seta junto do título e mantém filtro e página", async () => {
  vi.stubGlobal("innerWidth", 320);
  history.replaceState(null, "", "/estoque/produtos/p?origem=reposicao&filtro=agora&pagina=2&sitioProduto=2");
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  const titulo = await screen.findByRole("heading", { name: "Ração", level: 1 });
  const voltar = within(titulo.parentElement!).getByRole("link", { name: "Voltar para Reposição" });
  expect(voltar.textContent).toBe("");
  fireEvent.click(voltar);
  expect(location.pathname + location.search).toBe("/estoque?aba=reposicao&filtro=agora&pagina=2");
});

it("distingue uma caixa indisponível e volta à consulta de reposição com o recorte da origem", async () => {
  history.replaceState(null, "", "/estoque/produtos/p?origem=reposicao&filtro=agora&pagina=2&sitioProduto=2");
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, saldo: "40" });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  expect((await screen.findByRole("link", { name: "Ver reposição" })).getAttribute("href")).toBe("/estoque?aba=reposicao&produtoId=p&propriedadeId=2");
  expect(screen.getByRole("link", { name: "Reposição" }).getAttribute("href")).toBe("/estoque?aba=reposicao&filtro=agora&pagina=2");
  expect(screen.queryByRole("button", { name: "Registrar retirada" })).toBeNull();
  expect(obterProdutoEstoque).toHaveBeenCalledWith("p", 2);
});

it("sugere o lote da caixa e envia sua quantidade na unidade de estoque", async () => {
  setPropriedadeAtiva(1);
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, rastrearPartidas: true });
  vi.mocked(listarPartidasNutricionais).mockResolvedValue([
    { ...lote, validade: "2099-12-31", saldo: "700" },
    { ...lote, id: "fracao", nome: "Somente unidades avulsas", saldo: "50" },
  ]);
  vi.mocked(registrarRetiradaCaixas).mockResolvedValueOnce({ movimentoId: "m", quantidadeCaixas: 1, quantidadeEstoque: "100", saldoAnterior: "800", saldo: "700" });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  fireEvent.click(await screen.findByRole("button", { name: "Registrar retirada" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  const confirmar = dialogo.getByRole("button", { name: "Confirmar retirada" });
  await dialogo.findByText("Distribuição por validade");
  expect(dialogo.queryByText(/Somente unidades avulsas/)).toBeNull();
  expect(dialogo.queryByRole("button", { name: "Usar este lote de estoque" })).toBeNull();
  fireEvent.click(confirmar);
  await waitFor(() => expect(registrarRetiradaCaixas).toHaveBeenCalledWith(expect.objectContaining({ partidas: [{ partidaId: "l", quantidade: 100, cienciaValidadeDesconhecida: false }] })));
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


it("oferece apenas retirada por caixa e atualiza o saldo e o histórico", async () => {
  vi.mocked(getUsuario).mockReturnValue(operadorEstoque);
  vi.mocked(obterConfiguracaoEstoque).mockResolvedValue({ modo: "UNICO", versao: "1", impedimentos: [] });
  const centro = { id: "producao", nome: "Produção leiteira", ativo: true } as Awaited<ReturnType<typeof listarCentrosCusto>>[number];
  vi.mocked(listarCentrosCusto).mockResolvedValue([centro]);
  let saldo = "800";
  const ficha = { ...luvas, centroCustoIds: [centro.id] };
  const movimentos: Awaited<ReturnType<typeof listarMovimentosProduto>>["itens"] = [];
  vi.mocked(obterProdutoEstoque).mockImplementation(async () => ({ ...ficha, saldo }));
  vi.mocked(listarMovimentosProduto).mockImplementation(async () => ({ itens: [...movimentos], total: movimentos.length }));
  const saida = {
    produtoId: ficha.id, produto: ficha.nome, materialGeneticoId: null,
    tipo: "SAIDA", status: "CONFIRMADO", reversaoDeId: null, data: "2026-12-12", quantidade: 200,
    custoUnitario: null, valorTotal: null, fornecedor: null, observacao: null,
    operacaoId: null, operacaoNumero: null, vinculo: null,
  } as const;
  const dadosSaida = { ...saida, centrosCusto: [] };
  vi.mocked(registrarRetiradaCaixas).mockImplementationOnce(async () => {
    saldo = "600";
    movimentos.unshift({ ...dadosSaida, id: "retirada", seq: 2, origem: "RETIRADA_CAIXA", retiradaCaixa: { quantidadeCaixas: 2, fatorCaixa: "100", saldoAnterior: "800", saldo } });
    return { movimentoId: "retirada", quantidadeCaixas: 2, quantidadeEstoque: "200", saldoAnterior: "800", saldo };
  });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  fireEvent.click(await screen.findByRole("button", { name: "Registrar retirada" }));
  const retirada = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  fireEvent.change(retirada.getByLabelText("Quantas caixas você retirou?"), { target: { value: "2" } });
  fireEvent.click(retirada.getByRole("button", { name: "Confirmar retirada" }));
  expect(await screen.findByText("−2 caixas")).toBeTruthy();

  expect(screen.queryByRole("button", { name: "Dar baixa" })).toBeNull();
  expect(document.querySelector(".estoque-ficha-saldo")?.textContent).toBe("6 caixas");
  expect(registrarRetiradaCaixas).toHaveBeenCalledTimes(1);
});

it("retira em mL e reparte a saída entre validades elegíveis em ordem de vencimento", async () => {
  setPropriedadeAtiva(1);
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, unidade: "ML", saldo: "480", rotuloRetirada: "frasco", permiteFracionamento: true, unidadePrincipal: "BASE", rastrearPartidas: true });
  vi.mocked(listarPartidasNutricionais).mockResolvedValue([
    { ...lote, id: "depois", validade: "2099-12-31", saldo: "400" },
    { ...lote, id: "vencido", validade: "2000-01-01", saldo: "50" },
    { ...lote, id: "primeiro", validade: "2098-01-01", saldo: "80" },
  ]);
  vi.mocked(registrarRetiradaCaixas).mockResolvedValueOnce({ movimentoId: "m", quantidadeCaixas: null, quantidadeEstoque: "120", saldoAnterior: "480", saldo: "360" });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  fireEvent.click(await screen.findByRole("button", { name: "Registrar retirada" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  fireEvent.change(dialogo.getByLabelText("Quantidade retirada (mL)"), { target: { value: "120" } });
  expect(await dialogo.findByText("40 mL")).toBeTruthy();
  fireEvent.click(dialogo.getByRole("button", { name: "Editar distribuição" }));
  expect(await dialogo.findByLabelText("Quantidade do lote de estoque 2")).toHaveProperty("value", "40");
  expect(dialogo.getByText("360 mL")).toBeTruthy();
  fireEvent.click(dialogo.getByRole("button", { name: "Confirmar retirada" }));
  await waitFor(() => expect(registrarRetiradaCaixas).toHaveBeenCalledWith(expect.objectContaining({ quantidadeBase: "120", partidas: [
    { partidaId: "primeiro", quantidade: 80, cienciaValidadeDesconhecida: false },
    { partidaId: "depois", quantidade: 40, cienciaValidadeDesconhecida: false },
  ] })));
});

it("separa o tipo da origem e revela o fornecedor sem abrir a movimentação", async () => {
  const fornecedor = "Fornecedor 1 - Fornecedor - a vista - dinheiro";
  vi.mocked(listarMovimentosProduto).mockResolvedValue({ itens: (["ENTRADA", "SAIDA", "AJUSTE"] as const).map((tipo, i) => ({
    id: String(i), data: "2026-12-05", tipo, origem: i === 0 ? "COMPRA" : "AJUSTE_INVENTARIO",
    status: "CONFIRMADO", quantidade: 1, fornecedor: i === 0 ? fornecedor : null,
  })) as never, total: 3 });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  const tabela = within(await screen.findByRole("table", { name: "Movimentações do produto" }));
  for (const name of ["Entrada", "Saída", "Ajuste"]) expect(tabela.getByRole("button", { name }).querySelector("svg")).toBeTruthy();
  expect(tabela.getByText("Compra").closest("td")?.querySelector("svg")).toBeNull();
  const alvo = tabela.getByRole("button", { name: fornecedor });
  expect(alvo.querySelector(".truncate")).toBeTruthy();
  fireEvent.mouseEnter(alvo);
  await waitFor(() => expect(screen.getAllByText(fornecedor)).toHaveLength(2));
  fireEvent.click(alvo);
  expect(screen.queryByText("Movimento de estoque")).toBeNull();
});

const pais = {
  touro: { animalId: "pai", nome: "Atlas", brinco: "G457-1" },
  doadora: { animalId: "mae", nome: "Estrela", brinco: "G457-2" },
};
const embriao = { tipo: "EMBRIAO" as const, ...pais, composicao: [
  { racaId: "ho", nome: "Holandês", sigla: "HO", fracao64: 32 }, { racaId: "je", nome: "Jersey", sigla: "JE", fracao64: 32 },
] };

it("apresenta a filiação do embrião e sua composição prevista", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, usoGenetico: true, materialGeneticoId: "g", genetica: embriao });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  await screen.findByText(/Estrela/);
  expect(screen.getByText(/Atlas/)).toBeTruthy();
  expect(screen.getByText(/Jersey/)).toBeTruthy();
  expect(screen.getByText(/Holandês/)).toBeTruthy();
  expect(screen.getAllByText(/50%/)).toHaveLength(2);
});

it("limita o sêmen ao touro mesmo com dados adicionais", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, usoGenetico: true, materialGeneticoId: "g", genetica: { ...embriao, tipo: "SEMEN" } });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  await screen.findByText(/Atlas/);
  expect(screen.queryByText(/Estrela|Jersey|Composição racial/)).toBeNull();
});

it("oculta a genética sem acesso à Pecuária", async () => {
  vi.mocked(getUsuario).mockReturnValue({ ...operadorEstoque, areas: ["financeiro"] });
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, usoGenetico: true, materialGeneticoId: "g", genetica: embriao });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  await screen.findByRole("region", { name: "Cadastro" });
  expect(screen.queryByText(/Atlas|Estrela|Genética/)).toBeNull();
});

it("mantém o genitor externo como texto e sinaliza a parcela desconhecida", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...produto, usoGenetico: true, materialGeneticoId: "g", genetica: {
    ...embriao, touro: { animalId: null, brinco: null, nome: "Cometa" }, doadora: null, composicao: embriao.composicao.slice(0, 1),
  } });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  expect((await screen.findByText("Cometa")).closest("a,button")).toBeNull();
  expect(screen.getByText(/sem raça informada/)).toBeTruthy();
});

it("retira do sítio escolhido no consolidado e limita a retirada ao saldo elegível daquela origem", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, porSitioReposicao: [
    { propriedadeId: 1, saldo: 500, saldoComCiencia: 400 },
    { propriedadeId: 2, saldo: 300, saldoComCiencia: 100 },
  ] });
  vi.mocked(registrarRetiradaCaixas).mockResolvedValueOnce({ movimentoId: "m", quantidadeCaixas: 1, quantidadeEstoque: "100", saldoAnterior: "300", saldo: "200" });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  fireEvent.click(await screen.findByRole("button", { name: "Registrar retirada" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  const confirmar = dialogo.getByRole("button", { name: "Confirmar retirada" });
  expect(confirmar).toHaveProperty("disabled", true);
  await alterarControle(dialogo.getByLabelText("Sítio de origem"), { target: { value: 2 } });
  expect(dialogo.getByRole("button", { name: "Adicionar uma embalagem" })).toHaveProperty("disabled", true);
  fireEvent.click(confirmar);
  await waitFor(() => expect(registrarRetiradaCaixas).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 2, quantidadeCaixas: 1 })));
});

it("no consolidado com um único sítio com saldo, a retirada já começa nele", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, porSitioReposicao: [
    { propriedadeId: 1, saldo: 0, saldoComCiencia: 0 },
    { propriedadeId: 2, saldo: 300, saldoComCiencia: 300 },
  ] });
  vi.mocked(registrarRetiradaCaixas).mockResolvedValueOnce({ movimentoId: "m", quantidadeCaixas: 1, quantidadeEstoque: "100", saldoAnterior: "300", saldo: "200" });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  fireEvent.click(await screen.findByRole("button", { name: "Registrar retirada" }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Registrar retirada" }));
  const confirmar = dialogo.getByRole("button", { name: "Confirmar retirada" });
  expect(confirmar).toHaveProperty("disabled", false);
  fireEvent.click(confirmar);
  await waitFor(() => expect(registrarRetiradaCaixas).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 2, quantidadeCaixas: 1 })));
});

it("não oferece retirada quando o físico não forma nenhuma embalagem elegível por lote", async () => {
  setPropriedadeAtiva(1);
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...luvas, saldo: "100", saldoComCiencia: 0, saldoDisponivel: 0 });
  render(<ProdutoEstoqueDetalhe produtoId="p" />);
  await screen.findByRole("link", { name: "Ver reposição" });
  expect(screen.queryByRole("button", { name: "Registrar retirada" })).toBeNull();
});

describe("desativar produto na ficha", () => {
  // Quem lança, com Pecuária só para consulta e gestão restrita, não abre Configurações: a ficha é o caminho.
  const lancador = { ...operadorEstoque, areas: ["financeiro", "pecuaria"], flags: ["lancar", "restringirGestao", "pecuariaSomenteLeitura"] };
  const zerado = { ...produto, nome: "Biovit", ativo: true, saldo: "0", rastrearPartidas: false };

  it("desativa o produto sem estoque depois de confirmar e oferece reativar", async () => {
    vi.stubGlobal("innerWidth", 360);
    vi.mocked(getUsuario).mockReturnValue(lancador);
    setPropriedadeAtiva(1);
    vi.mocked(obterProdutoEstoque).mockResolvedValue(zerado);
    vi.mocked(editarProduto).mockImplementation(async (_id, dados) => {
      vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...zerado, ativo: dados.ativo });
      return { ...zerado, ativo: dados.ativo } as never;
    });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Desativar produto" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByRole("button", { name: "Ajustar quantidade" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desativar produto" }));
    const dialogo = await screen.findByRole("dialog", { name: "Desativar Biovit?" });
    expect(editarProduto).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(editarProduto).toHaveBeenCalledWith("p", { ativo: false }));
    expect(await screen.findByText("Inativo")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ajustar quantidade" })).toBeNull();
    const reativar = await screen.findByRole("button", { name: "Reativar produto" }) as HTMLButtonElement;
    await waitFor(() => expect(reativar.disabled).toBe(false));
    fireEvent.click(reativar);
    await waitFor(() => expect(editarProduto).toHaveBeenLastCalledWith("p", { ativo: true }));
    expect(await screen.findByRole("button", { name: "Ajustar quantidade" })).toBeTruthy();
  });
  it.each([
    { caso: "com saldo", dados: { saldo: "12" }, flags: ["lancar"] },
    { caso: "com saldos opostos entre sítios", dados: { porSitio: [{ propriedadeId: 1, saldo: 5 }, { propriedadeId: 2, saldo: -5 }] }, flags: ["lancar"] },
    { caso: "sem permissão de lançar", dados: {}, flags: [] },
  ])("não oferece desativar $caso", async ({ dados, flags }) => {
    vi.mocked(getUsuario).mockReturnValue({ ...lancador, flags });
    vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...zerado, ...dados });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await screen.findByRole("heading", { name: "Saldo consolidado" });
    expect(screen.queryByRole("button", { name: "Desativar produto" })).toBeNull();
  });
  it("não desativa quando outro sítio ainda tem estoque", async () => {
    vi.mocked(getUsuario).mockReturnValue(lancador);
    setPropriedadeAtiva(1);
    vi.mocked(obterProdutoEstoque).mockImplementation(async (_id, sitio) => sitio ? { ...zerado, propriedadeId: 1 } : { ...zerado, saldo: "8" });
    render(<ProdutoEstoqueDetalhe produtoId="p" />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Desativar produto" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Desativar produto" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Desativar Biovit?" })).getByRole("button", { name: "Desativar" }));
    expect(await screen.findByText("Este produto ainda tem estoque. Zere o saldo antes de desativar.")).toBeTruthy();
    expect(editarProduto).not.toHaveBeenCalled();
  });
});

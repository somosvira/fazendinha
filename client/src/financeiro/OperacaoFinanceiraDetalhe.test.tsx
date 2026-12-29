// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PrivacidadeFinanceiraContexto } from "./privacidadeFinanceira";
import { OperacaoFinanceiraDetalhe } from "./OperacaoFinanceiraDetalhe";
import type { Operacao } from "./novo-api";
import { uid } from "../lib/uid.fixture";
import * as escopo from "../propriedadeScope";
import { clearSessao, setSessao } from "../lib/auth";
import { definirModoAppParaTeste } from "../lib/modoApp";

const { anexarDocumentoOperacao, obterOperacao, estornarOperacao, estornarTransacao, obterConfiguracaoGastos, liquidarCompromisso } = vi.hoisted(() => ({ anexarDocumentoOperacao: vi.fn(), obterOperacao: vi.fn(), estornarOperacao: vi.fn(), estornarTransacao: vi.fn(), obterConfiguracaoGastos: vi.fn(), liquidarCompromisso: vi.fn() }));
vi.mock("./novo-api", () => ({ anexarDocumentoOperacao, obterOperacao, estornarOperacao, estornarTransacao, obterConfiguracaoGastos, liquidarCompromisso }));

const operacao = {
  id: uid(6), numero: 6, tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", data: "2026-09-02", descricao: "Compra de ração", valorTotal: "360",
  parceiro: { id: uid(1), nome: "Cooperativa", documento: null, tipo: "FORNECEDOR", telefone: null, email: null, ativo: true },
  itens: [{ id: uid(1), ordem: 1, descricao: "Ração", quantidade: "30", unidade: "kg", valorUnitario: "12", valorTotal: "360", estocavel: true, produtoId: uid(1) }],
  transacoes: [{ id: uid(1), seq: 1, tipo: "PAGAMENTO", status: "CONFIRMADA", data: "2026-09-02", formaPagamento: "PIX", valorTotal: "360", movimentos: [] }],
  compromissos: [], movimentosEstoque: [{ id: uid(1), seq: 1, tipo: "ENTRADA", status: "CONFIRMADO", quantidade: "30", valorTotal: "360", produtoId: uid(1) }], documentos: [],
};

afterEach(() => { cleanup(); clearSessao(); definirModoAppParaTeste(null); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.restoreAllMocks(); });
beforeEach(() => { window.history.replaceState(null, "", `/financeiro/operacoes/${uid(6)}`); });

const contaBanco = { id: uid(1), nome: "Banco principal" };
const operacaoComResumo: Operacao = {
  id: uid(6), numero: 6, tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", data: "2026-09-02", descricao: "Compra de ração", valorTotal: "200",
  parceiro: { id: uid(1), nome: "Cooperativa", documento: null, tipo: "FORNECEDOR", telefone: null, email: null, ativo: true },
  itens: [{ id: uid(1), ordem: 1, descricao: "Ração", quantidade: "30", unidade: "kg", valorUnitario: "12", valorTotal: "360", estocavel: true, produtoId: uid(1) }],
  transacoes: [{ id: uid(1), seq: 1, tipo: "PAGAMENTO", status: "CONFIRMADA", data: "2026-09-02", formaPagamento: "PIX", valorTotal: "80", movimentos: [] }],
  compromissos: [
    {
      id: uid(20), seq: 20, tipo: "PAGAR", status: "PARCIAL", valorOriginal: "100", valorLiquidado: "80", saldoPendente: "20", saldoExigivel: "20",
      dataVencimento: "2026-10-01", numeroParcela: 1, totalParcelas: 2, parceiro: null,
      operacao: { id: uid(6), numero: 6, tipo: "COMPRA_ESTOQUE", descricao: "Compra de ração" },
      liquidacoes: [{ id: uid(100), valor: "80", transacao: { id: uid(9), seq: 9, tipo: "PAGAMENTO", status: "CONFIRMADA", data: "2026-09-05", formaPagamento: "PIX", valorTotal: "80", movimentos: [{ id: uid(9), seq: 9, contaId: uid(1), direcao: "SAIDA", valor: "80", conta: contaBanco }] } }],
    },
    {
      id: uid(21), seq: 21, tipo: "PAGAR", status: "PENDENTE", valorOriginal: "100", valorLiquidado: "0", saldoPendente: "100", saldoExigivel: "100",
      dataVencimento: "2026-11-01", numeroParcela: 2, totalParcelas: 2, parceiro: null,
      operacao: { id: uid(6), numero: 6, tipo: "COMPRA_ESTOQUE", descricao: "Compra de ração" }, liquidacoes: [],
    },
  ],
  movimentosEstoque: [{ id: uid(1), seq: 1, tipo: "ENTRADA", status: "CONFIRMADO", quantidade: "30", valorTotal: "360", produtoId: uid(1) }],
  documentos: [],
  resumoCancelamento: {
    compromissos: [
      { id: uid(20), numeroParcela: 1, status: "PARCIAL", valorOriginal: "100", valorLiquidado: "80", saldoExigivel: "20" },
      { id: uid(21), numeroParcela: 2, status: "PENDENTE", valorOriginal: "100", valorLiquidado: "0", saldoExigivel: "100" },
    ],
    transacoes: [{ id: uid(1), seq: 1, tipo: "PAGAMENTO", data: "2026-09-02", valorTotal: "80", movimentos: [{ id: uid(5), seq: 5, contaId: uid(1), conta: contaBanco, direcao: "SAIDA", valor: "80", direcaoInversa: "ENTRADA" }] }],
    estoque: [{ id: uid(1), produtoId: uid(1), produtoNome: "Ração", quantidade: "30", unidade: "kg", tipo: "ENTRADA" }],
    impactosPorConta: [{ conta: contaBanco, entrada: "80", saida: "0" }],
    documentosPreservados: 0,
  },
};

describe("OperacaoFinanceiraDetalhe", () => {
  it("mostra o devido e os pagamentos na competência na OP de preparação, inclusive de outras operações", async () => {
    obterOperacao.mockResolvedValue({
      ...operacaoComResumo, tipo: "FOLHA_SALARIAL", descricao: "Preparação salarial", propriedadeId: 7,
      modoFinanceiro: "CONTAS", transacoes: [],
      preparacaoFolha: { competencia: "2026-11", devido: "300", pago: "180", emAberto: "120" },
    });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const titulo = await screen.findByRole("heading", { name: "Total devido na folha" });
    const resumo = within(titulo.parentElement!);
    expect(resumo.getByText(/R\$\s*300,00/)).toBeTruthy();
    expect(resumo.getByText(/R\$\s*180,00/)).toBeTruthy();
    expect(resumo.getByText(/R\$\s*120,00/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver folha" }).getAttribute("href")).toBe("/financeiro/gastos-recorrentes?competencia=2026-11&propriedadeId=7");
  });

  it("soma pagamentos diretos e baixas da folha na OP do compromisso adotado", async () => {
    const pagamentoDireto = operacaoComResumo.transacoes[0];
    const compromisso = operacaoComResumo.compromissos[0];
    obterOperacao.mockResolvedValue({
      ...operacaoComResumo, propriedadeId: 7, modoFinanceiro: "GASTOS",
      compromissos: [{
        ...compromisso, itemFolha: { folha: { competencia: "2026-11", propriedadeId: 7 } }, valorLiquidado: "100", saldoExigivel: "0", saldoPendente: "0",
        liquidacoes: [
          { id: uid(70), valor: "60", transacao: pagamentoDireto },
          { id: uid(71), valor: "40", transacao: { ...pagamentoDireto, id: uid(71), valorTotal: "50" } },
          { id: uid(72), valor: "20", revogadoEm: "2026-12-01T10:00:00Z", transacao: { ...pagamentoDireto, id: uid(72) } },
        ],
      }],
    });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const titulo = await screen.findByRole("heading", { name: "Valor da operação" });
    expect(within(titulo.parentElement!).getByText(/R\$\s*120,00/)).toBeTruthy();
  });

  it("orienta a retirada pela competência quando uma OP de serviço tem compromissos adotados na folha", async () => {
    obterOperacao.mockResolvedValue({
      ...operacaoComResumo, tipo: "SERVICO", descricao: "Serviço já registrado", propriedadeId: 7,
      compromissos: operacaoComResumo.compromissos.map(c => ({ ...c, itemFolha: { folha: { competencia: "2026-11-01", propriedadeId: 7 } } })),
    });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    expect(await screen.findByText(/retire primeiro os compromissos vinculados à folha salarial/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver folha" }).getAttribute("href")).toBe("/financeiro/gastos-recorrentes?competencia=2026-11&propriedadeId=7");
    expect(screen.queryByRole("button", { name: "Cancelar operação" })).toBeNull();
  });

  it("identifica o débito e a origem de cada baixa na ficha conciliada em Gastos", async () => {
    const debito = { transacaoId: uid(90), seq: 90, data: "2026-11-30", valor: "150", conciliado: true, ativo: true, bancoReferencia: "Sicredi" };
    obterOperacao.mockResolvedValue({
      ...operacaoComResumo, tipo: "PAGAMENTO_FOLHA_SALARIAL", descricao: "Pagamento de folha salarial", propriedadeId: 7,
      modoFinanceiro: "GASTOS", valorTotal: "250", transacoes: [], compromissos: [],
      pagamentoFolha: {
        folhaId: uid(30), competencia: "2026-11",
        debitos: [debito, { ...debito, transacaoId: uid(91), seq: 91, valor: "100", bancoReferencia: "Banco A" }],
        baixas: [
          { nome: "Joana Luz", itemId: uid(60), transacaoId: uid(90), valor: "150", conciliado: true, ativo: true },
          { nome: "Carlos Lima", itemId: uid(61), transacaoId: uid(91), valor: "100", conciliado: true, ativo: true },
        ],
      },
    });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const baixas = await screen.findByRole("table", { name: "Baixas por funcionário" });
    expect(screen.getByRole("heading", { name: "Pagamento de folha salarial" }).tagName).toBe("H1");
    expect(screen.getByRole("heading", { name: "Baixas por funcionário" }).tagName).toBe("H2");
    expect(within(baixas).getByRole("row", { name: /Joana Luz.*Débito #90.*Sicredi/ })).toBeTruthy();
    expect(within(baixas).getByRole("row", { name: /Carlos Lima.*Débito #91.*Banco A/ })).toBeTruthy();
    expect(screen.getByText("Pago").parentElement?.textContent).toMatch(/R\$\s*250,00/);
  });

  it("mostra a conversão gravada no item e mantém a medida física no movimento", async () => {
    obterOperacao.mockResolvedValue({
      ...operacao, transacoes: [],
      itens: [{ ...operacao.itens[0], descricao: "Produto de teste", quantidade: "5", unidade: "embalagem",
        embalagemSnapshot: { versao: 1, conteudo: "500", unidadeEstoque: "ML", quantidadeEstoque: "2500", rotulo: "frasco" } }],
      movimentosEstoque: [{ ...operacao.movimentosEstoque[0], quantidade: "2500", produto: { id: uid(1), nome: "Produto de teste", unidade: "ML" } }],
    });
    render(<OperacaoFinanceiraDetalhe operacaoId={operacao.id} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    expect(await screen.findByText("5 frascos × 500 mL = 2.500 mL")).toBeTruthy();
    expect(screen.getByText("5 frascos")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Entrada #1.*2\.500 mL/ })).toBeTruthy();
  });

  it("permite retomar a nota na ficha da correção, usando o sítio vinculado à compra", async () => {
    vi.spyOn(escopo, "getPropriedadeAtiva").mockReturnValue(null);
    obterOperacao.mockResolvedValue({ ...operacao, propriedadeId: 8, corrigeOperacaoId: uid(5) });
    const documento = { id: uid(88), nome: "nota-corrigida.pdf", tipo: "NOTA_FISCAL", numero: null };
    anexarDocumentoOperacao.mockRejectedValueOnce(new Error("Armazenamento indisponível")).mockResolvedValueOnce(documento);
    const onCorrigir = vi.fn();
    render(<OperacaoFinanceiraDetalhe operacaoId={operacao.id} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={onCorrigir} />);
    expect(await screen.findByRole("button", { name: "Anexar nota fiscal" })).toBeTruthy();
    const arquivo = new File(["nota corrigida"], documento.nome, { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Arquivo da nota fiscal"), { target: { files: [arquivo] } });
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar nota fiscal" }));
    expect((await screen.findByRole("link", { name: /nota-corrigida.pdf/ })).getAttribute("href")).toBe(`/api/financeiro/documentos/${documento.id}/download?propriedadeId=8`);
    expect(anexarDocumentoOperacao.mock.calls).toEqual(Array.from({ length: 2 }, () => [operacao.id, { arquivo, tipo: "NOTA_FISCAL" }, 8]));
    expect(onCorrigir).not.toHaveBeenCalled();
  });
  it("permite consultar o parceiro pela ficha no app sem oferecer edição", async () => {
    vi.stubGlobal("innerWidth", 360);
    definirModoAppParaTeste(true);
    obterOperacao.mockResolvedValue(operacaoComResumo);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Informações de Cooperativa" }));
    const dialogo = within(await screen.findByRole("dialog", { name: "Cooperativa" }));
    expect(dialogo.getByText("Telefone")).toBeTruthy();
    expect(dialogo.queryByRole("link", { name: "Ver cadastro do parceiro" })).toBeNull();
  });

  it("preserva seções e links sem duplicar contagens e exibe categoria e data no topo", async () => {
    obterOperacao.mockResolvedValue(operacaoComResumo);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compromissos" });
    expect(screen.queryByRole("heading", { name: "Documentos" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Compromissos futuros/ })).toBeNull();
    expect(document.getElementById("compromissos-operacao")).not.toBeNull();
    expect(screen.queryByRole("link", { name: /Movimentos de estoque/ })).toBeNull();
    expect(screen.getByText("Categoria").closest("dl")?.textContent).toContain("Sem categoria");
    expect(document.getElementById("estoque-operacao")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Entrada #1/ })).toBeTruthy();
    expect(screen.getByText(/Data da operação:/).closest("time")?.getAttribute("dateTime")).toBe("2026-09-02");
  });
  it("conserva os preços restritos também na tabela e no total dos itens", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, valorTotal: null, transacoes: [], movimentosEstoque: [], itens: operacao.itens.map(item => ({ ...item, valorUnitario: null, valorTotal: null })) });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const tabela = await screen.findByRole("table", { name: "Itens da operação" });
    expect(tabela.textContent).toContain("30 kg");
    expect(tabela.textContent).toContain("—");
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.getByText("Total dos itens").parentElement?.textContent).toContain("—");
  });
  it("totaliza os itens em centavos, independentemente do valor global da operação", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, valorTotal: "1", transacoes: [], itens: [
      { ...operacao.itens[0], valorTotal: "0.10" },
      { ...operacao.itens[0], id: uid(2), valorTotal: "0.20" },
    ] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Itens da operação" });
    expect(screen.getByText("Total dos itens").parentElement?.textContent?.replace(/\s/g, " ")).toContain("R$ 0,30");
    expect(screen.getByRole("link", { name: /Cooperativa/ }).getAttribute("href")).toContain(`parceiro=${uid(1)}`);
  });
  it("preserva o preço efetivo do litro com quatro casas e o total em centavos", async () => {
    obterOperacao.mockResolvedValue({
      ...operacao, tipo: "VENDA", descricao: "Leite de julho", valorTotal: "239.97",
      itens: [{ id: uid(3), ordem: 1, descricao: "Leite", quantidade: "92.125", unidade: "L", valorUnitario: "2.6048", valorTotal: "239.97", estocavel: false, produtoId: null }],
      transacoes: [], movimentosEstoque: [],
    });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const tabela = await screen.findByRole("table", { name: "Itens da operação" });
    const linha = within(tabela).getByText("92,125 L").closest("tr")!;
    expect(within(linha).getByText("R$ 2,6048")).toBeTruthy();
    expect(within(linha).getByText("R$ 239,97")).toBeTruthy();
  });
  it("leva o produto ao Estoque, integra o total à tabela e mostra o histórico financeiro em tabela", async () => {
    obterOperacao.mockResolvedValue(operacao);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const itens = await screen.findByRole("table", { name: "Itens da operação" });
    expect(within(itens).getByRole("link", { name: "Ração" }).getAttribute("href")).toBe(`/estoque/produtos/${uid(1)}`);
    expect(within(itens).getByText("R$ 12,00")).toBeTruthy();
    expect(within(itens).getByText("Total dos itens")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cooperativa" }).querySelector("svg")).toBeNull();
    const historico = screen.getByRole("table", { name: "Transações da operação" });
    expect(within(historico).getByText("Pagamento #1")).toBeTruthy();
    expect(within(historico).getByText("Pix")).toBeTruthy();
  });
  it("a linha inteira do item abre a ficha do produto; frete sem produto não é clicável", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, itens: [...operacao.itens, { id: uid(9), ordem: 2, descricao: "Frete", quantidade: "1", unidade: "un", valorUnitario: "50", valorTotal: "50", estocavel: false, produtoId: null }] });
    window.history.replaceState(null, "", "/financeiro/operacoes/x");
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const itens = await screen.findByRole("table", { name: "Itens da operação" });
    const linhaFrete = within(itens).getByText("Frete").closest("tr")!;
    expect(linhaFrete.getAttribute("tabindex")).toBeNull();
    fireEvent.click(within(itens).getByText("30 kg").closest("tr")!);
    expect(window.location.pathname).toBe(`/estoque/produtos/${uid(1)}`);
  });
  it("compra de animais por cabeça mostra um único valor por animal, com acesso à ficha", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, tipo: "COMPRA_ANIMAIS", transacoes: [], movimentosEstoque: [], itens: [
      { id: uid(3), ordem: 1, descricao: "Brinco 101", quantidade: "1", unidade: "cab", valorUnitario: "3000", valorTotal: "3000", estocavel: false, produtoId: null, animalId: uid(7) },
    ] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const itens = await screen.findByRole("table", { name: "Itens da operação" });
    expect(within(itens).queryByRole("columnheader", { name: "Quantidade" })).toBeNull();
    expect(within(itens).queryByRole("columnheader", { name: "Valor unitário" })).toBeNull();
    expect(within(itens).getByRole("columnheader", { name: "Valor do animal" })).toBeTruthy();
    expect(itens.textContent).not.toContain("1 cab");
  });
  const transferencia = {
    ...operacao, tipo: "TRANSFERENCIA_ESTOQUE", descricao: "Reposição entre sítios", valorTotal: "24", itens: [], transacoes: [],
    transferencias: [{ produtoId: uid(1), produtoNome: "Vacina V3", quantidade: "2", unidade: "mL", motivo: "Reposição entre sítios", custoUnitario: "12", valorTotal: "24",
      origem: { id: uid(31), seq: 31, tipo: "SAIDA", status: "CONFIRMADO", data: "2026-10-04", reversaoDeId: null, sitio: { id: 3, nome: "Rio Novo" }, reversao: null, lotes: [{ id: uid(9), partidaId: uid(9), nome: "Vacina outubro", codigo: "VAC-01", validade: "2026-12-31", quantidade: "2" }] },
      destino: { id: uid(32), seq: 32, tipo: "ENTRADA", status: "CONFIRMADO", data: "2026-10-04", reversaoDeId: null, sitio: { id: 4, nome: "Serra" }, reversao: null, lotes: [] },
    }], movimentosEstoque: [{ ...operacao.movimentosEstoque[0], id: uid(31), tipo: "SAIDA" }, { ...operacao.movimentosEstoque[0], id: uid(32) }],
  };
  it("detalha um deslocamento com Produto, origem/destino, lotes e movimentos exatos", async () => {
    obterOperacao.mockResolvedValue(transferencia);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    expect(await screen.findByText("2 mL transferidos")).toBeTruthy();
    expect(screen.getByText("Origem: Rio Novo")).toBeTruthy(); expect(screen.getByText("Destino: Serra")).toBeTruthy();
    expect(screen.getByText(/Vacina outubro/).closest("li")?.textContent).toMatch(/2 mL · Validade 31\/12\/2026/);
    expect(screen.getByRole("link", { name: "Saída #31 · Confirmada" }).getAttribute("href")).toBe(`/estoque?movimentoId=${uid(31)}&propriedadeId=3`);
    expect(screen.getByRole("link", { name: "Entrada #32 · Confirmada" }).getAttribute("href")).toBe(`/estoque?movimentoId=${uid(32)}&propriedadeId=4`);
    expect(screen.queryByText("Deslocamentos de estoque")).toBeNull();
    expect(screen.getByRole("heading", { name: "Valor do estoque transferido" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar operação" }));
    const dialog = within(screen.getByRole("dialog", { name: "Cancelar operação" }));
    expect(dialog.getByText(/Reverter 1 deslocamento de estoque/)).toBeTruthy();
    expect(dialog.queryByText(/Reverter 2 movimentos de estoque/)).toBeNull();
  });
  it("cancelada preserva originais e links das reversões, sem custo ou correção comum", async () => {
    const t = transferencia.transferencias[0];
    obterOperacao.mockResolvedValue({ ...transferencia, status: "CANCELADA", valorTotal: null, transferencias: [{ ...t, valorTotal: null, custoUnitario: null,
      origem: { ...t.origem, status: "REVERTIDO", reversao: { id: uid(41), seq: 41, data: "2026-10-06", tipo: "ENTRADA", status: "CONFIRMADO", reversaoDeId: uid(31) } },
      destino: { ...t.destino, status: "REVERTIDO", reversao: { id: uid(42), seq: 42, data: "2026-10-06", tipo: "SAIDA", status: "CONFIRMADO", reversaoDeId: uid(32) } },
    }] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByText("2 mL transferidos");
    expect(screen.getByRole("link", { name: "Reversão #41 da movimentação #31" }).getAttribute("href")).toBe(`/estoque?movimentoId=${uid(41)}&propriedadeId=3`);
    expect(screen.getByRole("link", { name: "Reversão #42 da movimentação #32" }).getAttribute("href")).toBe(`/estoque?movimentoId=${uid(42)}&propriedadeId=4`);
    expect(screen.queryByText(/R\$/)).toBeNull(); expect(screen.queryByRole("button", { name: "Criar correção" })).toBeNull();
  });
  it("orienta seleção de sítio para o destino sem ampliar o escopo ativo", async () => {
    vi.spyOn(escopo, "getPropriedadeAtiva").mockReturnValue(3);
    obterOperacao.mockResolvedValue(transferencia);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    expect(await screen.findByText("Para abrir estas movimentações, selecione o sítio Serra ou a visão consolidada.")).toBeTruthy();
    expect(screen.queryByText(/selecione o sítio Rio Novo/)).toBeNull();
    expect(escopo.getPropriedadeAtiva()).toBe(3);
  });
  it("ignora resposta antiga ao navegar para outra operação e preserva rótulo de retorno", async () => {
    let liberar!: (dados: unknown) => void;
    obterOperacao.mockImplementationOnce(() => new Promise((resolve) => { liberar = resolve; })).mockResolvedValueOnce(transferencia);
    const props = { onVoltar: vi.fn(), onAbrir: vi.fn(), onCorrigir: vi.fn(), rotuloVoltar: "Voltar à Sanidade", urlVoltar: "/pecuaria/rebanho/sanidade?aba=aplicacoes&animalId=3" };
    const tela = render(<OperacaoFinanceiraDetalhe {...props} operacaoId={uid(6)} />);
    expect(screen.getByRole("link", { name: "Sanidade" })).toBeTruthy();
    expect(screen.getByRole("status", { name: "Carregando operação" }).getAttribute("aria-busy")).toBe("true");
    tela.rerender(<OperacaoFinanceiraDetalhe {...props} operacaoId={uid(7)} />);
    await screen.findByRole("heading", { name: "Reposição entre sítios" });
    expect(screen.queryByRole("status", { name: "Carregando operação" })).toBeNull();
    await act(async () => { liberar(operacao); });
    expect(screen.queryByRole("heading", { name: "Compra de ração" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Sanidade" })); expect(props.onVoltar).toHaveBeenCalledOnce();
  });
  it.each(["cancelamento", "estorno"])("%s pendente da operação anterior não recarrega nem sobrescreve a nova operação", async (acao) => {
    let liberar!: (dados: unknown) => void;
    const escrever = acao === "cancelamento" ? estornarOperacao : estornarTransacao;
    escrever.mockImplementationOnce(() => new Promise((resolve) => { liberar = resolve; }));
    obterOperacao.mockResolvedValueOnce(operacao).mockResolvedValueOnce({ ...transferencia, id: uid(7) });
    const props = { onVoltar: vi.fn(), onAbrir: vi.fn(), onCorrigir: vi.fn() };
    const tela = render(<OperacaoFinanceiraDetalhe {...props} operacaoId={uid(6)} />);
    await screen.findByRole("heading", { name: "Compra de ração" });
    fireEvent.click(screen.getByRole("button", { name: acao === "cancelamento" ? "Cancelar operação" : "Estornar pagamento #1" }));
    fireEvent.change(screen.getByLabelText(acao === "cancelamento" ? "Motivo do cancelamento" : "Motivo do estorno"), { target: { value: "Correção da operação anterior" } });
    fireEvent.click(screen.getByRole("button", { name: acao === "cancelamento" ? "Confirmar cancelamento" : "Confirmar estorno" }));
    expect(escrever).toHaveBeenCalledOnce();
    tela.rerender(<OperacaoFinanceiraDetalhe {...props} operacaoId={uid(7)} />);
    await screen.findByRole("heading", { name: "Reposição entre sítios" });
    await act(async () => { liberar({ ...operacao, status: "CANCELADA" }); });
    expect(obterOperacao).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("heading", { name: "Compra de ração" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Reposição entre sítios" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("detalha perda pelo movimento, com Produto, sítio, quantidades e validade dos lotes", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, tipo: "AJUSTE_ESTOQUE", descricao: "Perda: Embalagem danificada", itens: [], transacoes: [], perdas: [{
      movimentoId: uid(3), produtoId: uid(1), produtoNome: "Vacina V3", quantidade: "2", unidade: "mL", sitio: { id: 3, nome: "Rio Novo" }, motivo: "Embalagem danificada", custoUnitario: "12", valorTotal: "24", lotes: [
        { id: uid(9), nome: "Vacina outubro", codigo: "VAC-01", validade: "2026-12-31", quantidade: "1.5" },
        { id: uid(10), nome: null, codigo: "LEGADO", validade: null, quantidade: "0.5" },
      ],
    }] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Perda de estoque" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vacina V3" }).getAttribute("href")).toBe(`/estoque/produtos/${uid(1)}`);
    expect(screen.getByText("2 mL perdidos")).toBeTruthy();
    expect(screen.getByText("Sítio: Rio Novo")).toBeTruthy();
    expect(screen.getByText("Motivo: Embalagem danificada")).toBeTruthy();
    expect(screen.getByText(/Vacina outubro · 1,5 mL · Validade 31\/12\/2026/)).toBeTruthy();
    expect(screen.getByText(/LEGADO · 0,5 mL · Validade não informada/)).toBeTruthy();
    expect(screen.queryByText(/Não classificada/)).toBeNull();
  });
  it("preserva contexto físico após cancelamento e mostra motivo antigo não informado, sem inventar custo", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, status: "CANCELADA", tipo: "AJUSTE_ESTOQUE", descricao: "Perda antiga", valorTotal: null, itens: [], transacoes: [], perdas: [{
      movimentoId: uid(3), produtoId: uid(1), produtoNome: "Vacina antiga", quantidade: "2", unidade: "mL", sitio: null, motivo: null, custoUnitario: null, valorTotal: null, lotes: [],
    }] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} podeLancar />);
    expect(await screen.findByText("Motivo: Motivo não registrado")).toBeTruthy();
    expect(screen.getByText("2 mL perdidos")).toBeTruthy();
    expect(screen.getByText("Sítio: Sítio não registrado")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Criar correção" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Estoque" })).toBeNull();
  });
  it("mantém a correção comum nas operações canceladas sem perda", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, status: "CANCELADA", perdas: [] });
    const onCorrigir = vi.fn();
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={onCorrigir} podeLancar />);
    fireEvent.click(await screen.findByRole("button", { name: "Criar correção" }));
    expect(onCorrigir).toHaveBeenCalledWith(expect.objectContaining({ id: uid(6), status: "CANCELADA" }));
    expect(screen.queryByText(/Para lançar uma nova perda/)).toBeNull();
  });
  it("abre uma página própria e revisa os efeitos antes de cancelar", async () => {
    obterOperacao.mockResolvedValue(operacao);
    estornarOperacao.mockResolvedValue({ ...operacao, status: "CANCELADA" });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} podeLancar />);
    expect(await screen.findByRole("heading", { name: "Compra de ração" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar operação" }));
    expect(screen.getByText(/Reverter 1 movimento de estoque/)).toBeTruthy();
    expect(screen.getByText(/Estornar 1 transação financeira/)).toBeTruthy();
    const confirmar = screen.getByRole("button", { name: "Confirmar cancelamento" });
    expect((confirmar as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Motivo do cancelamento"), { target: { value: "Nota fiscal incorreta" } });
    fireEvent.click(confirmar);
    await waitFor(() => expect(estornarOperacao).toHaveBeenCalledWith(uid(6), "Nota fiscal incorreta"));
  });

  it("não oferece ações destrutivas sem a permissão de lançar", async () => {
    obterOperacao.mockResolvedValue(operacao);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} podeLancar={false} />);
    expect(await screen.findByRole("heading", { name: "Compra de ração" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancelar operação" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Estornar pagamento/ })).toBeNull();
  });

  it("não anuncia reversão física para movimentos já estornados", async () => {
    obterOperacao.mockResolvedValue({ ...operacao, movimentosEstoque: [
      { ...operacao.movimentosEstoque[0], status: "REVERTIDO", revertidoPor: { id: uid(2) } },
      { ...operacao.movimentosEstoque[0], id: uid(2), seq: 2, tipo: "SAIDA", reversaoDeId: uid(1) },
    ] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} podeLancar />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar operação" }));
    expect(screen.queryByText(/Reverter .* movimento.* de estoque/)).toBeNull();
  });
});

describe("OperacaoFinanceiraDetalhe — detalhe da parcela", () => {
  it.each(["CONTAS", "GASTOS"] as const)("mostra o original, pago e restante no cartão parcial em %s", async modoFinanceiro => {
    obterOperacao.mockResolvedValue({ ...operacaoComResumo, modoFinanceiro });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compromissos" });
    const parcela = document.querySelector("button.fin-ficha-parcela[data-situacao=PARCIAL]")!;
    const valores = parcela.textContent?.replace(/\s+/g, " ");
    expect(valores).toContain("R$ 100,00");
    expect(valores).toMatch(/Pago\s*R\$ 80,00/);
    expect(valores).toMatch(/Restante a pagar\s*R\$ 20,00/);
  });

  it("usa Recebido para parcial a receber e mantém a ação de estorno", async () => {
    const primeira = operacaoComResumo.compromissos[0];
    const compromisso = { ...primeira, tipo: "RECEBER", liquidacoes: primeira.liquidacoes!.map(item => ({
      ...item, transacao: { ...item.transacao, tipo: "RECEBIMENTO", movimentos: [], semMovimentoConta: true },
    })) };
    obterOperacao.mockResolvedValue({ ...operacaoComResumo, modoFinanceiro: "GASTOS", compromissos: [compromisso] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    const cartao = (await screen.findByText("Parcela 1/2")).closest("button")!;
    expect(cartao.textContent?.replace(/\s+/g, " ")).toMatch(/Recebido\s*R\$ 80,00/);
    fireEvent.click(cartao);
    const dialog = within(screen.getByRole("dialog", { name: "Detalhe da parcela" }));
    expect(dialog.getByText("Recebido").nextElementSibling?.textContent).toMatch(/80,00/);
    expect(dialog.getByText("Restante a receber").nextElementSibling?.textContent).toMatch(/20,00/);
    expect(dialog.getByRole("button", { name: "Estornar recebimento" })).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Ver movimentação" })).toBeNull();
  });

  it.each([
    { tipo: "PAGAR", modoFinanceiro: "CONTAS", rotulo: "Restante a pagar" },
    { tipo: "RECEBER", modoFinanceiro: "GASTOS", rotulo: "Restante a receber" },
  ])("mostra o original da parcela cancelada e rotula zero como $rotulo", async ({ tipo, modoFinanceiro, rotulo }) => {
    const parcela = {
      ...operacaoComResumo.compromissos[0], tipo, status: "CANCELADO",
      valorOriginal: "1000", valorLiquidado: "0", saldoPendente: "1000", saldoExigivel: "0", liquidacoes: [],
    };
    obterOperacao.mockResolvedValue({ ...operacaoComResumo, modoFinanceiro, status: "CANCELADA", compromissos: [parcela] });
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compromissos" });
    const cartao = document.querySelector("button.fin-ficha-parcela[data-situacao=CANCELADO]")!;
    expect(within(cartao as HTMLElement).getAllByText("Cancelado")).toHaveLength(1);
    expect(cartao.textContent?.replace(/\s+/g, " ")).toContain("R$ 1.000,00");
    expect(cartao.textContent?.replace(/\s+/g, " ")).toContain(`${rotulo} R$ 0,00`);
    fireEvent.click(cartao);
    const dialog = within(screen.getByRole("dialog", { name: "Detalhe da parcela" }));
    expect(dialog.getByText("Cancelado")).toBeTruthy();
    expect(dialog.getByText("Valor da parcela").nextElementSibling?.textContent).toMatch(/1\.000,00/);
    expect(dialog.getByText(rotulo).nextElementSibling?.textContent).toMatch(/R\$\s?0,00/);
    expect(dialog.queryByRole("button", { name: /Estornar|Registrar/ })).toBeNull();
  });

  it("preserva o estado e a data da parcela e oculta valores e ações sem verValores", async () => {
    setSessao("teste", { id: 12, nome: "Operador", email: "operador@example.test", papel: "operador", status: "ATIVO", dono: false, abas: ["lancar"], areas: ["financeiro"], flags: ["lancar"] });
    obterOperacao.mockResolvedValue(operacaoComResumo);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    fireEvent.click((await screen.findByText(/\(1\/2\) Compra de ração/)).closest("button")!);
    const dialog = within(screen.getByRole("dialog", { name: "Detalhe da parcela" }));
    expect(dialog.getByText("Valores da parcela ocultos pelo seu perfil.")).toBeTruthy();
    expect(dialog.getByText("05/09/2026")).toBeTruthy();
    expect(dialog.queryByText(/R\$/)).toBeNull();
    expect(dialog.queryByText(/Banco principal/)).toBeNull();
    expect(dialog.queryByRole("button", { name: /Estornar|Registrar pagamento|Ver movimentação/ })).toBeNull();
    expect(screen.queryByText(/R\$/)).toBeNull();
  });

  it("mostra valor/pago/restante e o link da conta abre o movimento correspondente no extrato", async () => {
    obterOperacao.mockResolvedValue(operacaoComResumo);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compra de ração" });
    fireEvent.click(screen.getByText(/\(1\/2\) Compra de ração/).closest("button")!);

    const semNbsp = (texto: string | null | undefined) => texto?.replaceAll(" ", " ");
    const dialog = within(screen.getByRole("dialog", { name: "Detalhe da parcela" }));
    expect(semNbsp(dialog.getByText("Valor da parcela").nextElementSibling?.textContent)).toBe("R$ 100,00");
    expect(semNbsp(dialog.getByText("Pago").nextElementSibling?.textContent)).toBe("R$ 80,00");
    expect(semNbsp(dialog.getByText("Restante a pagar").nextElementSibling?.textContent)).toBe("R$ 20,00");

    fireEvent.click(dialog.getByRole("button", { name: "Ver movimentação" }));
    expect(window.location.pathname + window.location.hash).toBe(`/financeiro/contas/${uid(1)}#movimento-${uid(9)}`);
  });

  it("parcela pendente informa que ainda não há pagamento ou recebimento registrado", async () => {
    obterOperacao.mockResolvedValue(operacaoComResumo);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compra de ração" });
    fireEvent.click(screen.getByText(/\(2\/2\) Compra de ração/).closest("button")!);
    const dialog = within(screen.getByRole("dialog", { name: "Detalhe da parcela" }));
    expect(dialog.getByText(/ainda não tem pagamento ou recebimento registrado/)).toBeTruthy();
    expect(dialog.queryByRole("button", { name: /Estornar/ })).toBeNull();
  });

  it("estorna a liquidação com motivo e fecha o detalhe após recarregar", async () => {
    const [primeiro, segundo] = operacaoComResumo.compromissos;
    const estornado = {
      ...operacaoComResumo,
      compromissos: [{ ...primeiro, status: "PENDENTE", valorLiquidado: "0", saldoPendente: "100", saldoExigivel: "100",
        liquidacoes: primeiro.liquidacoes!.map(item => ({ ...item, transacao: { ...item.transacao, status: "REVERTIDA" } })),
      }, segundo],
    };
    obterOperacao.mockResolvedValueOnce(operacaoComResumo).mockResolvedValueOnce(estornado);
    estornarTransacao.mockResolvedValue({});
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compra de ração" });
    fireEvent.click(screen.getByText(/\(1\/2\) Compra de ração/).closest("button")!);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Detalhe da parcela" })).getByRole("button", { name: "Estornar pagamento" }));

    const estorno = within(screen.getByRole("dialog", { name: "Estornar liquidação" }));
    const confirmar = estorno.getByRole("button", { name: "Confirmar estorno" });
    expect((confirmar as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(estorno.getByLabelText("Motivo do estorno"), { target: { value: "Pagamento em duplicidade" } });
    fireEvent.click(confirmar);

    await waitFor(() => expect(estornarTransacao).toHaveBeenCalledWith(uid(9), "Pagamento em duplicidade"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Detalhe da parcela" })).toBeNull());
    expect(obterOperacao).toHaveBeenCalledTimes(2); // recarrega a operação após o estorno
    fireEvent.click(screen.getByText(/\(1\/2\) Compra de ração/).closest("button")!);
    const detalhe = within(screen.getByRole("dialog", { name: "Detalhe da parcela" }));
    expect(detalhe.getByText("Pago").nextElementSibling?.textContent).toMatch(/0,00/);
    expect(detalhe.getByText("Restante a pagar").nextElementSibling?.textContent).toMatch(/100,00/);
    expect(detalhe.getByText("Revertida")).toBeTruthy();
    expect(detalhe.queryByRole("button", { name: "Estornar pagamento" })).toBeNull();
  });

  it("sem permissão de lançar, não oferece a ação de estornar", async () => {
    obterOperacao.mockResolvedValue(operacaoComResumo);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} podeLancar={false} />);
    await screen.findByRole("heading", { name: "Compra de ração" });
    fireEvent.click(screen.getByText(/\(1\/2\) Compra de ração/).closest("button")!);
    expect(within(screen.getByRole("dialog", { name: "Detalhe da parcela" })).queryByRole("button", { name: /Estornar/ })).toBeNull();
  });
});

describe("OperacaoFinanceiraDetalhe — revisão do cancelamento", () => {
  it("lista os movimentos de estoque com produto/quantidade/unidade reais e o impacto líquido por conta", async () => {
    obterOperacao.mockResolvedValue(operacaoComResumo);
    render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Compra de ração" });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar operação" }));

    const dialog = within(screen.getByRole("dialog", { name: "Cancelar operação" }));
    expect(dialog.getByText(/Reverter entrada de 30 kg de Ração/)).toBeTruthy();
    expect(dialog.getByText(/Banco principal: impacto no saldo \+R\$\s?80,00/)).toBeTruthy();
  });
});

it("mostra erro recuperável e permite tentar carregar a operação novamente", async () => {
  obterOperacao.mockRejectedValueOnce(new Error("Dados da operação indisponíveis")).mockResolvedValue(operacao);
  render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
  expect(await screen.findByText("Dados da operação indisponíveis")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(await screen.findByRole("heading", { name: operacao.descricao! })).toBeTruthy();
  expect(screen.queryByText("Dados da operação indisponíveis")).toBeNull();
});

it("consolida a transação no histórico e preserva o link da movimentação", async () => {
  obterOperacao.mockResolvedValue({ ...operacao, transacoes: [{ ...operacao.transacoes[0], movimentos: [{ id: uid(9), seq: 9, contaId: contaBanco.id, direcao: "SAIDA", valor: "360", conta: contaBanco }] }] });
  render(<OperacaoFinanceiraDetalhe operacaoId={operacao.id} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
  await screen.findByRole("heading", { name: "Compra de ração" });
  expect(screen.getAllByText("Pagamento #1")).toHaveLength(1);
  expect(screen.getAllByRole("link", { name: "Banco principal" })).toHaveLength(1);
  fireEvent.click(screen.getByRole("link", { name: "Banco principal" }));
  expect(window.location.pathname).toBe(`/financeiro/contas/${contaBanco.id}`);
  expect(window.location.hash).toBe(`#movimento-${uid(9)}`);
  expect(screen.getByRole("button", { name: "Estornar pagamento #1" })).toBeTruthy();
});

it("registra pagamento a partir da ficha quando o DTO da parcela só traz o vínculo com a operação", async () => {
  const [primeiro, segundo] = operacaoComResumo.compromissos.map(({ operacao: _operacao, parceiro: _parceiro, ...parcela }) => parcela);
  obterOperacao.mockResolvedValue({ ...operacaoComResumo, propriedadeId: 21, modoFinanceiro: "GASTOS", compromissos: [primeiro, segundo] });
  obterConfiguracaoGastos.mockResolvedValue({ modo: "GASTOS", bancos: ["Sicredi"] });
  liquidarCompromisso.mockResolvedValue({});
  const config = { modosPorPropriedade: { 21: "GASTOS" as const }, contas: [], categorias: [], centrosCusto: [], parceiros: [], produtos: [] };
  render(<OperacaoFinanceiraDetalhe operacaoId={uid(6)} config={config} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
  fireEvent.click((await screen.findByText("Parcela 2/2")).closest("button")!);
  fireEvent.click(within(screen.getByRole("dialog", { name: "Detalhe da parcela" })).getByRole("button", { name: "Registrar pagamento" }));
  const modal = within(await screen.findByRole("dialog", { name: "Registrar pagamento" }));
  expect(modal.getByText(/\(2\/2\) Compra de ração/)).toBeTruthy();
  expect(modal.getByText("Cooperativa")).toBeTruthy();
  expect(modal.queryByRole("combobox", { name: "Conta" })).toBeNull();
  fireEvent.click(modal.getByRole("button", { name: "Confirmar pagamento" }));
  await waitFor(() => expect(liquidarCompromisso).toHaveBeenCalledWith(segundo.id, expect.objectContaining({ valor: 100, chave: expect.any(String) }), 21));
});

it("remove o vínculo bancário cruzado da parcela aberta durante a mudança de modo do banco", async () => {
  const parcela = operacaoComResumo.compromissos[0];
  const liquidacoes = parcela.liquidacoes!.map(liquidacao => ({
    ...liquidacao,
    transacao: {
      ...liquidacao.transacao, propriedadeId: 2,
      movimentos: liquidacao.transacao.movimentos.map(movimento => ({ ...movimento, conta: { ...movimento.conta, propriedadeId: 1 } })),
    },
  }));
  obterOperacao.mockResolvedValue({ ...operacaoComResumo, propriedadeId: 2, modoFinanceiro: "CONTAS", compromissos: [{ ...parcela, propriedadeId: 2, liquidacoes }] });
  const tela = (pendentes: number[]) => <PrivacidadeFinanceiraContexto.Provider value={{
    usuario: "usuario", modos: { 1: "CONTAS", 2: "CONTAS" }, verificando: false,
    revisao: 0, revisoesPorSitio: {}, revisoesCatalogos: {}, pendentes, errosPorSitio: {},
  }}><OperacaoFinanceiraDetalhe operacaoId={uid(6)} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} /></PrivacidadeFinanceiraContexto.Provider>;
  const visao = render(tela([]));
  fireEvent.click((await screen.findByText("Valor da parcela")).closest("button")!);
  const dialog = screen.getByRole("dialog", { name: "Detalhe da parcela" });
  expect(within(dialog).getByText(/Saída em Banco principal/)).toBeTruthy();
  visao.rerender(tela([1]));
  expect(within(dialog).queryByText(/Banco principal/)).toBeNull();
  expect(within(dialog).getByText("Pago")).toBeTruthy();
});

it("estorna a operação de folha conciliada pelo vínculo da baixa e preserva o débito original", async () => {
  const pagamento = {
    ...operacao, id: uid(33), numero: 33, tipo: "PAGAMENTO_FOLHA_SALARIAL", descricao: "Pagamento de folha salarial",
    propriedadeId: 7, data: "2026-12-04", valorTotal: "600.00", itens: [], transacoes: [], movimentosEstoque: [],
    pagamentoFolha: {
      folhaId: uid(34), competencia: "2026-11",
      baixas: [{ itemId: uid(35), vinculoId: uid(36), nome: "Maria Exemplo", valor: "600.00", transacaoId: uid(37), conciliado: true, ativo: true }],
      debitos: [{ transacaoId: uid(37), seq: 37, data: "2026-12-04", valor: "600.00", contaId: null, contaNome: null,
        bancoReferencia: null, formaPagamento: "PIX", conciliado: true, ativo: true }],
    },
  };
  obterOperacao.mockResolvedValue(pagamento);
  estornarOperacao.mockResolvedValue({ ...pagamento, status: "CANCELADA" });
  render(<OperacaoFinanceiraDetalhe operacaoId={pagamento.id} onVoltar={vi.fn()} onAbrir={vi.fn()} onCorrigir={vi.fn()} />);
  const baixas = await screen.findByRole("table", { name: "Baixas por funcionário" });
  expect(within(baixas).getByText("Maria Exemplo")).toBeTruthy();
  expect(within(baixas).getByText("Débito #37")).toBeTruthy();
  expect(within(baixas).getByText("Conciliada")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Estornar pagamento de folha" }));
  const dialogo = screen.getByRole("dialog", { name: "Estornar pagamento de folha" });
  expect(within(dialogo).getByText(/permanecerão no extrato/)).toBeTruthy();
  fireEvent.change(within(dialogo).getByRole("textbox", { name: "Motivo do estorno *" }), { target: { value: "Conciliação indevida" } });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar estorno" }));
  await waitFor(() => expect(estornarOperacao).toHaveBeenCalledWith(pagamento.id, "Conciliação indevida", 7));
  expect(estornarTransacao).not.toHaveBeenCalled();
}, 30_000);

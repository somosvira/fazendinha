// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mudarCampo, opcoesDoCampo } from "../lib/controles.fixture";
import { GastosRecorrentesPage } from "./GastosRecorrentesPage";

const parcelaBase = {
  id: "compromisso-carlos", vencimento: "2026-11-30", situacao: "PARCIAL",
  resumo: { devido: "7000.00", pago: "3400.00", emAberto: "3600.00", pessoas: 3, pendentes: 2 },
};
const folhaBase = {
  id: "folha", competencia: "2026-11", operacaoId: "preparacao",
  resumo: { devido: "7000.00", pago: "3400.00", emAberto: "3600.00" },
  itens: [{
    id: "carlos", vinculoId: "vinculo-carlos", nome: "Carlos Lima", compromissoId: "compromisso-carlos",
    devido: "2400.00", pago: "800.00", emAberto: "1600.00", vencimento: "2026-11-30", situacao: "PARCIAL", operacoes: [], adotado: false, podeRetirar: false,
  }],
  parcelas: [parcelaBase],
  pagina: 1, porPagina: 1, total: 3,
};
const previaBase = {
  itens: [
    { itemId: "carlos", vinculoId: "vinculo-carlos", nome: "Carlos Lima", emAberto: "1600.00", valor: "1600.00" },
    { itemId: "joana", vinculoId: "vinculo-joana", nome: "Joana Luz", emAberto: "2000.00", valor: "2000.00" },
  ],
  total: "3600.00",
};
const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status });

function abrir(modo: "CONTAS" | "GASTOS" = "GASTOS", podeLancar = true) {
  const previa = vi.fn((itens: typeof previaBase.itens) => json(itens.length ? { itens: [previaBase.itens[0]], total: "1600.00" } : previaBase));
  const pagar = vi.fn((_dados: unknown) => json({ operacaoId: "pagamento", numero: 103, valor: "3600.00", data: "2026-12-04", folhaId: "folha" }, 201));
  const requisitar = vi.fn((destino: string, init?: RequestInit) => {
    if (destino.startsWith("/api/financeiro/folha?")) return Promise.resolve(json({ folha: folhaBase, candidatos: [] }));
    if (destino === "/api/financeiro/folha/folha/compromissos/compromisso-carlos") return Promise.resolve(json({ ...parcelaBase, itens: folhaBase.itens }));
    if (destino === "/api/financeiro/folha/folha/previa") return Promise.resolve(previa(JSON.parse(String(init?.body)).itens));
    if (destino === "/api/financeiro/folha/folha/pagamentos") return Promise.resolve(pagar(JSON.parse(String(init?.body))));
    if (destino.startsWith("/api/financeiro/folha/debitos?")) return Promise.resolve(json({ itens: [
      { id: "debito-a", seq: 12, data: "2026-11-29", valor: "3500.00", disponivel: "3000.00", contaNome: "Conta A", descricao: "Pix mensal" },
      { id: "debito-b", seq: 13, data: "2026-11-30", valor: "600.00", disponivel: "600.00", bancoReferencia: "Cooperativa", descricao: "Complemento" },
    ] }));
    if (destino.startsWith("/api/financeiro/folha/folha/operacoes")) return Promise.resolve(json({ itens: [], pagina: 1, porPagina: 25, total: 0 }));
    if (destino === "/api/financeiro/folha/recorrencia") return Promise.resolve(json({ habilitada: false, diaVencimento: 5, antecedenciaDias: 2 }));
    if (destino === "/api/financeiro/configuracao-gastos") return Promise.resolve(json({ modo, bancos: [], versao: "1" }));
    if (destino === "/api/financeiro/contas") return Promise.resolve(json([
      { id: "conta-a", nome: "Conta A", ativo: true, propriedadeId: 7 },
      { id: "conta-b", nome: "Conta B", ativo: true, propriedadeId: 7 },
    ]));
    return Promise.resolve(json([]));
  });
  vi.stubGlobal("fetch", requisitar);
  render(<GastosRecorrentesPage propriedadeId={7} podeLancar={podeLancar} podeAbrirOperacao onNav={vi.fn()} />);
  return { previa, pagar, requisitar };
}

beforeEach(() => window.history.replaceState(null, "", "/financeiro/gastos-recorrentes?competencia=2026-11"));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Folha de pagamento", () => {
  it.each([360, 1024])("exibe equipe e situação sem solicitar detalhes financeiros no perfil sem valores a %i px", async largura => {
    vi.stubGlobal("innerWidth", largura);
    const requisitar = vi.fn(() => Promise.resolve(json({ folha: null, candidatos: [], situacoes: {
      itens: [{ id: "a", nome: "Ana", funcao: "Ordenha", situacao: "LIQUIDADO", vencimento: "2026-11-30" }],
      pagina: 1, porPagina: 20, total: 1,
    } })));
    vi.stubGlobal("fetch", requisitar);
    render(<GastosRecorrentesPage propriedadeId={7} podeVerValores={false} podeAbrirOperacao={false} onNav={vi.fn()} />);
    expect(await screen.findByText("Ana")).toBeTruthy();
    expect(screen.getByText("Pago")).toBeTruthy();
    expect(screen.getByText("30/11/2026")).toBeTruthy();
    expect(screen.queryByText(/R\$|Pagar todos|Preparar folha|Configurar folha/)).toBeNull();
    expect(requisitar).toHaveBeenCalledOnce();
  });

  it("carrega a equipe apenas pelo vencimento e identifica o pagamento parcial também na tabela", async () => {
    const { requisitar } = abrir();
    const equipe = within(await screen.findByRole("table", { name: "Funcionários da folha" }));
    expect(equipe.getByText("Parcial")).toBeTruthy();
    const chamadas = requisitar.mock.calls.map(([url]) => url).filter(url => url.startsWith("/api/financeiro/folha"));
    expect(chamadas).toEqual([
      "/api/financeiro/folha?competencia=2026-11&pagina=1&itens=nenhum",
      "/api/financeiro/folha/folha/compromissos/compromisso-carlos",
    ]);
  });

  it("abre as ações pelo estado do resumo móvel, com devido e saldo parcial", async () => {
    vi.stubGlobal("innerWidth", 320);
    const { pagar } = abrir();
    const equipe = within(await screen.findByRole("list", { name: "Funcionários da folha" }));
    expect(equipe.getByText("Carlos Lima")).toBeTruthy();
    expect(equipe.getByText("R$ 2.400,00")).toBeTruthy();
    expect(equipe.getByText("Falta R$ 1.600,00")).toBeTruthy();
    expect(equipe.queryByText(/Cargo|800,00|Em aberto/)).toBeNull();
    const acoes = equipe.getByRole("button", { name: /Ações para Carlos Lima/ });
    expect(within(acoes).getByText("Parcial")).toBeTruthy();
    fireEvent.keyDown(acoes, { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Registrar pagamento" })).toBeTruthy();
    expect(pagar).not.toHaveBeenCalled();
  });

  it("mantém o estado sem menu quando o funcionário não tem ações no celular", async () => {
    vi.stubGlobal("innerWidth", 360);
    abrir("GASTOS", false);
    const equipe = within(await screen.findByRole("list", { name: "Funcionários da folha" }));
    expect(equipe.getByText("Parcial")).toBeTruthy();
    expect(equipe.queryByRole("button")).toBeNull();
  });

  it.each([false, true])("a linha de pagamentos abre por teclado só com acesso à operação (%s)", async podeAbrir => {
    const pagamento = { id: "salario", numero: 103, data: "2026-11-29", valor: "800.00", status: "CONFIRMADA" };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.startsWith("/api/financeiro/folha?")) return json({ folha: folhaBase, candidatos: [] });
      if (url.includes("/operacoes?")) return json({ itens: [pagamento], pagina: 1, porPagina: 15, total: 1 });
      return json({ ...parcelaBase, itens: folhaBase.itens });
    }));
    render(<GastosRecorrentesPage propriedadeId={7} podeAbrirOperacao={podeAbrir} onNav={vi.fn()} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Pagamentos" }));
    const linha = (await screen.findByText("OP-0103")).closest("tr")!;
    expect(linha.tabIndex).toBe(podeAbrir ? 0 : -1);
    fireEvent.keyDown(linha, { key: "Enter" });
    expect(window.location.pathname).toBe(podeAbrir ? "/financeiro/operacoes/salario" : "/financeiro/gastos-recorrentes");
    if (podeAbrir) {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("propriedadeId")).toBe("7");
      expect(params.get("returnTo")).toContain("compromissoId=compromisso-carlos");
    }
  });

  it.each([360, 1024])("abre o pagamento quitado em um gesto somente quando a operação é única a %i px", async largura => {
    vi.stubGlobal("innerWidth", largura);
    const pagamento = { id: "salario", numero: 103, data: "2026-11-29", valor: "2400.00", status: "CONFIRMADA" };
    const pago = { ...folhaBase.itens[0], situacao: "LIQUIDADO", pago: "2400.00", emAberto: "0.00", operacoes: [pagamento] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.startsWith("/api/financeiro/folha?") ? { folha: folhaBase, candidatos: [] } : {
      ...parcelaBase, itens: [pago, { ...pago, id: "outra", nome: "Ana Lima", operacoes: [pagamento, { ...pagamento, id: "outro" }] }],
    })));
    render(<GastosRecorrentesPage propriedadeId={7} podeAbrirOperacao onNav={vi.fn()} />);
    fireEvent.click(await screen.findByText("Ana Lima"));
    expect(window.location.pathname).toBe("/financeiro/gastos-recorrentes");
    fireEvent.click(screen.getByText("Carlos Lima"));
    expect(window.location.pathname).toBe("/financeiro/operacoes/salario");
  });

  it.each([false, true])("controla o acesso pelo resumo móvel de pagamentos da folha (abrir operação %s)", async podeAbrir => {
    vi.stubGlobal("innerWidth", 360);
    const pagamento = { id: "pagamento", numero: 103, data: "2026-11-29", valor: "800.00", contaNome: "Conta A", status: "CONFIRMADA" };
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url.startsWith("/api/financeiro/folha?")) return Promise.resolve(json({ folha: folhaBase, candidatos: [] }));
      if (url.includes("/operacoes?")) return Promise.resolve(json({ itens: [pagamento], pagina: 1, porPagina: 25, total: 1 }));
      return Promise.resolve(json({ ...parcelaBase, itens: [{ ...folhaBase.itens[0], operacoes: [pagamento] }] }));
    }));
    render(<GastosRecorrentesPage propriedadeId={7} podeAbrirOperacao={podeAbrir} onNav={vi.fn()} />);
    const equipe = within(await screen.findByRole("list", { name: "Funcionários da folha" }));
    expect(equipe.queryByRole("button", { name: /Ações para Carlos Lima/ }) !== null).toBe(podeAbrir);
    fireEvent.click(screen.getByRole("tab", { name: "Pagamentos" }));
    const lista = within(await screen.findByRole("list", { name: "Operações da folha" }));
    expect(lista.getByText("OP-0103")).toBeTruthy();
    expect(lista.getByText("R$ 800,00")).toBeTruthy();
    expect(lista.queryByRole("button", { name: /OP-0103/ }) !== null).toBe(podeAbrir);
  });

  it("permite consultar valores sem oferecer ações de lançamento ao perfil somente leitura", async () => {
    const { previa, pagar } = abrir("GASTOS", false);
    expect(await screen.findByText("Carlos Lima")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pagar todos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Configurar folha" })).toBeNull();
    const acoes = screen.queryByRole("button", { name: "Ações para Carlos Lima" });
    if (acoes) {
      fireEvent.keyDown(acoes, { key: "Enter" });
      expect(screen.queryByRole("menuitem", { name: "Registrar pagamento" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Corrigir valor devido" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Retirar da folha" })).toBeNull();
    }
    expect(previa).not.toHaveBeenCalled();
    expect(pagar).not.toHaveBeenCalled();
  });

  it("usa os totais para navegar sem iniciar pagamento e oferece apenas meses", async () => {
    const { pagar } = abrir();
    expect(screen.getByRole("heading", { name: "Folha de pagamento" })).toBeTruthy();
    await screen.findByText("Parcialmente paga");
    expect(screen.queryByRole("tab", { name: "Composição" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Configurar folha" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Já pago/ }));
    expect(screen.getByRole("tab", { name: "Pagamentos" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Falta pagar/ }));
    expect(screen.getByRole("tab", { name: "Equipe" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("combobox", { name: "Situação" }).textContent).toContain("Pendente");
    fireEvent.click(screen.getByRole("button", { name: /Devido aos funcionários/ }));
    expect(screen.getByRole("combobox", { name: "Situação" }).textContent).toContain("Todos");
    fireEvent.click(screen.getByRole("button", { name: /Competência: Novembro de 2026/ }));
    const meses = await screen.findByRole("group", { name: "Meses" });
    expect(within(meses).getAllByRole("button")).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "Próximo ano" }));
    fireEvent.click(screen.getByRole("button", { name: "Janeiro de 2027" }));
    expect(window.location.search).toContain("competencia=2027-01");
    expect(pagar).not.toHaveBeenCalled();
  });

  it("abre a configuração na central financeira com os vencimentos da competência", async () => {
    window.history.replaceState(null, "", "/configuracoes/financeiro/folha?competencia=2026-11");
    abrir();
    expect(screen.getByRole("heading", { name: "Configurar folha" })).toBeTruthy();
    expect(await screen.findByRole("combobox", { name: "Vencimento no mês seguinte" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Vencimentos da competência" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pagar todos" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Voltar para Configurações" }));
    expect(window.location.pathname).toBe("/configuracoes/financeiro");
    expect(window.location.search).toContain("competencia=2026-11");
  });

  it("confirma o lote das várias páginas com uma saída e conserva a competência no link para a OP", async () => {
    const { previa, pagar, requisitar } = abrir();
    await screen.findByText(/48,6% pago/);
    fireEvent.click(screen.getByRole("button", { name: "Pagar todos" }));
    const modal = await screen.findByRole("dialog", { name: "Pagar todos" });
    expect(await within(modal).findByRole("checkbox", { name: /Joana Luz/ })).toBeTruthy();
    expect(within(modal).queryByRole("combobox", { name: "Registro da saída" })).toBeNull();
    expect(within(modal).getByRole("checkbox", { name: "Registrar uma saída por funcionário" }).getAttribute("aria-checked")).toBe("false");
    expect(previa).toHaveBeenCalledWith([]);
    const confirmar = within(modal).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
    await waitFor(() => expect(confirmar.disabled).toBe(false));
    fireEvent.click(confirmar);
    await screen.findByText(/pagos na folha/);
    expect(pagar).toHaveBeenCalledWith({
      chave: expect.any(String), compromissoId: parcelaBase.id, folhaInteira: true,
      itens: [{ itemId: "carlos", valor: "1600.00", saldoEsperado: "1600.00" }, { itemId: "joana", valor: "2000.00", saldoEsperado: "2000.00" }],
      debitos: [{ data: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), formaPagamento: "PIX", alocacoes: [{ itemId: "carlos", valor: "1600.00" }, { itemId: "joana", valor: "2000.00" }] }],
    });
    expect(requisitar).toHaveBeenCalledWith("/api/financeiro/folha/folha/pagamentos", expect.objectContaining({ headers: expect.objectContaining({ "X-Propriedade-Id": "7" }) }));
    const href = screen.getByRole("link", { name: "Abrir OP-0103" }).getAttribute("href")!;
    expect(new URL(href, window.location.href).searchParams.get("returnTo")).toBe("/financeiro/gastos-recorrentes?competencia=2026-11&compromissoId=compromisso-carlos&propriedadeId=7");
  }, 30_000);

  it("registra só as pessoas selecionadas no vencimento aberto", async () => {
    const { pagar } = abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Pagar todos" }));
    const modal = await screen.findByRole("dialog", { name: "Pagar todos" });
    const selecionarTodos = await within(modal).findByRole("checkbox", { name: "Selecionar todos" });
    const joana = within(modal).getByRole("checkbox", { name: /Joana Luz/ });
    const carlos = within(modal).getByRole("checkbox", { name: /Carlos Lima/ });
    expect(selecionarTodos.getAttribute("aria-checked")).toBe("true");
    expect(joana.getAttribute("aria-checked")).toBe("true");
    expect(carlos.getAttribute("aria-checked")).toBe("true");
    expect(within(modal).getByText("2 de 2 selecionados")).toBeTruthy();
    expect(within(modal).getByText(/Saída de R\$\s*3\.600,00/)).toBeTruthy();
    fireEvent.click(selecionarTodos);
    expect(selecionarTodos.getAttribute("aria-checked")).toBe("false");
    expect(joana.getAttribute("aria-checked")).toBe("false");
    expect(carlos.getAttribute("aria-checked")).toBe("false");
    expect((within(modal).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(carlos);
    expect(selecionarTodos.getAttribute("aria-checked")).toBe("mixed");
    fireEvent.click(selecionarTodos);
    expect(selecionarTodos.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(joana);
    expect(selecionarTodos.getAttribute("aria-checked")).toBe("mixed");
    expect(within(modal).getByText("1 de 2 selecionados")).toBeTruthy();
    expect(within(modal).getByText(/Saída de R\$\s*1\.600,00/)).toBeTruthy();
    const confirmar = within(modal).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
    await waitFor(() => expect(confirmar.disabled).toBe(false));
    fireEvent.click(confirmar);
    await waitFor(() => expect(pagar).toHaveBeenCalled());
    const corpo = pagar.mock.calls[0][0] as { compromissoId: string; folhaInteira?: boolean; itens: unknown[] };
    expect(corpo.compromissoId).toBe(parcelaBase.id);
    expect(corpo.folhaInteira).toBeUndefined();
    expect(corpo.itens).toEqual([{ itemId: "carlos", valor: "1600.00", saldoEsperado: "1600.00" }]);
  }, 30_000);

  it("exige nova conferência após saldo concorrente e preserva a chave quando a mesma confirmação é reenviada", async () => {
    const { previa, pagar } = abrir();
    pagar.mockImplementationOnce(() => json({ error: "Saldo alterado", code: "SALDO_ALTERADO", saldos: [{ itemId: "carlos", emAberto: "1500.00" }] }, 409))
      .mockImplementationOnce(() => json({ error: "Tente novamente" }, 503));
    previa.mockImplementationOnce(() => json(previaBase)).mockImplementationOnce(() => json({
      total: "3500.00", itens: [{ ...previaBase.itens[0], valor: "1500.00", emAberto: "1500.00" }, previaBase.itens[1]],
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Pagar todos" }));
    const modal = await screen.findByRole("dialog");
    const confirmar = within(modal).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
    await waitFor(() => expect(confirmar.disabled).toBe(false));
    fireEvent.click(confirmar);
    expect(await within(modal).findByText(/Carlos Lima · Em aberto/)).toBeTruthy();
    expect(confirmar.disabled).toBe(true);
    fireEvent.click(within(modal).getByRole("button", { name: "Revisar saldos" }));
    await waitFor(() => expect(confirmar.disabled).toBe(false));
    fireEvent.click(confirmar);
    await within(modal).findByText("Tente novamente");
    fireEvent.click(confirmar);
    await screen.findByText(/pagos na folha/);
    const [inicial, corrigida, repetida] = pagar.mock.calls.map(([dados]) => dados);
    expect(inicial).not.toEqual(corrigida);
    expect(repetida).toEqual(corrigida);
    expect(corrigida).toMatchObject({ itens: expect.arrayContaining([{ itemId: "carlos", valor: "1500.00", saldoEsperado: "1500.00" }]) });
  }, 30_000);

  it("confirma o saldo integral individual e descarta um diálogo cancelado sem registrar pagamento", async () => {
    const { previa, pagar } = abrir();
    const botao = await screen.findByRole("button", { name: "Ações para Carlos Lima" });
    fireEvent.keyDown(botao, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Registrar pagamento" }));
    let modal = await screen.findByRole("dialog", { name: "Registrar pagamento" });
    fireEvent.click(within(modal).getByRole("button", { name: "Cancelar" }));
    expect(pagar).not.toHaveBeenCalled();
    fireEvent.keyDown(botao, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Registrar pagamento" }));
    modal = await screen.findByRole("dialog", { name: "Registrar pagamento" });
    expect(within(modal).queryByRole("textbox", { name: /Valor a baixar/ })).toBeNull();
    expect(within(modal).queryByRole("checkbox", { name: "Registrar uma saída por funcionário" })).toBeNull();
    expect(within(modal).queryByRole("checkbox", { name: "Selecionar todos" })).toBeNull();
    expect(within(modal).queryByRole("combobox", { name: "Registro da saída" })).toBeNull();
    await within(modal).findByRole("button", { name: "Já lancei no Financeiro · Vincular saída" });
    const confirmar = within(modal).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
    await waitFor(() => expect(confirmar.disabled).toBe(false));
    fireEvent.click(confirmar);
    await waitFor(() => expect(pagar).toHaveBeenCalledTimes(1));
    expect(previa).toHaveBeenLastCalledWith([{ itemId: "carlos" }]);
    expect(pagar).toHaveBeenCalledWith(expect.objectContaining({ itens: [{ itemId: "carlos", valor: "1600.00", saldoEsperado: "1600.00" }] }));
  }, 30_000);

  it("inclui um vínculo que ficou de fora sem substituir a folha já preparada", async () => {
    const vinculo = { vinculoId: "vinculo-novo", nome: "Lia Exemplo", funcao: "Ordenha", remuneracaoBase: "2150.00", unidade: "MES" };
    const complementar = vi.fn((_dados: unknown) => json({ id: folhaBase.id, competencia: folhaBase.competencia }));
    vi.stubGlobal("fetch", vi.fn((destino: string, init?: RequestInit) => {
      if (destino.startsWith("/api/financeiro/folha?")) return Promise.resolve(json({ folha: { ...folhaBase, parcelas: [{ ...parcelaBase, resumo: { ...parcelaBase.resumo, pago: "7000.00", emAberto: "0.00", pendentes: 0 } }] }, candidatos: [vinculo] }));
      if (destino === "/api/financeiro/folha/folha/itens") return Promise.resolve(complementar(JSON.parse(String(init?.body))));
      return Promise.resolve(json({ itens: [], pagina: 1, porPagina: 25, total: 0 }));
    }));
    render(<GastosRecorrentesPage propriedadeId={7} podeLancar podeAbrirOperacao onNav={vi.fn()} />);
    expect(await screen.findByText("Quitado")).toBeTruthy();
    expect(screen.getByText("1 funcionário disponível para conferir e incluir nesta competência.")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Incluir funcionários" }));
    const modal = await screen.findByRole("dialog", { name: "Incluir funcionários na folha" });
    fireEvent.change(within(modal).getByRole("textbox", { name: "Valor líquido de Lia Exemplo" }), { target: { value: "1700,00" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar inclusão" }));
    await waitFor(() => expect(complementar).toHaveBeenCalledWith({
      chave: expect.any(String),
      itens: [{ vinculoId: vinculo.vinculoId, devido: "1700.00", vencimento: "2026-11-30" }],
    }));
  }, 30_000);

  it("mostra a pessoa e o motivo quando a competência tem apenas pendências de recorrência", async () => {
    vi.stubGlobal("fetch", vi.fn((destino: string) => Promise.resolve(json(destino.startsWith("/api/financeiro/folha?") ? {
      folha: null,
      candidatos: [{ vinculoId: "vinculo-pendente", nome: "Lia Exemplo", funcao: null, remuneracaoBase: null, unidade: null, pendenciaRecorrencia: "Valor líquido não confirmado" }],
    } : []))));
    render(<GastosRecorrentesPage propriedadeId={7} podeLancar podeAbrirOperacao onNav={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Conferir pendências da folha" }));
    const modal = within(await screen.findByRole("dialog", { name: "Preparar folha" }));
    expect(modal.getByText("Lia Exemplo")).toBeTruthy();
    expect(modal.getByText(/Valor líquido não confirmado/)).toBeTruthy();
  }, 30_000);

  it("reabre o compromisso escolhido ao remarcar a pessoa e exige conferir o valor atualizado", async () => {
    const vinculo = { vinculoId: "vinculo-novo", nome: "Lia Exemplo", unidade: "MES" };
    const compromisso = { id: "adotado", seq: 19, devido: "1250.00", pago: "350.00", emAberto: "900.00", vencimento: "2026-11-28", descricao: "Salário de novembro" };
    const consultarObrigacoes = vi.fn().mockReturnValueOnce(json({ itens: [compromisso] }))
      .mockReturnValueOnce(json({ itens: [{ ...compromisso, devido: "1350.00", emAberto: "1000.00" }] }));
    const preparar = vi.fn((_dados: unknown) => json({ id: "folha" }));
    vi.stubGlobal("fetch", vi.fn((destino: string, init?: RequestInit) => {
      if (destino.startsWith("/api/financeiro/folha?")) return Promise.resolve(json({ folha: null, candidatos: [vinculo] }));
      if (destino.startsWith("/api/financeiro/folha/obrigacoes?")) return Promise.resolve(consultarObrigacoes());
      if (destino === "/api/financeiro/folha/preparacao") return Promise.resolve(preparar(JSON.parse(String(init?.body))));
      return Promise.resolve(json([]));
    }));
    render(<GastosRecorrentesPage propriedadeId={7} podeLancar podeAbrirOperacao onNav={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Preparar folha" }));
    const modal = await screen.findByRole("dialog", { name: "Preparar folha" });
    fireEvent.click(within(modal).getByRole("button", { name: "Vincular compromisso existente" }));
    mudarCampo(await within(modal).findByRole("combobox", { name: "Compromisso existente" }), { target: { value: compromisso.id } });
    const incluir = within(modal).getByRole("checkbox", { name: "Incluir Lia Exemplo" });
    fireEvent.click(incluir);
    fireEvent.click(incluir);

    const confirmar = within(modal).getByRole("button", { name: "Confirmar preparação" }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    const seletor = await within(modal).findByRole("combobox", { name: "Compromisso existente" });
    expect(seletor.textContent).toContain("#19");
    expect(seletor.textContent).toMatch(/1\.350,00/);
    expect(confirmar.disabled).toBe(true);
    expect(preparar).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole("button", { name: "Usar dados atualizados" }));
    await waitFor(() => expect(confirmar.disabled).toBe(false));
    fireEvent.click(confirmar);
    await waitFor(() => expect(preparar).toHaveBeenCalledWith({
      chave: expect.any(String), competencia: "2026-11",
      itens: [{ vinculoId: vinculo.vinculoId, compromissoId: compromisso.id, devido: "1350.00", vencimento: compromisso.vencimento }],
    }));
  }, 30_000);

  it("concilia dois débitos, distribui por funcionário e bloqueia a soma acima do saldo disponível", async () => {
    const { pagar } = abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Pagar todos" }));
    const modal = await screen.findByRole("dialog");
    const vincular = await within(modal).findByRole("button", { name: "Já lancei no Financeiro · Vincular saída" });
    mudarCampo(await within(modal).findByRole("combobox", { name: "Forma de pagamento" }), { target: { value: "DINHEIRO" } });
    fireEvent.click(vincular);
    expect(await within(modal).findByRole("button", { name: "Confirmar conciliação" })).toBeTruthy();
    expect(within(modal).queryByRole("combobox", { name: "Forma de pagamento" })).toBeNull();
    fireEvent.click(within(modal).getByRole("button", { name: "Registrar nova saída" }));
    expect((await within(modal).findByRole("combobox", { name: "Forma de pagamento" })).textContent).toContain("Dinheiro");
    expect(within(modal).getByRole("button", { name: "Confirmar pagamento" })).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Já lancei no Financeiro · Vincular saída" }));
    const padrao = await within(modal).findByRole("combobox", { name: "Débito para todo o lote" });
    expect(opcoesDoCampo(padrao)).toEqual(expect.arrayContaining([expect.stringContaining("Conta A · Pix mensal")]));
    mudarCampo(padrao, { target: { value: "debito-a" } });
    expect(await within(modal).findByText(/Débito #12 com.*disponíveis/)).toBeTruthy();
    const confirmar = within(modal).getByRole("button", { name: "Confirmar conciliação" }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);

    fireEvent.click(within(modal).getByRole("button", { name: "Ajustar débito existente de Joana Luz" }));
    fireEvent.click(within(modal).getByRole("button", { name: "Adicionar débito para Joana Luz" }));
    fireEvent.change(within(modal).getByRole("textbox", { name: "Valor do débito 1 de Joana Luz" }), { target: { value: "1400,00" } });
    mudarCampo(within(modal).getByRole("combobox", { name: "Débito 2 de Joana Luz" }), { target: { value: "debito-b" } });
    fireEvent.change(within(modal).getByRole("textbox", { name: "Valor do débito 2 de Joana Luz" }), { target: { value: "600,00" } });
    expect(confirmar.disabled).toBe(false);
    fireEvent.click(confirmar);

    await waitFor(() => expect(pagar).toHaveBeenCalledWith({ chave: expect.any(String), compromissoId: parcelaBase.id, folhaInteira: true,
      itens: [{ itemId: "carlos", valor: "1600.00", saldoEsperado: "1600.00" }, { itemId: "joana", valor: "2000.00", saldoEsperado: "2000.00" }],
      debitos: [
        { transacaoId: "debito-a", data: "2026-11-29", alocacoes: [{ itemId: "carlos", valor: "1600.00" }, { itemId: "joana", valor: "1400.00" }] },
        { transacaoId: "debito-b", data: "2026-11-30", alocacoes: [{ itemId: "joana", valor: "600.00" }] },
      ],
    }));
  }, 30_000);

  it("permite baixar uma folha acima do limite de confirmação em lotes", async () => {
    const { previa, pagar } = abrir();
    const itens = Array.from({ length: 501 }, (_, i) => ({ itemId: `item-${i}`, nome: `Pessoa ${i}`, valor: "1.00", emAberto: "1.00" }));
    previa.mockReturnValue(json({ total: "501.00", itens }));
    fireEvent.click(await screen.findByRole("button", { name: "Pagar todos" }));
    const modal = await screen.findByRole("dialog");
    expect(await within(modal).findByText(/até 500 das 501 pessoas/)).toBeTruthy();
    const confirmar = within(modal).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
    await waitFor(() => expect(confirmar.disabled).toBe(false));
    fireEvent.click(confirmar);
    await waitFor(() => expect(pagar).toHaveBeenCalledTimes(1));
    const corpo = pagar.mock.calls[0][0] as { folhaInteira?: boolean; itens: typeof itens; debitos: { alocacoes: unknown[] }[] };
    expect(corpo.folhaInteira).toBeUndefined();
    expect(corpo.itens.map(i => i.itemId)).toEqual(itens.slice(0, 500).map(i => i.itemId));
    expect(corpo.debitos[0].alocacoes).toHaveLength(500);
  }, 30_000);

  it("retira o vínculo elegível de um compromisso adotado com motivo e resguarda os dados da origem", async () => {
    const retirar = vi.fn((_dados: unknown) => json({ id: "carlos", retiradoEm: "2026-12-03T12:00:00.000Z" }));
    vi.stubGlobal("fetch", vi.fn((destino: string, init?: RequestInit) => {
      if (destino.startsWith("/api/financeiro/folha?")) return Promise.resolve(json({
        folha: { ...folhaBase, itens: retirar.mock.calls.length ? [] : [{ ...folhaBase.itens[0], adotado: true, podeRetirar: true }] }, candidatos: [],
      }));
      if (destino === "/api/financeiro/folha/folha/compromissos/compromisso-carlos") return Promise.resolve(json({
        ...parcelaBase, itens: retirar.mock.calls.length ? [] : [{ ...folhaBase.itens[0], adotado: true, podeRetirar: true }],
      }));
      if (destino === "/api/financeiro/folha/folha/itens/carlos/retirada" && init?.method === "POST") return Promise.resolve(retirar(JSON.parse(String(init.body))));
      return Promise.resolve(json({ itens: [], pagina: 1, porPagina: 25, total: 0 }));
    }));
    render(<GastosRecorrentesPage propriedadeId={7} podeLancar podeAbrirOperacao onNav={vi.fn()} />);
    expect(await screen.findByText("Compromisso de outra operação")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: "Ações para Carlos Lima" }), { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: "Corrigir valor devido" })).toBeNull();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Retirar da folha" }));
    const modal = await screen.findByRole("dialog", { name: "Retirar da folha" });
    expect(within(modal).getByText(/pagamentos anteriores ficam na operação original/)).toBeTruthy();
    fireEvent.change(within(modal).getByRole("textbox", { name: /Motivo da retirada/ }), { target: { value: "Compromisso do mês errado" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar retirada" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Retirar da folha" })).toBeNull());
    expect(retirar).toHaveBeenCalledWith({ devidoEsperado: "2400.00", vencimentoEsperado: "2026-11-30", motivo: "Compromisso do mês errado" });
  }, 30_000);

  it("confirma débitos com contas individuais sem obrigar uma conta padrão", async () => {
    const { pagar, requisitar } = abrir("CONTAS");
    fireEvent.click(await screen.findByRole("button", { name: "Pagar todos" }));
    const modal = await screen.findByRole("dialog");
    await within(modal).findByRole("combobox", { name: "Conta de saída" });
    expect(requisitar).toHaveBeenCalledWith("/api/financeiro/contas", expect.objectContaining({
      headers: expect.objectContaining({ "X-Propriedade-Id": "7" }),
    }));
    expect(requisitar.mock.calls.some(([rota]) => rota.startsWith("/api/financeiro/configuracoes"))).toBe(false);
    fireEvent.click(within(modal).getByRole("checkbox", { name: "Registrar uma saída por funcionário" }));
    expect(await within(modal).findByRole("combobox", { name: "Conta padrão" })).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Ajustar débito de Carlos Lima" }));
    mudarCampo(within(modal).getByRole("combobox", { name: "Conta de saída de Carlos Lima" }), { target: { value: "conta-a" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Ajustar débito de Joana Luz" }));
    mudarCampo(within(modal).getByRole("combobox", { name: "Conta de saída de Joana Luz" }), { target: { value: "conta-b" } });

    fireEvent.click(within(modal).getByRole("checkbox", { name: /Joana Luz/ }));
    fireEvent.click(within(modal).getByRole("checkbox", { name: /Joana Luz/ }));
    expect(within(modal).getByRole("combobox", { name: "Conta de saída de Joana Luz" }).textContent).toContain("Conta B");
    const confirmar = within(modal).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
    expect(confirmar.form?.checkValidity()).toBe(true);
    fireEvent.click(confirmar);
    await waitFor(() => expect(pagar).toHaveBeenCalledTimes(1));
    expect(pagar).toHaveBeenCalledWith(expect.objectContaining({
      folhaInteira: true,
      debitos: [
        expect.objectContaining({ contaId: "conta-a", alocacoes: [{ itemId: "carlos", valor: "1600.00" }] }),
        expect.objectContaining({ contaId: "conta-b", alocacoes: [{ itemId: "joana", valor: "2000.00" }] }),
      ],
    }));
  }, 30_000);
});

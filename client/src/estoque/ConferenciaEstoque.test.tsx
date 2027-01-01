// @vitest-environment jsdom
import { executarComGuardaNavegacao, instalarGuardaHistorico } from "@/navegacaoGuardada";
import { alterarControle } from "@/lib/controles.fixture";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConferenciaEstoque, diferencaDaLinha, lerNumero } from "./ConferenciaEstoque";
import { ApiError, confirmarAjusteConferencia, listarPartidasProduto, previaAjusteEstoque, type LoteProdutoDTO, type PreviaAjusteDTO, type SaldoDTO } from "./api";
import { setPropriedadeAtiva } from "../propriedadeScope";
import { podeVerValoresFinanceiros } from "@/financeiro/permissoes";

vi.mock("../lib/auth", async original => ({ ...(await original<typeof import("../lib/auth")>()), getUsuario: () => ({ id: 4, nome: "Ana Souza" }) }));
vi.mock("@/financeiro/permissoes", () => ({ podeVerValoresFinanceiros: vi.fn(() => true) }));
vi.mock("./api", async original => ({ ...(await original<typeof import("./api")>()), previaAjusteEstoque: vi.fn(), confirmarAjusteConferencia: vi.fn(), listarPartidasProduto: vi.fn() }));

const saldo = (over: Partial<SaldoDTO>): SaldoDTO => ({
  produtoId: "p1", nome: "Azium", materialGeneticoId: null, categoria: null, unidade: "UN", centrosCusto: [], saldo: 2,
  custoMedio: 27.5, valor: 55, minimoEstoque: null, abaixoMinimo: false, unidadeContagem: "frasco", ...over,
} as SaldoDTO);
const previa = (over: Partial<PreviaAjusteDTO>): PreviaAjusteDTO => ({
  saldoAnterior: 2, saldoNovo: 6, diferenca: 4, saldoMudou: false, semBase: false, estimado: false, valorTotal: 110, custoUnitario: 27.5, impedimento: null, ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.mocked(podeVerValoresFinanceiros).mockReturnValue(true);
  vi.mocked(previaAjusteEstoque).mockImplementation(async input => previa({ diferenca: input.diferenca!, saldoNovo: 2 + input.diferenca!, valorTotal: input.diferenca! * 27.5 }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

async function aguardarPrevia() { await act(async () => { await vi.advanceTimersByTimeAsync(350); }); }

describe("conferência rápida do estoque", () => {
  it("lê números com vírgula e calcula a diferença no modo escolhido", () => {
    expect(lerNumero("1,5")).toBe(1.5);
    expect(lerNumero("1.000,25")).toBe(1000.25);
    expect(lerNumero("")).toBeNull();
    const p = saldo({ saldo: 2 });
    expect(diferencaDaLinha(p, "DIFERENCA", "4")).toBe(4);
    expect(diferencaDaLinha(p, "CONTAGEM", "6")).toBe(4);
    expect(diferencaDaLinha(p, "CONTAGEM", "2")).toBeNull();
  });

  it("soma com o +, mostra o novo saldo e o valor pela prévia do servidor", async () => {
    render(<ConferenciaEstoque saldos={[saldo({})]} onConfirmado={vi.fn()} autoFoco={false} />);
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Aumentar Azium" }));
    expect((screen.getByRole("textbox", { name: "Somar ou retirar de Azium" }) as HTMLInputElement).value).toBe("4");
    await aguardarPrevia();
    expect(previaAjusteEstoque).toHaveBeenLastCalledWith({ produtoId: "p1", saldoEsperado: 2, diferenca: 4 }, expect.any(AbortSignal));
    expect(await screen.findAllByText("+R$ 110,00")).not.toHaveLength(0);
    expect(screen.getByText("1 produto alterado")).toBeTruthy();
  });

  it("preserva a edição, mas não oferece revisar com saldo indisponível", async () => {
    const tela = (erro?: string) => <ConferenciaEstoque saldos={[saldo({})]} erro={erro} onConfirmado={vi.fn()} autoFoco={false} />;
    const { rerender } = render(tela());
    fireEvent.change(screen.getByLabelText("Somar ou retirar de Azium"), { target: { value: "3" } });
    await aguardarPrevia();
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    rerender(tela("Consulta interrompida"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/interrompida/);
    expect(screen.queryByRole("table", { name: "Produtos para conferir" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Revisar e confirmar" })).toBeNull();
    rerender(tela());
    expect(screen.getByLabelText<HTMLInputElement>("Somar ou retirar de Azium").value).toBe("3");
  });

  it("protege o sentido do ajuste e recalcula a prévia ao recuperar o saldo", async () => {
    const itens = [saldo({ saldo: 10 })];
    const tela = (saldos: SaldoDTO[], erro?: string, carregando = false) =>
      <ConferenciaEstoque saldos={saldos} erro={erro} carregando={carregando} onConfirmado={vi.fn()} autoFoco={false} />;
    const { rerender } = render(tela(itens));
    const campo = () => screen.getByLabelText<HTMLInputElement>("Somar ou retirar de Azium");
    const contagem = () => screen.getByLabelText<HTMLButtonElement>("Quantidade contada");
    const revisar = () => screen.getByLabelText<HTMLButtonElement>("Revisar e confirmar");
    fireEvent.change(campo(), { target: { value: "3" } });
    await aguardarPrevia();
    expect(revisar().disabled).toBe(false);
    rerender(tela(itens, undefined, true));
    expect(contagem().disabled).toBe(true);
    fireEvent.keyDown(campo(), { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(tela([], "Falha ao carregar"));
    fireEvent.click(contagem());
    rerender(tela([]));
    expect(contagem().disabled).toBe(true);
    rerender(tela(itens));
    expect(campo().value).toBe("3");
    expect(revisar().disabled).toBe(true);
    await aguardarPrevia();
    expect(previaAjusteEstoque).toHaveBeenCalledTimes(2);
    expect(previaAjusteEstoque).toHaveBeenLastCalledWith(
      expect.objectContaining({ saldoEsperado: 10, diferenca: 3 }), expect.any(AbortSignal));
    expect(revisar().disabled).toBe(false);
    fireEvent.click(contagem());
    expect(screen.getByDisplayValue("13")).toBeTruthy();
  });

  it("espera o último cálculo antes de abrir a revisão com Enter", async () => {
    render(<ConferenciaEstoque saldos={[saldo({}), saldo({ produtoId: "p2", nome: "Banamine" })]} onConfirmado={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Somar ou retirar de Azium"), { target: { value: "4" } });
    await aguardarPrevia();
    const ultimo = screen.getByLabelText("Somar ou retirar de Banamine");
    fireEvent.change(ultimo, { target: { value: "1" } });
    fireEvent.keyDown(ultimo, { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText<HTMLButtonElement>("Revisar e confirmar").disabled).toBe(true);
    await aguardarPrevia();
    fireEvent.keyDown(ultimo, { key: "Enter" });
    expect(screen.getByRole("dialog", { name: "Revisar 2 ajustes" })).toBeTruthy();
  });

  it.each([390, 1440])("limita os campos e preserva a conferência entre páginas e buscas em %i px", async largura => {
    const anterior = window.innerWidth;
    window.innerWidth = largura;
    try {
      const produtos = Array.from({ length: 2853 }, (_, i) => saldo({ produtoId: String(i), nome: "Item " + String(i + 1).padStart(4, "0") }));
      render(<ConferenciaEstoque saldos={produtos} onConfirmado={vi.fn()} autoFoco={false} />);
      const campo = (id: string) => screen.getByLabelText("Somar ou retirar de Item " + id) as HTMLInputElement;
      expect(screen.getAllByLabelText(/^Somar ou retirar de Item/)).toHaveLength(15);
      expect(screen.getByRole(largura < 768 ? "list" : "table", { name: "Produtos para conferir" })).toBeTruthy();
      fireEvent.change(campo("0015"), { target: { value: "2" } });
      fireEvent.keyDown(campo("0015"), { key: "Enter" });
      expect(document.activeElement).toBe(campo("0016"));
      fireEvent.change(campo("0016"), { target: { value: "3" } });
      fireEvent.click(screen.getByLabelText("Anterior"));
      expect(campo("0015").value).toBe("2");
      fireEvent.click(screen.getByLabelText("Próxima"));
      expect(campo("0016").value).toBe("3");
      const busca = screen.getByLabelText("Buscar produto");
      fireEvent.change(busca, { target: { value: "2853" } });
      expect(campo("2853")).toBeTruthy();
      expect(screen.queryByLabelText("Paginação da conferência")).toBeNull();
      await aguardarPrevia();
      expect(previaAjusteEstoque).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByLabelText("Revisar e confirmar"));
      const revisao = screen.getByRole("dialog", { name: "Revisar 2 ajustes" });
      expect(revisao.textContent).toContain("Item 0015");
      expect(revisao.textContent).toContain("Item 0016");
      expect(confirmarAjusteConferencia).not.toHaveBeenCalled();
    } finally {
      window.innerWidth = anterior;
    }
  });

  it("consulta uma vez cada produto e recalcula só a quantidade alterada", async () => {
    const produtos = Array.from({ length: 10 }, (_, i) => saldo({ produtoId: "id-" + i, nome: "Produto " + i }));
    render(<ConferenciaEstoque saldos={produtos} onConfirmado={vi.fn()} autoFoco={false} />);
    const campo = (nome: string) => screen.getByLabelText("Somar ou retirar de " + nome);
    for (const produto of produtos) {
      fireEvent.change(campo(produto.nome), { target: { value: "1" } });
      await aguardarPrevia();
    }
    expect(vi.mocked(previaAjusteEstoque).mock.calls.map(([dados]) => dados.produtoId)).toEqual(produtos.map(p => p.produtoId));
    fireEvent.change(campo("Produto 6"), { target: { value: "3" } });
    await aguardarPrevia();
    expect(previaAjusteEstoque).toHaveBeenCalledTimes(11);
    expect(previaAjusteEstoque).toHaveBeenLastCalledWith({ produtoId: "id-6", diferenca: 3, saldoEsperado: 2 }, expect.any(AbortSignal));
  });

  it("mantém a prévia da outra linha em curso e descarta uma resposta atrasada da linha reeditada", async () => {
    let concluirA!: (p: PreviaAjusteDTO) => void;
    let concluirB!: (p: PreviaAjusteDTO) => void;
    vi.mocked(previaAjusteEstoque)
      .mockReturnValueOnce(new Promise(resolve => { concluirA = resolve; }))
      .mockReturnValueOnce(new Promise(resolve => { concluirB = resolve; }));
    render(<ConferenciaEstoque saldos={[saldo({}), saldo({ produtoId: "p2", nome: "Banamine" })]} onConfirmado={vi.fn()} />);
    const somar = (nome: string) => fireEvent.click(screen.getByRole("button", { name: "Aumentar " + nome }));
    somar("Azium");
    somar("Banamine");
    await aguardarPrevia();
    const [[, sinalA], [, sinalB]] = vi.mocked(previaAjusteEstoque).mock.calls;
    somar("Azium");
    expect(sinalA?.aborted).toBe(true);
    expect(sinalB?.aborted).toBe(false);
    await aguardarPrevia();
    await act(async () => {
      concluirB(previa({ valorTotal: 11.75 }));
      concluirA(previa({ saldoMudou: true, saldoAnterior: 20, valorTotal: 999 }));
    });
    expect(previaAjusteEstoque).toHaveBeenCalledTimes(3);
    expect(screen.queryByText(/O saldo mudou para/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    const modal = await screen.findByRole("dialog", { name: "Revisar 2 ajustes" });
    expect(within(modal).getByText("+R$ 11,75")).toBeTruthy();
    expect(within(modal).getByText("+R$ 55,00")).toBeTruthy();
  });

  it("não envia a prévia agendada nem aceita resposta do sítio anterior depois da troca", async () => {
    let concluir!: (p: PreviaAjusteDTO) => void;
    vi.mocked(previaAjusteEstoque).mockReturnValueOnce(new Promise(resolve => { concluir = resolve; }));
    setPropriedadeAtiva(3);
    try {
      const { unmount } = render(<ConferenciaEstoque saldos={[saldo({}), saldo({ produtoId: "p2", nome: "Banamine" })]} onConfirmado={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Aumentar Azium" }));
      await aguardarPrevia();
      fireEvent.click(screen.getByRole("button", { name: "Aumentar Banamine" }));
      setPropriedadeAtiva(4);
      await aguardarPrevia();
      await act(async () => concluir(previa({})));
      expect(previaAjusteEstoque).toHaveBeenCalledOnce();
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Revisar e confirmar" }).disabled).toBe(true);
      unmount();
      expect(vi.mocked(previaAjusteEstoque).mock.calls[0][1]?.aborted).toBe(true);
    } finally {
      setPropriedadeAtiva(null);
    }
  });

  it("mantém o foco no custo e não libera a prévia antiga ao voltar ao valor inicial", async () => {
    vi.mocked(previaAjusteEstoque).mockImplementation(async dados => previa({ semBase: true, valorTotal: dados.custoUnitario ?? null }));
    render(<ConferenciaEstoque saldos={[saldo({ custoMedio: null, saldo: 0 })]} onConfirmado={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Azium" }));
    await aguardarPrevia();
    const custo = screen.getByLabelText(/Valor por .* de Azium/);
    const revisar = screen.getByRole<HTMLButtonElement>("button", { name: "Revisar e confirmar" });
    fireEvent.change(screen.getByLabelText("Origem do valor de Azium"), { target: { value: "Nota 123" } });
    custo.focus();
    fireEvent.change(custo, { target: { value: "2" } });
    await aguardarPrevia();
    expect(revisar.disabled).toBe(false);
    fireEvent.change(custo, { target: { value: "3" } });
    fireEvent.change(custo, { target: { value: "2" } });
    expect(document.activeElement).toBe(custo);
    expect(revisar.disabled).toBe(true);
    await aguardarPrevia();
    expect(revisar.disabled).toBe(false);
    expect(previaAjusteEstoque).toHaveBeenCalledTimes(3);
  });

  it("corrige um saldo divergente sem recarregar a página nem liberar outra quantidade pendente", async () => {
    const recarregar = vi.fn();
    const tela = (quantidade: number) => <ConferenciaEstoque saldos={[
      saldo({ saldo: quantidade }), saldo({ produtoId: "p2", nome: "Banamine", saldo: quantidade }),
    ]} onConfirmado={recarregar} autoFoco={false} />;
    vi.mocked(previaAjusteEstoque).mockImplementation(async dados => previa({
      saldoAnterior: 3, saldoNovo: 3 + dados.diferenca!, saldoMudou: dados.saldoEsperado !== 3,
    }));
    const { rerender } = render(tela(2));
    const editar = (nome: string, valor: string) => fireEvent.change(screen.getByLabelText("Somar ou retirar de " + nome), { target: { value: valor } });
    editar("Azium", "4");
    editar("Banamine", "2");
    await aguardarPrevia();
    expect(screen.getAllByText(/O saldo mudou para/)).toHaveLength(2);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Revisar e confirmar" }).disabled).toBe(true);
    editar("Azium", "3");
    expect(recarregar).toHaveBeenCalledOnce();
    rerender(tela(3));
    await aguardarPrevia();
    expect(previaAjusteEstoque).toHaveBeenCalledWith({ produtoId: "p1", saldoEsperado: 3, diferenca: 3 }, expect.any(AbortSignal));
    expect(screen.getByLabelText<HTMLInputElement>("Somar ou retirar de Banamine").value).toBe("2");
    expect(screen.getAllByText(/O saldo mudou para/)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    const modal = await screen.findByRole("dialog", { name: "Revisar 1 ajuste" });
    expect(within(modal).getByText("Azium")).toBeTruthy();
    expect(within(modal).queryByText("Banamine")).toBeNull();
  });

  it("revisa e confirma cada produto com a justificativa do lote, e Enter confirma", async () => {
    vi.mocked(confirmarAjusteConferencia).mockResolvedValue({ id: "m1", operacaoId: "o1", saldoAnterior: 2, quantidadeContada: 6, diferenca: 4, valorTotal: 110, custoUnitario: 27.5 });
    const onConfirmado = vi.fn();
    render(<ConferenciaEstoque saldos={[saldo({})]} onConfirmado={onConfirmado} autoFoco={false} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Somar ou retirar de Azium" }), { target: { value: "4" } });
    await aguardarPrevia();
    await waitFor(() => expect((screen.getByRole("button", { name: "Revisar e confirmar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    const modal = await screen.findByRole("dialog", { name: "Revisar 1 ajuste" });
    const justificativa = within(modal).getByRole("textbox", { name: "Justificativa" });
    expect((justificativa as HTMLTextAreaElement).value).toMatch(/^Conferência \d\d\/\d\d · Ana Souza$/);
    fireEvent.keyDown(justificativa, { key: "Enter" });
    await waitFor(() => expect(confirmarAjusteConferencia).toHaveBeenCalledWith(expect.objectContaining({ produtoId: "p1", saldoEsperado: 2, diferenca: 4, observacao: expect.stringContaining("Ana Souza") })));
    await waitFor(() => expect(onConfirmado).toHaveBeenCalled());
    expect(await screen.findByText("1 ajuste registrado.")).toBeTruthy();
  });

  it.each([[0, -1], [2, -3]])("preserva as demais linhas e permite corrigir retirada com saldo %i e diferença %i", async (quantidade, diferenca) => {
    render(<ConferenciaEstoque saldos={[saldo({}), saldo({ produtoId: "p2", nome: "Banamine", saldo: quantidade })]} onConfirmado={vi.fn()} autoFoco={false} />);
    const primeiro = screen.getByLabelText("Somar ou retirar de Azium") as HTMLInputElement;
    const segundo = screen.getByLabelText("Somar ou retirar de Banamine");
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Azium" }));
    fireEvent.keyDown(primeiro, { key: "Enter" });
    expect(document.activeElement).toBe(segundo);
    if (diferenca === -1) fireEvent.click(screen.getByRole("button", { name: "Diminuir Banamine" }));
    else fireEvent.change(segundo, { target: { value: String(diferenca) } });
    await aguardarPrevia();
    expect(primeiro.value).toBe("1");
    expect(screen.getByRole("alert").textContent).toContain("A retirada passa do saldo");
    fireEvent.keyDown(segundo, { key: "Enter" });
    const modal = await screen.findByRole("dialog", { name: "Revisar 1 ajuste" });
    expect(within(modal).getByText("Azium")).toBeTruthy();
    expect(within(modal).queryByText("Banamine")).toBeNull();
    fireEvent.click(within(modal).getByRole("button", { name: "Voltar e corrigir" }));
    fireEvent.change(segundo, { target: { value: "2" } });
    await aguardarPrevia();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    expect(await screen.findByRole("dialog", { name: "Revisar 2 ajustes" })).toBeTruthy();
  });

  it.each([true, false])("protege o retorno e a troca de sítio com verValores=%s", async verValores => {
    vi.mocked(podeVerValoresFinanceiros).mockReturnValue(verValores);
    const navegar = vi.fn();
    const origem = location.href;
    history.replaceState(null, "", "/estoque?conferir=1&produto=p1");
    const remover = instalarGuardaHistorico();
    try {
      render(<ConferenciaEstoque saldos={[saldo({})]} produtoIds={["p1"]} onConfirmado={vi.fn()} />);
      executarComGuardaNavegacao(navegar);
      expect(navegar).toHaveBeenCalledOnce();
      const campo = screen.getByLabelText<HTMLInputElement>("Somar ou retirar de Azium");
      fireEvent.change(campo, { target: { value: "3" } });
      await aguardarPrevia();
      fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
      fireEvent.change(await screen.findByLabelText("Justificativa"), { target: { value: "Conferi no depósito" } });
      fireEvent.click(screen.getByRole("button", { name: "Voltar e corrigir" }));
      await act(async () => {
        history.pushState(null, "", "/estoque/produtos/p1");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
      await aguardarPrevia();
      expect(location.search).toBe("?conferir=1&produto=p1");
      expect(campo.value).toBe("3");
      fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
      expect((await screen.findByLabelText<HTMLTextAreaElement>("Justificativa")).value).toBe("Conferi no depósito");
      fireEvent.click(screen.getByRole("button", { name: "Voltar e corrigir" }));
      await aguardarPrevia();
      act(() => { void executarComGuardaNavegacao(navegar, "troca-sitio"); });
      expect(navegar).toHaveBeenCalledOnce();
      fireEvent.click(await screen.findByRole("button", { name: "Descartar alterações" }));
      await waitFor(() => expect(navegar).toHaveBeenCalledTimes(2));
    } finally {
      remover();
      history.replaceState(null, "", origem);
    }
  });

  it("repete só as linhas sem resposta, preservando a chave e o saldo de cada tentativa", async () => {
    const onConfirmado = vi.fn();
    const linhas = (saldoA: number) => [saldo({ saldo: saldoA }), saldo({ produtoId: "p2", nome: "Banamine" }), saldo({ produtoId: "p3", nome: "Cálcio" })];
    const recibos = new Map<string, Awaited<ReturnType<typeof confirmarAjusteConferencia>>>();
    let primeiraRodada = true;
    vi.mocked(confirmarAjusteConferencia).mockImplementation(async dados => {
      if (primeiraRodada && dados.produtoId === "p2") throw new Error("Falhou antes do envio");
      if (!recibos.has(dados.chave!)) recibos.set(dados.chave!, { id: dados.produtoId, operacaoId: dados.produtoId,
        saldoAnterior: dados.saldoEsperado, quantidadeContada: dados.saldoEsperado + dados.diferenca!, diferenca: dados.diferenca!, valorTotal: 27.5, custoUnitario: 27.5 });
      if (primeiraRodada && dados.produtoId === "p1") throw new Error("Resposta perdida após gravar");
      return recibos.get(dados.chave!)!;
    });
    const { rerender } = render(<ConferenciaEstoque saldos={linhas(2)} onConfirmado={onConfirmado} autoFoco={false} />);
    for (const nome of ["Azium", "Banamine", "Cálcio"]) fireEvent.click(screen.getByRole("button", { name: `Aumentar ${nome}` }));
    await aguardarPrevia();
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar 3 ajustes" }));
    await waitFor(() => expect(onConfirmado).toHaveBeenCalledOnce());
    expect(recibos.size).toBe(2);
    const sair = vi.fn();
    act(() => { void executarComGuardaNavegacao(sair); });
    expect(await screen.findByRole("dialog", { name: "Sair com envio sem confirmação?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(sair).not.toHaveBeenCalled();
    primeiraRodada = false;
    rerender(<ConferenciaEstoque saldos={linhas(3)} onConfirmado={onConfirmado} autoFoco={false} />);
    await aguardarPrevia();
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar 2 ajustes" }));
    await waitFor(() => expect(onConfirmado).toHaveBeenCalledTimes(2));
    const envios = vi.mocked(confirmarAjusteConferencia).mock.calls.map(([dados]) => dados);
    expect(envios.slice(3)).toEqual(envios.slice(0, 2));
    expect(envios[3]).toMatchObject({ chave: expect.any(String), saldoEsperado: 2, diferenca: 1 });
    expect([...recibos.values()].map(r => r.quantidadeContada)).toEqual([3, 3, 3]);
    expect(screen.getByText("3 ajustes registrados.")).toBeTruthy();
    executarComGuardaNavegacao(sair);
    expect(sair).toHaveBeenCalledOnce();
  });

  it("Enter repetido não cria outra intenção e a troca de sítio interrompe o restante do envio", async () => {
    const onConfirmado = vi.fn();
    let concluir!: (r: Awaited<ReturnType<typeof confirmarAjusteConferencia>>) => void;
    vi.mocked(confirmarAjusteConferencia).mockReturnValueOnce(new Promise(resolve => { concluir = resolve; }));
    setPropriedadeAtiva(3);
    try {
      render(<ConferenciaEstoque saldos={[saldo({}), saldo({ produtoId: "p2", nome: "Banamine" })]} onConfirmado={onConfirmado} autoFoco={false} />);
      for (const nome of ["Azium", "Banamine"]) fireEvent.click(screen.getByRole("button", { name: `Aumentar ${nome}` }));
      await aguardarPrevia();
      fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
      const campo = await screen.findByLabelText("Justificativa");
      fireEvent.keyDown(campo, { key: "Enter" });
      fireEvent.keyDown(campo, { key: "Enter" });
      expect(confirmarAjusteConferencia).toHaveBeenCalledOnce();
      setPropriedadeAtiva(4);
      await act(async () => concluir({ id: "m1", operacaoId: "o1", saldoAnterior: 2, quantidadeContada: 3, diferenca: 1, valorTotal: 27.5, custoUnitario: 27.5 }));
      expect(await screen.findByText(/sessão ou o sítio mudou/)).toBeTruthy();
      expect(confirmarAjusteConferencia).toHaveBeenCalledOnce();
      expect(onConfirmado).not.toHaveBeenCalled();
    } finally {
      setPropriedadeAtiva(null);
    }
  });

  it("conserva o preço do frasco entre prévia, confirmação e nova leitura do saldo", async () => {
    const custoEmbalagem = { unidade: "ML", fator: "1000", valor: 12.98 };
    const frasco = saldo({ unidade: "ML", unidadeContagem: null, unidadePrincipal: "EMBALAGEM", fatorCaixa: "1000",
      rotuloRetirada: "Frasco", custoMedio: null, valor: 0, saldo: 0 });
    vi.mocked(previaAjusteEstoque).mockImplementation(async dados => previa({ saldoAnterior: 0, saldoNovo: 1000, diferenca: 1000,
      semBase: true, valorTotal: dados.custoEmbalagem?.valor ?? null }));
    vi.mocked(confirmarAjusteConferencia).mockResolvedValue({ id: "m1", operacaoId: "o1", saldoAnterior: 0, quantidadeContada: 1000, diferenca: 1000, valorTotal: 12.98, custoUnitario: 0.013 });
    const tela = (produto: SaldoDTO) => <ConferenciaEstoque saldos={[produto]} onConfirmado={vi.fn()} />;
    const { rerender } = render(tela(frasco));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Azium" }));
    await aguardarPrevia();
    const custo = screen.getByLabelText(/Valor por .* de Azium/);
    custo.focus();
    vi.mocked(previaAjusteEstoque).mockRejectedValueOnce(new Error("Informe até quatro casas decimais."));
    fireEvent.change(custo, { target: { value: "12,98001" } });
    await aguardarPrevia();
    expect(screen.getByText("Informe até quatro casas decimais.")).toBeTruthy();
    expect(document.activeElement).toBe(custo);
    fireEvent.change(custo, { target: { value: "12,98" } });
    fireEvent.change(screen.getByLabelText("Origem do valor de Azium"), { target: { value: "Nota 123" } });
    await aguardarPrevia();
    const dados = { produtoId: "p1", saldoEsperado: 0, diferenca: 1000, custoEmbalagem };
    expect(previaAjusteEstoque).toHaveBeenLastCalledWith(dados, expect.any(AbortSignal));
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    const modal = await screen.findByRole("dialog", { name: "Revisar 1 ajuste" });
    const ajustes = within(modal).getByRole("table", { name: "Ajustes a confirmar" });
    expect(within(ajustes).getAllByText("+R$ 12,98")).toHaveLength(2); // Efeito da linha e total da revisão.
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar 1 ajuste" }));
    await waitFor(() => expect(confirmarAjusteConferencia).toHaveBeenCalledWith(expect.objectContaining(dados)));
    expect(vi.mocked(confirmarAjusteConferencia).mock.calls[0][0]).not.toHaveProperty("custoUnitario");
    rerender(tela({ ...frasco, saldo: 1000, custoMedio: 0.013, valor: 12.98 }));
    expect(within(screen.getByRole("table", { name: "Produtos para conferir" })).getByText("R$ 12,98")).toBeTruthy();
  });

  it("produto sem valor registrado pede o valor e a origem antes de liberar", async () => {
    vi.mocked(previaAjusteEstoque).mockImplementation(async input => previa({ semBase: true, valorTotal: input.custoUnitario != null ? input.diferenca! * input.custoUnitario : null, custoUnitario: input.custoUnitario ?? null }));
    vi.mocked(confirmarAjusteConferencia).mockResolvedValue({ id: "m1", operacaoId: "o1", saldoAnterior: 0, quantidadeContada: 100, diferenca: 100, valorTotal: 35, custoUnitario: 0.35 });
    render(<ConferenciaEstoque saldos={[saldo({ produtoId: "p2", nome: "Agulha", saldo: 0, custoMedio: null, unidadeContagem: null })]} onConfirmado={vi.fn()} autoFoco={false} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Somar ou retirar de Agulha" }), { target: { value: "100" } });
    await aguardarPrevia();
    expect(await screen.findByText("Informe o valor pago e de onde ele vem.", { exact: false })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Revisar e confirmar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: /Valor por .* de Agulha/ }), { target: { value: "0,35" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Origem do valor de Agulha" }), { target: { value: "NF 4512 de 10/12" } });
    await aguardarPrevia();
    await waitFor(() => expect((screen.getByRole("button", { name: "Revisar e confirmar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar 1 ajuste" }));
    await waitFor(() => expect(confirmarAjusteConferencia).toHaveBeenCalledWith(expect.objectContaining({ diferenca: 100, custoUnitario: 0.35, referenciaValor: "NF 4512 de 10/12", evidenciaValor: "NF 4512 de 10/12" })));
  });

  it("mostra o impedimento da retirada e o conflito por produto sem desfazer os outros", async () => {
    vi.mocked(previaAjusteEstoque).mockImplementation(async input => input.produtoId === "p1"
      ? previa({ diferenca: -1, saldoNovo: 1, valorTotal: -27.5 })
      : previa({ diferenca: -1, saldoNovo: 2, valorTotal: -10 }));
    vi.mocked(confirmarAjusteConferencia).mockImplementation(async input => {
      if (input.produtoId === "p3") throw new ApiError("O estoque mudou desde a consulta.", 409, "CONFLITO");
      return { id: "m1", operacaoId: "o1", saldoAnterior: 2, quantidadeContada: 1, diferenca: -1, valorTotal: -27.5, custoUnitario: 27.5 };
    });
    render(<ConferenciaEstoque saldos={[saldo({}), saldo({ produtoId: "p3", nome: "Banamine", saldo: 3, custoMedio: 10 })]} onConfirmado={vi.fn()} autoFoco={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Diminuir Azium" }));
    fireEvent.click(screen.getByRole("button", { name: "Diminuir Banamine" }));
    await aguardarPrevia();
    await waitFor(() => expect((screen.getByRole("button", { name: "Revisar e confirmar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar 2 ajustes" }));
    expect(await screen.findByText("O estoque mudou desde a consulta.")).toBeTruthy();
    expect(screen.getByText(/1 ajuste registrado\. 1 precisa de nova conferência\./)).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Somar ou retirar de Banamine" }) as HTMLInputElement).value).toBe("-1");
  });

  it("protege a medida da embalagem mesmo sem permissão para consultar ou informar preços", async () => {
    vi.mocked(podeVerValoresFinanceiros).mockReturnValue(false);
    const frasco = saldo({ unidade: "ML", unidadeContagem: null, unidadePrincipal: "EMBALAGEM", fatorCaixa: "1000",
      rotuloRetirada: "Frasco", custoMedio: null, valor: null, saldo: 1000 });
    vi.mocked(previaAjusteEstoque).mockResolvedValue(previa({ saldoAnterior: 1000, saldoNovo: 2000, diferenca: 1000, valorTotal: null, custoUnitario: null }));
    vi.mocked(confirmarAjusteConferencia).mockResolvedValue({ id: "m1", operacaoId: "o1", saldoAnterior: 1000, quantidadeContada: 2000, diferenca: 1000, valorTotal: null, custoUnitario: null });
    render(<ConferenciaEstoque saldos={[frasco]} onConfirmado={vi.fn()} autoFoco={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Azium" }));
    await aguardarPrevia();
    const dados = { produtoId: "p1", saldoEsperado: 1000, diferenca: 1000, medidaEmbalagem: { fator: "1000", unidade: "ML" } };
    expect(previaAjusteEstoque).toHaveBeenLastCalledWith(dados, expect.any(AbortSignal));
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    const modal = await screen.findByRole("dialog", { name: "Revisar 1 ajuste" });
    expect(within(modal).queryByText(/R\$/)).toBeNull();
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar 1 ajuste" }));
    await waitFor(() => expect(confirmarAjusteConferencia).toHaveBeenCalledWith(expect.objectContaining(dados)));
    expect(vi.mocked(confirmarAjusteConferencia).mock.calls[0][0]).not.toHaveProperty("custoEmbalagem");
  });

  it("sem permissão de valores, não mostra custo nem efeito em reais", async () => {
    vi.mocked(podeVerValoresFinanceiros).mockReturnValue(false);
    render(<ConferenciaEstoque saldos={[saldo({})]} onConfirmado={vi.fn()} autoFoco={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Azium" }));
    await aguardarPrevia();
    expect(screen.queryByText(/R\$/)).toBeNull();
  });

  it("produto com lotes ajusta no próprio Estoque: retirada usa o único lote com saldo", async () => {
    const lote = (o: Partial<LoteProdutoDTO>): LoteProdutoDTO => ({ id: "l1", codigo: "L1", nome: "Lote março", validade: "2027-03-01", saldo: "2", origemRastreio: "MANUAL", ...o });
    vi.mocked(listarPartidasProduto).mockResolvedValue([lote({}), lote({ id: "l2", nome: "Lote vazio", saldo: "0" })]);
    vi.mocked(confirmarAjusteConferencia).mockResolvedValue({ id: "m1", operacaoId: "o1", saldoAnterior: 2, quantidadeContada: 1, diferenca: -1, valorTotal: -27.5, custoUnitario: 27.5 });
    render(<ConferenciaEstoque saldos={[saldo({ rastrearPartidas: true, nome: "Ganaseg" })]} onConfirmado={vi.fn()} autoFoco={false} />);
    expect(screen.queryByRole("button", { name: "Ajustar por lote" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Somar ou retirar de Ganaseg" }), { target: { value: "-1" } });
    const seletor = await screen.findByRole("combobox", { name: "Lote de Ganaseg" }) as HTMLButtonElement;
    expect(seletor.textContent).toContain("Lote março");
    fireEvent.click(seletor);
    await screen.findByRole("option", { name: /Lote março/ });
    expect(screen.queryByRole("option", { name: /Lote vazio/ })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await aguardarPrevia();
    await waitFor(() => expect((screen.getByRole("button", { name: "Revisar e confirmar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    const modal = await screen.findByRole("dialog", { name: "Revisar 1 ajuste" });
    expect(within(modal).getByText("Lote março")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar 1 ajuste" }));
    await waitFor(() => expect(confirmarAjusteConferencia).toHaveBeenCalledWith(expect.objectContaining({ diferenca: -1, partidas: [{ partidaId: "l1", quantidade: -1 }] })));
  });

  it("produto com lotes: entrada pede o lote e aceita lote novo com validade", async () => {
    vi.mocked(listarPartidasProduto).mockResolvedValue([
      { id: "l1", codigo: "L1", nome: "Lote A", validade: null, saldo: "1", origemRastreio: "MANUAL" },
      { id: "l2", codigo: "L2", nome: "Lote B", validade: null, saldo: "1", origemRastreio: "MANUAL" },
    ]);
    vi.mocked(confirmarAjusteConferencia).mockResolvedValue({ id: "m1", operacaoId: "o1", saldoAnterior: 2, quantidadeContada: 5, diferenca: 3, valorTotal: 82.5, custoUnitario: 27.5 });
    render(<ConferenciaEstoque saldos={[saldo({ rastrearPartidas: true, nome: "Ganaseg" })]} onConfirmado={vi.fn()} autoFoco={false} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Somar ou retirar de Ganaseg" }), { target: { value: "3" } });
    const seletor = await screen.findByRole("combobox", { name: "Lote de Ganaseg" }) as HTMLButtonElement;
    expect(seletor.textContent).toContain("Escolha o lote");
    await aguardarPrevia();
    expect(screen.getByText(/1 com pendência/)).toBeTruthy();
    await alterarControle(seletor, { target: { value: "l1" } });
    await aguardarPrevia();
    expect(previaAjusteEstoque).toHaveBeenLastCalledWith(expect.objectContaining({ partidas: [{ partidaId: "l1", quantidade: 3 }] }), expect.any(AbortSignal));
    vi.mocked(previaAjusteEstoque).mockImplementation(async dados => previa({ semBase: true, diferenca: 3, valorTotal: dados.custoUnitario == null ? null : dados.custoUnitario * 3 }));
    await alterarControle(seletor, { target: { value: "novo" } });
    fireEvent.change(screen.getByLabelText("Validade do lote novo de Ganaseg"), { target: { value: "2027-06-30" } });
    const revisar = screen.getByRole("button", { name: "Revisar e confirmar" }) as HTMLButtonElement;
    expect(revisar.disabled).toBe(true);
    await aguardarPrevia();
    expect(previaAjusteEstoque).toHaveBeenLastCalledWith(expect.objectContaining({ partidas: [{ validade: "2027-06-30", quantidade: 3 }] }), expect.any(AbortSignal));
    expect(revisar.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Valor por .* de Ganaseg/), { target: { value: "27,50" } });
    fireEvent.change(screen.getByLabelText("Origem do valor de Ganaseg"), { target: { value: "NF 123" } });
    await aguardarPrevia();
    await waitFor(() => expect((screen.getByRole("button", { name: "Revisar e confirmar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Revisar e confirmar" }));
    const modal = await screen.findByRole("dialog", { name: "Revisar 1 ajuste" });
    expect(within(modal).getByText("Lote novo · validade 30/06/2027")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar 1 ajuste" }));
    await waitFor(() => expect(confirmarAjusteConferencia).toHaveBeenCalledWith(expect.objectContaining({ custoUnitario: 27.5, referenciaValor: "NF 123", evidenciaValor: "NF 123", partidas: [{ validade: "2027-06-30", quantidade: 3 }] })));
  });
});

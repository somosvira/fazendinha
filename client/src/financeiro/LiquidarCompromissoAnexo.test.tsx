// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PrivacidadeFinanceiraContexto, useCoberturaFinanceira } from "./privacidadeFinanceira";
import { LiquidarCompromissoModal } from "./LiquidarCompromissoModal";
import { EVENTO_CONFIGURACAO_GASTOS, anexarDocumentoOperacao, liquidarCompromisso, obterCoberturaModosFinanceiros, obterConfiguracaoGastos, obterConfiguracoesFinanceiras, type Compromisso, type ConfiguracoesFinanceiras, type Conta } from "./novo-api";

vi.mock("./novo-api", () => ({ EVENTO_CONFIGURACAO_GASTOS: "terrano:configuracao-gastos-atualizada", obterCoberturaModosFinanceiros: vi.fn(), anexarDocumentoOperacao: vi.fn(), liquidarCompromisso: vi.fn(), obterConfiguracaoGastos: vi.fn(), obterConfiguracoesFinanceiras: vi.fn() }));
const compromisso = { id: "compromisso", tipo: "PAGAR", saldoPendente: "100.00", dataVencimento: "2026-09-30", parceiro: null, operacao: { id: "operacao", descricao: "Energia" } } as Compromisso;
const contas = [{ id: "conta", nome: "Banco", ativo: true, saldoAtual: "500" }] as Conta[];
beforeEach(() => { vi.resetAllMocks(); HTMLElement.prototype.scrollIntoView = vi.fn(); });
afterEach(cleanup);
function abrir() {
  render(<LiquidarCompromissoModal compromisso={compromisso} contas={contas} onClose={vi.fn()} onLiquidado={vi.fn()} onErro={vi.fn()} />);
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Conta" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: /Banco/ }));
}
function soltar(arquivo: File) {
  fireEvent.drop(screen.getByRole("region", { name: "Nota fiscal" }).querySelector("div")!, { dataTransfer: { files: [arquivo] } });
}
it("aceita nota por drop e conclui o upload na operação antes de registrar o pagamento", async () => {
  abrir();
  const arquivo = new File(["nota"], "nota.pdf", { type: "application/pdf" });
  let concluir!: () => void;
  vi.mocked(anexarDocumentoOperacao).mockImplementation(() => new Promise(resolve => { concluir = () => resolve({ id: "doc" } as never); }));
  soltar(arquivo);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar liquidação" }));
  expect(anexarDocumentoOperacao).toHaveBeenCalledWith("operacao", { arquivo, tipo: "NOTA_FISCAL" });
  expect(liquidarCompromisso).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Enviando nota…" }).hasAttribute("disabled")).toBe(true);
  concluir();
  await waitFor(() => expect(liquidarCompromisso).toHaveBeenCalledOnce());
});
it("upload falho não liquida; tentativa de pagamento falha não reenvia uma nota já salva", async () => {
  abrir();
  fireEvent.change(screen.getByLabelText("Anexar nota fiscal"), { target: { files: [new File(["nota"], "nota.xml")] } });
  vi.mocked(anexarDocumentoOperacao).mockRejectedValueOnce(new Error("Falha no envio")).mockResolvedValue({ id: "doc" } as never);
  vi.mocked(liquidarCompromisso).mockRejectedValueOnce(new Error("Conta indisponível")).mockResolvedValue({});
  fireEvent.click(screen.getByRole("button", { name: "Confirmar liquidação" }));
  await screen.findByText("Falha no envio");
  expect(liquidarCompromisso).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar liquidação" }));
  await screen.findByText("Conta indisponível");
  expect(screen.getByText("Nota salva na operação vinculada.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar liquidação" }));
  await waitFor(() => expect(liquidarCompromisso).toHaveBeenCalledTimes(2));
  expect(anexarDocumentoOperacao).toHaveBeenCalledTimes(2);
});
it("rejeita formatos e tamanhos inválidos e permite remover antes do envio", () => {
  abrir();
  soltar(new File(["x"], "nota.exe"));
  expect(screen.getByRole("alert").textContent).toContain("Formato não suportado");
  const grande = new File(["x"], "nota.pdf"); Object.defineProperty(grande, "size", { value: 10 * 1024 * 1024 + 1 });
  soltar(grande);
  expect(screen.getByRole("alert").textContent).toContain("até 10 MB");
  soltar(new File(["nota"], "nota.pdf"));
  fireEvent.click(screen.getByRole("button", { name: "Remover nota fiscal" }));
  expect(screen.queryByText("nota.pdf")).toBeNull();
  expect(anexarDocumentoOperacao).not.toHaveBeenCalled();
});

it("liquida no sítio do compromisso em Gastos sem exigir banco e conserva a chave após falha", async () => {
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: ["Sicredi"] });
  vi.mocked(liquidarCompromisso).mockRejectedValueOnce(new Error("Conexão interrompida")).mockResolvedValue({});
  const onLiquidado = vi.fn();
  render(<LiquidarCompromissoModal compromisso={{ ...compromisso, propriedadeId: 12, modoFinanceiro: "GASTOS" }} contas={contas} onClose={vi.fn()} onLiquidado={onLiquidado} onErro={vi.fn()} />);
  expect(screen.queryByRole("combobox", { name: "Conta" })).toBeNull();
  expect(screen.getByRole("combobox", { name: "Banco (opcional)" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar pagamento" }));
  await screen.findByText("Conexão interrompida");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar pagamento" }));
  await waitFor(() => expect(onLiquidado).toHaveBeenCalledOnce());
  const [primeira, segunda] = vi.mocked(liquidarCompromisso).mock.calls;
  expect(primeira).toEqual(segunda);
  expect(primeira[0]).toBe(compromisso.id);
  expect(primeira[1]).toEqual({ chave: expect.any(String), data: expect.any(String), formaPagamento: "PIX", valor: 100 });
  expect(primeira[2]).toBe(12);
  expect(obterConfiguracaoGastos).toHaveBeenCalledWith(12, expect.any(AbortSignal));
});

it("revalida no retorno sem apagar a edição e troca o campo financeiro se o modo mudou", async () => {
  const contasDoSitio = contas.map(conta => ({ ...conta, propriedadeId: 12 }));
  let falhar = false;
  let modo: "CONTAS" | "GASTOS" = "CONTAS";
  vi.mocked(obterCoberturaModosFinanceiros).mockImplementation(async () => {
    if (falhar) throw new Error("offline");
    return { modosPorPropriedade: { 12: modo } };
  });
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ versao: "v2", modo: "GASTOS", bancos: [] });

  function Tela() {
    const privacidade = useCoberturaFinanceira("usuario", 0);
    return <PrivacidadeFinanceiraContexto.Provider value={privacidade}>
      <LiquidarCompromissoModal compromisso={{ ...compromisso, propriedadeId: 12, modoFinanceiro: "CONTAS" }} contas={contasDoSitio} onClose={vi.fn()} onLiquidado={vi.fn()} onErro={vi.fn()} />
    </PrivacidadeFinanceiraContexto.Provider>;
  }

  render(<Tela />);
  fireEvent.keyDown(await screen.findByRole("combobox", { name: "Conta" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: /Banco/ }));
  const valor = screen.getByRole("spinbutton") as HTMLInputElement;
  fireEvent.change(valor, { target: { value: "23.5" } });

  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.getByRole("spinbutton")).toBe(valor);
  expect(valor.value).toBe("23.5");
  expect(screen.getByRole("combobox", { name: "Conta" }).textContent).toContain("Banco");

  falhar = true;
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByRole("combobox", { name: "Conta" })).toBeNull();
  expect(screen.getByRole("button", { name: "Confirmar liquidação" }).hasAttribute("disabled")).toBe(true);
  expect(valor.value).toBe("23.5");

  falhar = false; modo = "GASTOS";
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByRole("combobox", { name: "Conta" })).toBeNull();
  expect(screen.getByRole("combobox", { name: "Banco (opcional)" })).toBeTruthy();
  expect(valor.value).toBe("23.5");
  expect(liquidarCompromisso).not.toHaveBeenCalled();
});

it("atualiza o catálogo sem trocar o modo e preserva a escolha removida para revisão", async () => {
  vi.mocked(obterCoberturaModosFinanceiros).mockResolvedValue({ modosPorPropriedade: { 12: "GASTOS" } });
  vi.mocked(obterConfiguracaoGastos).mockResolvedValueOnce({ versao: "v1", modo: "GASTOS", bancos: ["Banco original"] })
    .mockResolvedValueOnce({ versao: "v2", modo: "GASTOS", bancos: ["Novo banco"] });
  function Tela() {
    const privacidade = useCoberturaFinanceira("usuario", 0);
    return <PrivacidadeFinanceiraContexto.Provider value={privacidade}>
      <LiquidarCompromissoModal compromisso={{ ...compromisso, propriedadeId: 12 }} contas={[]} onClose={vi.fn()} onLiquidado={vi.fn()} onErro={vi.fn()} />
    </PrivacidadeFinanceiraContexto.Provider>;
  }

  render(<Tela />);
  const banco = await screen.findByRole("combobox", { name: "Banco (opcional)" });
  fireEvent.keyDown(banco, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "Banco original" }));
  const valor = screen.getByRole("spinbutton") as HTMLInputElement;
  fireEvent.change(valor, { target: { value: "22" } });
  expect(screen.getByRole("button", { name: "Confirmar pagamento" }).hasAttribute("disabled")).toBe(false);

  await act(async () => window.dispatchEvent(new StorageEvent("storage", {
    key: EVENTO_CONFIGURACAO_GASTOS, newValue: JSON.stringify({ propriedadeId: 12, modo: "GASTOS" }),
  })));
  expect(screen.getByRole("combobox", { name: "Banco (opcional)" })).toBe(banco);
  expect(banco.textContent).toContain("Banco original (indisponível)");
  expect(valor.value).toBe("22");
  expect(screen.getByRole("button", { name: "Confirmar pagamento" }).hasAttribute("disabled")).toBe(true);
  expect(liquidarCompromisso).not.toHaveBeenCalled();
});

it("recarrega as contas após falha transitória sem fechar a baixa ou perder a edição", async () => {
  const contaAnterior = { ...contas[0], propriedadeId: 12, nome: "Conta anterior" };
  const contaAtual = { ...contaAnterior, nome: "Conta atualizada", saldoAtual: "120" };
  const configuracao: ConfiguracoesFinanceiras = { contas: [contaAtual], categorias: [], centrosCusto: [], parceiros: [], produtos: [] };
  let modo: "CONTAS" | "GASTOS" = "CONTAS";
  vi.mocked(obterCoberturaModosFinanceiros).mockImplementation(async () => ({ modosPorPropriedade: { 12: modo } }));
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: [] });
  let concluirConsulta!: (cfg: ConfiguracoesFinanceiras) => void;
  vi.mocked(obterConfiguracoesFinanceiras).mockRejectedValueOnce(new Error("Offline")).mockImplementationOnce(() => new Promise(resolve => { concluirConsulta = resolve; }));
  vi.mocked(anexarDocumentoOperacao).mockResolvedValue({ id: "doc" } as never);
  vi.mocked(liquidarCompromisso).mockResolvedValue({});
  const onClose = vi.fn();
  const onLiquidado = vi.fn();
  function Tela() {
    const privacidade = useCoberturaFinanceira("usuario", 0);
    return <PrivacidadeFinanceiraContexto.Provider value={privacidade}>
      <LiquidarCompromissoModal compromisso={{ ...compromisso, propriedadeId: 12 }} contas={[contaAnterior]} onClose={onClose} onLiquidado={onLiquidado} onErro={vi.fn()} />
    </PrivacidadeFinanceiraContexto.Provider>;
  }
  render(<Tela />);
  const modal = await screen.findByRole("dialog", { name: "Registrar pagamento" });
  fireEvent.keyDown(await screen.findByRole("combobox", { name: "Conta" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: /Conta anterior/ }));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "23.5" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Data da liquidação" }), { target: { value: "02/09/2026" } });
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Forma de liquidação" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: "Boleto" }));
  const nota = new File(["nota"], "nota.pdf", { type: "application/pdf" });
  soltar(nota);

  modo = "GASTOS";
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.getByRole("combobox", { name: "Banco (opcional)" })).toBeTruthy();
  modo = "CONTAS";
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível carregar as contas financeiras.");
  expect(screen.queryByText(/Conta anterior/)).toBeNull();
  expect(screen.getByRole("combobox", { name: "Conta" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Confirmar liquidação" }).hasAttribute("disabled")).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Recarregar contas" }));
  expect(screen.getByText("Carregando contas financeiras…")).toBeTruthy();
  expect(liquidarCompromisso).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => concluirConsulta(configuracao));
  expect(screen.getByRole("dialog", { name: "Registrar pagamento" })).toBe(modal);
  expect(screen.getByRole("combobox", { name: "Conta" }).textContent).toContain("Conta atualizada");
  expect(screen.getByRole("combobox", { name: "Forma de liquidação" }).textContent).toContain("Boleto");
  expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("23.5");
  expect((screen.getByRole("textbox", { name: "Data da liquidação" }) as HTMLInputElement).value).toBe("02/09/2026");
  expect(screen.getByText(nota.name)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Confirmar liquidação" }));
  await waitFor(() => expect(onLiquidado).toHaveBeenCalledTimes(1));
  expect(obterConfiguracoesFinanceiras).toHaveBeenCalledTimes(2);
  expect(obterConfiguracoesFinanceiras).toHaveBeenLastCalledWith(12, expect.any(AbortSignal), "nenhum");
  expect(anexarDocumentoOperacao).toHaveBeenCalledWith(compromisso.operacao.id, { arquivo: nota, tipo: "NOTA_FISCAL" }, 12);
  expect(liquidarCompromisso).toHaveBeenCalledWith(compromisso.id, expect.objectContaining({ contaId: contaAtual.id, valor: 23.5, data: "2026-09-02", formaPagamento: "BOLETO" }), 12);
});

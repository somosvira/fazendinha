// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConsultaFechamento } from "./ConsultaFechamento";
import * as api from "./api";
vi.mock("./api", () => ({ obterFechamento: vi.fn(), estornarConsumo: vi.fn() }));
const fechamento: api.Fechamento = { id: "f", inicio: "2026-10-01", fim: "2026-10-02", animalDias: 2, status: "CONFIRMADO", propriedadeId: 2, propriedade: { id: 2, nome: "Destino" }, lote: { id: "l", nome: "Matrizes" }, verValores: false, custoConhecido: null, coberturaCustoCompleta: false, centroCusto: { nome: "Pecuária" }, vigencia: { dieta: { nome: "Dieta", versao: 1 } }, participacoes: [], itens: [] };
beforeEach(() => { vi.clearAllMocks(); vi.mocked(api.obterFechamento).mockResolvedValue(fechamento); });
afterEach(cleanup);
describe("detalhe e formulário de estorno", () => {
  it("impede estornos simultâneos antes do próximo render", async () => {
    vi.mocked(api.estornarConsumo).mockImplementationOnce(() => new Promise(() => {}));
    render(<ConsultaFechamento id="f" estorno podeLancar onVoltar={vi.fn()} />);
    const motivo = await screen.findByLabelText("Motivo do estorno");
    fireEvent.change(motivo, { target: { value: "Consumo conferido" } });
    const form = motivo.closest("form")!;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(api.estornarConsumo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Estornando…" }).hasAttribute("disabled")).toBe(true);
  });
  it("abre revisão própria sem os cards de consulta e conserva o motivo ao falhar", async () => {
    vi.mocked(api.estornarConsumo).mockRejectedValueOnce(new Error("Período financeiro fechado"));
    const voltar = vi.fn();
    const { rerender } = render(<ConsultaFechamento id="f" estorno podeLancar onVoltar={voltar} />);
    await screen.findByLabelText("Motivo do estorno");
    expect(screen.queryByText("Consumo e estoque")).toBeNull();
    const botao = screen.getByRole("button", { name: "Confirmar estorno com motivo" });
    expect(botao.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Motivo do estorno"), { target: { value: "Revisão conferida" } });
    fireEvent.click(botao);
    await screen.findByText("Período financeiro fechado");
    expect(screen.getByLabelText("Motivo do estorno")).toHaveProperty("value", "Revisão conferida");
    expect(api.estornarConsumo).toHaveBeenCalledWith("f", { propriedadeId: 2, motivo: "Revisão conferida" });
    vi.mocked(api.estornarConsumo).mockResolvedValue({});
    vi.mocked(api.obterFechamento).mockResolvedValue({ ...fechamento, status: "ESTORNADO", motivoEstorno: "Revisão conferida" });
    fireEvent.click(botao);
    await waitFor(() => expect(screen.queryByLabelText("Motivo do estorno")).toBeNull());
    expect(screen.getByText(/excluído dos custos atuais/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(voltar).toHaveBeenCalledTimes(1);
    rerender(<ConsultaFechamento id="f" podeLancar onVoltar={voltar} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(voltar).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Descartar alterações?")).toBeNull();
  });
  it("protege um motivo ainda não confirmado", async () => {
    const voltar = vi.fn();
    render(<ConsultaFechamento id="f" estorno podeLancar onVoltar={voltar} />);
    const motivo = await screen.findByRole("textbox", { name: "Motivo do estorno" });
    fireEvent.change(motivo, { target: { value: "Sobra pesada" } });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(voltar).not.toHaveBeenCalled();
    expect(screen.getByText("Descartar alterações?")).toBeTruthy();
  });
  it("não abre estorno para usuário de consulta nem mostra custo", async () => {
    render(<ConsultaFechamento id="f" estorno podeLancar={false} onVoltar={vi.fn()} />);
    await screen.findByText("Consumo e estoque");
    expect(screen.queryByLabelText("Motivo do estorno")).toBeNull();
    expect(screen.queryByText("Custo conhecido")).toBeNull();
  });
});

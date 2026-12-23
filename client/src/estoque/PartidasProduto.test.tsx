// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PartidasProduto } from "./PartidasProduto";
import { listarPartidasNutricionais } from "../pecuaria/rebanho/nutricao/api";
vi.mock("../pecuaria/rebanho/nutricao/api", () => ({ listarPartidasNutricionais: vi.fn() }));
vi.mock("../api/propriedades", () => ({ listarPropriedades: vi.fn().mockResolvedValue([{ id: 2, nome: "Fazenda Rio Novo", ativo: true }]) }));
beforeEach(() => { vi.clearAllMocks(); vi.mocked(listarPartidasNutricionais).mockResolvedValue([]); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("controle de lotes por validade", () => {
  it("na ficha, só avisa o estoque sem validade e não mostra a chave de ativação", async () => {
    vi.mocked(listarPartidasNutricionais).mockResolvedValue([{ id: "l", codigo: "LEGADO", nome: "Sem validade", validade: null, saldo: "20", origemRastreio: "LEGADO_NAO_IDENTIFICADO" }]);
    render(<PartidasProduto somenteIdentificar unidade="un" produtoId="p" propriedadeId={2} rastreado onMudou={vi.fn()} />);
    expect(await screen.findByText("20 un sem validade")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Ativo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Identificar validade" }));
    expect(screen.getByRole("button", { name: "Confirmar identificação" })).toBeTruthy();
  });
  it("na ficha, sem estoque sem validade, não mostra nada", async () => {
    const { container } = render(<PartidasProduto somenteIdentificar produtoId="p" propriedadeId={2} rastreado onMudou={vi.fn()} />);
    await waitFor(() => expect(listarPartidasNutricionais).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
  });
  it("na edição, ativar abre a prévia e exige confirmação", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ revisao: "r", movimentosLegados: 0, saldos: [] }) }));
    const onMudou = vi.fn();
    render(<PartidasProduto configuracao produtoId="p" propriedadeId={2} rastreado={false} onMudou={onMudou} />);
    expect(screen.getByRole("button", { name: "Ajuda: controlar lotes por validade" })).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Controlar lotes por validade" }));
    await screen.findByRole("button", { name: "Confirmar ativação" });
    expect(onMudou).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("switch", { name: "Controlar lotes por validade" })).toBeTruthy();
  });
  it("confirma a prévia antes de tornar o controle permanente", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ revisao: "r", movimentosLegados: 1, saldos: [{ propriedadeId: 2, quantidade: "20" }] }) }).mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    const onMudou = vi.fn();
    render(<PartidasProduto configuracao produtoId="p" propriedadeId={2} rastreado={false} onMudou={onMudou} />);
    fireEvent.click(screen.getByRole("switch", { name: "Controlar lotes por validade" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar ativação" }));
    await waitFor(() => expect(onMudou).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ revisao: "r" });
    expect((screen.getByRole("switch", { name: "Controlar lotes por validade" }) as HTMLInputElement).disabled).toBe(true);
  });
  it("ativo sem saldo não oferece identificação nem cria lote", async () => {
    render(<PartidasProduto produtoId="p" propriedadeId={2} rastreado onMudou={vi.fn()} />);
    expect(screen.getByText("Ativo")).toBeTruthy();
    expect((screen.getByRole("switch", { name: "Controlar lotes por validade" }) as HTMLInputElement).disabled).toBe(true);
    await waitFor(() => expect(listarPartidasNutricionais).toHaveBeenCalled());
    expect(screen.queryByText("Identificar estoque sem validade")).toBeNull();
  });
  it("atualiza o saldo sem validade após identificação pelo cadastro", async () => {
    vi.mocked(listarPartidasNutricionais).mockResolvedValueOnce([{ id: "l", codigo: "LEGADO", nome: "Sem validade", validade: null, saldo: "4", origemRastreio: "LEGADO_NAO_IDENTIFICADO" }]);
    const props = { produtoId: "p", propriedadeId: 2, rastreado: true, onMudou: vi.fn() };
    const { rerender } = render(<PartidasProduto {...props} revisaoExterna={0} />);
    await screen.findByText("Identificar estoque sem validade");
    rerender(<PartidasProduto {...props} revisaoExterna={1} />);
    await waitFor(() => expect(screen.queryByText("Identificar estoque sem validade")).toBeNull());
    expect(listarPartidasNutricionais).toHaveBeenLastCalledWith("p", 2);
  });
  it("identificação fica nas opções avançadas apenas com saldo desconhecido positivo", async () => {
    vi.mocked(listarPartidasNutricionais).mockResolvedValue([{ id: "l", codigo: "LEGADO", nome: "Sem validade", validade: null, saldo: "4", origemRastreio: "LEGADO_NAO_IDENTIFICADO" }]);
    render(<PartidasProduto produtoId="p" propriedadeId={2} rastreado onMudou={vi.fn()} />);
    const opcao = await screen.findByText("Identificar estoque sem validade");
    expect(opcao.closest("details")?.open).toBe(false);
    fireEvent.click(opcao); fireEvent.click(screen.getByRole("button", { name: "Identificar validade do estoque existente" }));
    expect(screen.getByLabelText("Nome do lote (opcional)")).toBeTruthy();
    expect(screen.queryByLabelText("Código do lote")).toBeNull();
  });
  it("prévia da ativação mostra sítio cadastrado e preservação física", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ revisao: "r", movimentosLegados: 2, saldos: [{ propriedadeId: 2, quantidade: "20" }] }) }));
    render(<PartidasProduto produtoId="p" propriedadeId={2} rastreado={false} onMudou={vi.fn()} />);
    fireEvent.click(screen.getByRole("switch", { name: "Controlar lotes por validade" }));
    await screen.findByText(/Fazenda Rio Novo: 20/);
    expect(screen.getByText(/2 movimento\(s\) anteriores ficam sem validade/)).toBeTruthy();
  });
  it("prévia sem movimentos explicita ausência de saldo e lote vazio", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ revisao: "r", movimentosLegados: 0, saldos: [] }) }));
    render(<PartidasProduto produtoId="p" propriedadeId={2} rastreado={false} onMudou={vi.fn()} />);
    fireEvent.click(screen.getByRole("switch", { name: "Controlar lotes por validade" }));
    await screen.findByText(/A ativação é permanente/);
    expect(screen.queryByText(/na unidade do Produto/)).toBeNull();
    expect(screen.queryByText(/movimento\(s\) anteriores/)).toBeNull();
  });
});

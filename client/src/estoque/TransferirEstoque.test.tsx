// @vitest-environment jsdom
import { selecionarProduto } from "./seletor-produto.fixture";
import { alterarControle } from "../lib/controles.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { uid } from "../lib/uid.fixture";
import { TransferirEstoque } from "./TransferirEstoque";
import { buscarPaginaProdutos } from "./api";
import { listarPartidasNutricionais } from "../pecuaria/rebanho/nutricao/api";
vi.mock("./api", async original => ({ ...await original<typeof import("./api")>(), buscarPaginaProdutos: vi.fn().mockResolvedValue({ itens: [{ id: uid(1), nome: "Vacina", unidade: "ML", rastrearPartidas: false }], pagina: 1, porPagina: 10, total: 1 }) }));
const sitios = [{ id: 3, nome: "Rio Novo" }, { id: 4, nome: "Serra" }];
vi.mock("../pecuaria/rebanho/nutricao/api", () => ({ listarPartidasNutricionais: vi.fn().mockResolvedValue([]) }));
vi.mock("../propriedadeScope", () => ({ getPropriedadeAtiva: () => 3, comPropriedade: (headers: unknown) => headers }));
const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockResolvedValue({ ok: true, json: async () => ({ operacaoId: uid(2) }) }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
async function preparar() {
  const onSalvo = vi.fn();
  render(<TransferirEstoque sitios={sitios} onSalvo={onSalvo} onFechar={vi.fn()} />);
  await selecionarProduto("Produto", "Vacina");
  await alterarControle(screen.getByLabelText("Sítio de destino"), { target: { value: "4" } });
  await alterarControle(screen.getByRole("spinbutton", { name: "Quantidade (mL)" }), { target: { value: "2" } });
  return onSalvo;
}
describe("transferência de estoque", () => {
  it("mostra data antes de sítios, Produto, quantidade e seleção de lotes", async () => {
    await preparar();
    const data = screen.getByLabelText("Data");
    for (const rotulo of ["Sítio de origem", "Produto", "Quantidade (mL)"]) expect(data.compareDocumentPosition(screen.getByLabelText(rotulo)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("troca de origem não aplica resposta antiga e exige seleção dos lotes do novo sítio", async () => {
    // Os dois lotes devem estar válidos na data da transferência.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00-03:00") });
    vi.mocked(buscarPaginaProdutos).mockResolvedValueOnce({ itens: [{ id: uid(1), nome: "Vacina", unidade: "ML", rastrearPartidas: true }], pagina: 1, porPagina: 10, total: 1 });
    let liberar!: (dados: Awaited<ReturnType<typeof listarPartidasNutricionais>>) => void;
    vi.mocked(listarPartidasNutricionais).mockImplementationOnce(() => new Promise((resolve) => { liberar = resolve; })).mockResolvedValueOnce([{ id: uid(12), codigo: "SERRA", nome: "Lote Serra", saldo: "5", validade: "2026-12-31" }] as Awaited<ReturnType<typeof listarPartidasNutricionais>>);
    const onSalvo = await preparar();
    await alterarControle(screen.getByLabelText("Sítio de origem"), { target: { value: "4" } });
    await alterarControle(screen.getByLabelText("Sítio de destino"), { target: { value: "3" } });
    await waitFor(() => expect(listarPartidasNutricionais).toHaveBeenCalledWith(uid(1), 4));
    await act(async () => { liberar([{ id: uid(11), codigo: "RIO", nome: "Lote Rio", saldo: "10", validade: "2026-12-31" }] as Awaited<ReturnType<typeof listarPartidasNutricionais>>); });
    expect(screen.getByLabelText("Lote 1").textContent).toContain("Selecione um lote");
    await alterarControle(screen.getByLabelText("Motivo"), { target: { value: "Embalagem danificada" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    expect(fetchMock).not.toHaveBeenCalled(); expect(onSalvo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Lote 1"));
    const loteSerra = await screen.findByRole("option", { name: /Lote Serra/ });
    expect(screen.queryByRole("option", { name: /Lote Rio/ })).toBeNull();
    fireEvent.click(loteSerra);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ origemId: 4, destinoId: 3, partidas: [{ partidaId: uid(12), quantidade: 2 }] });
    expect(vi.mocked(listarPartidasNutricionais).mock.calls.map((c) => c.slice(0, 2))).toEqual([[uid(1), 3], [uid(1), 4]]);
  }, 12000);
  it.each(["", "  ", " abcd ", "x".repeat(201)])("destaca motivo inválido %s, foca e conserva os campos", async (motivo) => {
    await preparar();
    const campo = screen.getByLabelText("Motivo");
    await alterarControle(campo, { target: { value: motivo } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    expect(screen.getByRole("alert").textContent).toMatch(/motivo/);
    expect(document.activeElement).toBe(campo);
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByLabelText("Quantidade (mL)") as HTMLInputElement).value).toBe("2");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("envia motivo sem espaços e comunica sucesso", async () => {
    const onSalvo = await preparar();
    await alterarControle(screen.getByLabelText("Motivo"), { target: { value: "  Embalagem danificada  " } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/estoque/transferencias");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ produtoId: uid(1), origemId: 3, destinoId: 4, quantidade: "2", motivo: "Embalagem danificada" });
  });
  it("uma falha de rede conserva a chave se só muda a formatação e a troca se mudar a quantidade", async () => {
    const onSalvo = await preparar();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce(new Error("Rede indisponível"));
    const enviar = () => fireEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    await alterarControle(screen.getByLabelText("Motivo"), { target: { value: "Remessa semanal" } });
    enviar();
    await screen.findByText("Falha de conexão. Confira sua internet e tente novamente.");
    await alterarControle(screen.getByLabelText("Motivo"), { target: { value: " Remessa semanal " } });
    await alterarControle(screen.getByLabelText("Quantidade (mL)"), { target: { value: "2.0" } });
    enviar();
    await screen.findByText("Rede indisponível");
    await alterarControle(screen.getByLabelText("Quantidade (mL)"), { target: { value: "3" } });
    enviar();
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    const [primeiro, segundo, terceiro] = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(primeiro.chave).toBeTruthy();
    expect(segundo).toEqual(primeiro);
    expect(terceiro.chave).not.toBe(primeiro.chave);
  });
  it("erro de motivo retornado pela API permanece junto ao campo", async () => {
    await preparar();
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: "Revise o motivo", campo: "motivo" }) });
    await alterarControle(screen.getByLabelText("Motivo"), { target: { value: "Embalagem danificada" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    expect(await screen.findByText("Revise o motivo")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Motivo"));
  });
  it("bloqueia campos e confirmação durante envio, preservando chave após erro para reenvio", async () => {
    const onSalvo = await preparar();
    let liberar!: (resposta: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { liberar = resolve; }));
    await alterarControle(screen.getByLabelText("Motivo"), { target: { value: "Embalagem danificada" } });
    const confirmar = screen.getByRole("button", { name: "Confirmar transferência" }) as HTMLButtonElement;
    fireEvent.click(confirmar);
    expect(confirmar.disabled).toBe(true);
    expect(screen.getByLabelText("Motivo").closest("fieldset")?.disabled).toBe(true);
    fireEvent.click(confirmar);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    liberar({ ok: false, json: async () => ({ error: "Tente reenviar a transferência" }) });
    await screen.findByText("Tente reenviar a transferência");
    expect(confirmar.disabled).toBe(false);
    fireEvent.click(confirmar);
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(JSON.parse(fetchMock.mock.calls[1][1].body));
  });
});

it('Cancelar conserva o rascunho até confirmar o descarte', async () => {
  const fechar = vi.fn();
  render(<TransferirEstoque sitios={sitios} onSalvo={vi.fn()} onFechar={fechar}/>);
  await screen.findByRole('button', {name:'Produto'});
  fireEvent.change(screen.getByLabelText('Motivo'), {target:{value:'Embalagem danificada'}});
  fireEvent.click(screen.getByRole('button', {name:'Fechar'}));
  expect(fechar).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', {name:'Descartar alterações?'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name:'Continuar editando'}));
  expect((screen.getByLabelText('Motivo') as HTMLTextAreaElement).value).toBe('Embalagem danificada');
  fireEvent.click(screen.getByRole('button', {name:'Fechar'}));
  fireEvent.click(screen.getByRole('button', {name:'Descartar alterações'}));
  expect(fechar).toHaveBeenCalledOnce();
});

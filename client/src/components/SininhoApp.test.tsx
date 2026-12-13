// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ obterCaixa: vi.fn(), marcarCaixaLida: vi.fn() }));
const navegarPara = vi.hoisted(() => vi.fn());
vi.mock("../lib/notificacoesPush", () => ({ ...api, EVENTO_CAIXA: "terrano:caixa-notificacoes" }));
vi.mock("../router", () => ({ navegarPara }));
vi.mock("./NotificacoesApp", () => ({ NotificacoesApp: ({ aberto }: { aberto: boolean }) => (aberto ? <p>Configuração dos avisos</p> : null) }));

import { quandoChegou, SininhoApp } from "./SininhoApp";

const item = { id: "a", titulo: "Pagamento registrado", corpo: "Marco pagou R$ 50,00", url: "/financeiro/operacoes?operacao=1", createdAt: new Date().toISOString(), lida: false };

beforeEach(() => {
  api.obterCaixa.mockResolvedValue({ novas: 3, itens: [item] });
  api.marcarCaixaLida.mockResolvedValue({ marcadas: 3 });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("SininhoApp", () => {
  it("mostra o número de avisos novos no sininho", async () => {
    render(<SininhoApp />);
    expect(await screen.findByRole("button", { name: "Notificações: 3 novas" })).not.toBeNull();
    expect(screen.getByText("3")).not.toBeNull();
  });

  it("abrir lista os avisos, zera o número e leva à tela do aviso", async () => {
    render(<SininhoApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Notificações: 3 novas" }));
    const aviso = await screen.findByRole("button", { name: /Pagamento registrado/ });
    await waitFor(() => expect(api.marcarCaixaLida).toHaveBeenCalledTimes(1));
    // Com a folha aberta, o resto da tela fica escondido dos leitores de tela.
    expect(await screen.findByRole("button", { name: "Notificações", hidden: true })).not.toBeNull();
    fireEvent.click(aviso);
    expect(navegarPara).toHaveBeenCalledWith("/financeiro/operacoes?operacao=1");
  });

  it("recarrega o número quando chega um aviso com o app aberto", async () => {
    render(<SininhoApp />);
    await screen.findByRole("button", { name: "Notificações: 3 novas" });
    api.obterCaixa.mockResolvedValue({ novas: 4, itens: [] });
    act(() => { window.dispatchEvent(new Event("terrano:caixa-notificacoes")); });
    expect(await screen.findByRole("button", { name: "Notificações: 4 novas" })).not.toBeNull();
  });

  it("a configuração dos avisos abre pelo rodapé da lista", async () => {
    render(<SininhoApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Notificações: 3 novas" }));
    fireEvent.click(await screen.findByRole("button", { name: "Configurar avisos" }));
    expect(await screen.findByText("Configuração dos avisos")).not.toBeNull();
  });
});

describe("quandoChegou", () => {
  const agora = new Date("2026-12-07T18:00:00-03:00");
  it.each([
    ["2026-12-07T17:59:40-03:00", "agora"],
    ["2026-12-07T17:45:00-03:00", "há 15 min"],
    ["2026-12-07T15:00:00-03:00", "há 3 h"],
    ["2026-12-06T14:30:00-03:00", "ontem, 14:30"],
    ["2026-12-05T09:10:00-03:00", "05/12, 09:10"],
  ])("%s vira %s", (iso, esperado) => expect(quandoChegou(iso, agora)).toBe(esperado));
});

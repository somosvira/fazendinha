// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { DashboardCompromissos } from "./DashboardCompromissos";
import { getHojeISO } from "../lib/hoje";
import type { Compromisso } from "./novo-api";
import { uid } from "../lib/uid.fixture";
afterEach(cleanup);

it("apresenta o próximo vencimento fora dos sete dias sem alterar o grupo e abre seus detalhes", () => {
  const data = new Date(`${getHojeISO()}T00:00:00Z`);
  data.setUTCDate(data.getUTCDate() + 10);
  const item: Compromisso = { id: uid(1), seq: 1, tipo: "PAGAR", status: "PENDENTE", saldoPendente: "100", valorOriginal: "100", valorLiquidado: "0", dataVencimento: data.toISOString().slice(0, 10), numeroParcela: 1, totalParcelas: 1, vencido: false, parceiro: null, operacao: { id: uid(10), numero: 10, descricao: "Manutenção do trator", tipo: "SERVICO" } };
  render(<DashboardCompromissos itens={[item]} href="/financeiro/compromissos" onLiquidar={vi.fn()} />);
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.getByText("Nenhum compromisso próximo.")).toBeTruthy();
  expect(screen.getByText(/fora dos próximos 7 dias/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Manutenção do trator/ }));
  expect(screen.getByRole("dialog", { name: "Detalhes do compromisso" })).toBeTruthy();
});

it("mantém o tipo na agenda do celular sem oferecer lançamentos em consulta", () => {
  vi.stubGlobal("innerWidth", 360);
  try {
    const item: Compromisso = { id: uid(2), seq: 2, tipo: "PAGAR", status: "PENDENTE", saldoPendente: "100", valorOriginal: "100", valorLiquidado: "0", dataVencimento: getHojeISO(), numeroParcela: 1, totalParcelas: 1, vencido: false, parceiro: null, operacao: { id: uid(12), numero: 12, descricao: "Serviço", tipo: "SERVICO" } };
    render(<DashboardCompromissos integrado itens={[item, { ...item, id: uid(3), tipo: "RECEBER" }]} href="/financeiro/compromissos" />);
    expect(screen.getByText("A pagar")).toBeTruthy();
    expect(screen.getByText("A receber")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Registrar/ })).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("no celular preserva os nomes e separa abrir o detalhe de registrar pagamento", () => {
  vi.stubGlobal("innerWidth", 360);
  try {
    const pagar = vi.fn();
    const item: Compromisso = { id: uid(2), seq: 2, tipo: "PAGAR", status: "PENDENTE", saldoPendente: "975.50", valorOriginal: "975.50", valorLiquidado: "0", dataVencimento: getHojeISO(), numeroParcela: 1, totalParcelas: 1, vencido: false, parceiro: null, operacao: { id: uid(12), numero: 12, descricao: "Manutenção do trator", tipo: "SERVICO" } };
    render(<DashboardCompromissos integrado itens={[item]} href="/financeiro/compromissos" onLiquidar={pagar} />);
    expect(screen.getByRole("tab", { name: "Próximos 7 dias (1)" }).textContent).toBe("7 dias (1)");
    expect(screen.getByRole("link", { name: "Ver todos" }).getAttribute("href")).toBe("/financeiro/compromissos");
    fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento" }));
    expect(pagar).toHaveBeenCalledWith(item);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Manutenção do trator/ }));
    expect(screen.getByRole("dialog", { name: "Detalhes do compromisso" })).toBeTruthy();
    expect(pagar).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

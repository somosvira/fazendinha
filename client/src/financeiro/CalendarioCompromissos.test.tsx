// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { CalendarioCompromissos } from "./CalendarioCompromissos";
import type { Compromisso } from "./novo-api";
import { diasDoCalendario, deslocarMes } from "../lib/calendario";
import { uid } from "../lib/uid.fixture";

afterEach(cleanup);
const itens: Compromisso[] = [
  { id: uid(1), seq: 1, tipo: "PAGAR", status: "PARCIAL", saldoPendente: "50", valorOriginal: "100", valorLiquidado: "50", dataVencimento: "2026-09-01T00:00:00Z", numeroParcela: 1, totalParcelas: 2, vencido: true, parceiro: null, operacao: { id: uid(10), numero: 10, descricao: "Veterinário", tipo: "SERVICO" } },
  { id: uid(2), seq: 2, tipo: "RECEBER", status: "PENDENTE", saldoPendente: "200", valorOriginal: "200", valorLiquidado: "0", dataVencimento: "2026-09-01", numeroParcela: 1, totalParcelas: 1, vencido: false, parceiro: null, operacao: { id: uid(11), numero: 11, descricao: "Venda de leite", tipo: "VENDA" } },
];
function Calendario({ mesInicial = "2026-09", onLiquidar = vi.fn() }: { mesInicial?: string; onLiquidar?: (compromisso: Compromisso) => void }) {
  const [mes, setMes] = useState(mesInicial);
  return <CalendarioCompromissos itens={itens} mes={mes} onChangeMes={setMes} onLiquidar={onLiquidar} />;
}

describe("calendário de compromissos", () => {
  it("agrupa no dia financeiro correto e permite liquidar pelo detalhe sem duplicar a parcela", () => {
    const liquidar = vi.fn();
    const { container } = render(<Calendario onLiquidar={liquidar} />);
    const dia = within(container.querySelector('[data-dia="2026-09-01"]') as HTMLElement);
    expect(dia.getAllByRole("button")).toHaveLength(2);
    fireEvent.click(dia.getByRole("button", { name: /\(1\/2\) Veterinário, a pagar/ }));
    const modal = within(screen.getByRole("dialog"));
    expect(modal.getByRole("heading", { name: "(1/2) Veterinário" })).toBeTruthy();
    expect(modal.getByRole("link", { name: "OP-0010" }).getAttribute("href")).toBe(`/financeiro/operacoes/${uid(10)}`);
    fireEvent.click(modal.getByRole("button", { name: "Registrar pagamento" }));
    expect(liquidar).toHaveBeenCalledWith(itens[0]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("inclui as pontas da grade e não calcula o saldo de meses fora da tela", () => {
    const fora = vi.fn(() => "10");
    const { container } = render(<CalendarioCompromissos mes="2026-09" onChangeMes={vi.fn()} itens={[
      { ...itens[0], dataVencimento: "2026-08-30" },
      { ...itens[1], dataVencimento: "2026-10-03T00:00:00Z" },
      { ...itens[1], id: uid(3), dataVencimento: "2026-10-04", get saldoPendente() { return fora(); } },
    ]} />);
    expect(container.querySelector('[data-dia="2026-08-30"] button')).toBeTruthy();
    expect(container.querySelector('[data-dia="2026-10-03"] button')).toBeTruthy();
    expect(fora).not.toHaveBeenCalled();
  });

  it("navega entre meses e apresenta meses vazios", () => {
    render(<Calendario />);
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByRole("heading", { name: "Outubro de 2026" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Nenhum compromisso neste mês");
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(screen.getByRole("button", { name: /Venda de leite, a receber/ })).toBeTruthy();
  });

  it("calcula semanas completas inclusive na virada do ano e em fevereiro bissexto", () => {
    const fevereiro = diasDoCalendario("2024-02");
    expect(fevereiro.some(d => d.data === "2024-02-29")).toBe(true);
    expect(fevereiro).toHaveLength(35);
    expect(diasDoCalendario("2026-08")).toHaveLength(42);
    expect(deslocarMes("2026-12", 1)).toBe("2027-01");
    expect(deslocarMes("2026-01", -1)).toBe("2025-12");
  });
});


it("usa agenda mensal no celular e mantém detalhes e liquidação acessíveis", () => {
  const largura = window.innerWidth;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 391 });
  try {
    const liquidar = vi.fn();
    render(<CalendarioCompromissos itens={itens} mes="2026-09" onChangeMes={vi.fn()} onLiquidar={liquidar} />);
    const agenda = within(screen.getByRole("list", { name: "Agenda do mês" }));
    expect(agenda.getAllByRole("listitem")).toHaveLength(itens.filter(c => c.dataVencimento.startsWith("2026-09")).length);
    expect(screen.queryByRole("region", { name: "Dias do calendário" })).toBeNull();
    fireEvent.click(agenda.getByRole("button", { name: /Veterinário/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Registrar pagamento" }));
    expect(liquidar).toHaveBeenCalledWith(itens[0]);
  } finally { Object.defineProperty(window, "innerWidth", { configurable: true, value: largura }); }
});

it("resume o mês por dia e mantém todos os compromissos e a liquidação nos detalhes", () => {
  const liquidar = vi.fn();
  render(<CalendarioCompromissos resumo itens={itens} mes="2026-09" onChangeMes={vi.fn()} onLiquidar={liquidar} />);
  fireEvent.click(screen.getByRole("button", { name: "01/09/2026: 2 compromissos" }));
  const dia = within(screen.getByRole("dialog", { name: "Compromissos de 01/09/2026" }));
  expect(dia.getByRole("button", { name: /Veterinário/ })).toBeTruthy();
  expect(dia.getByRole("button", { name: /Venda de leite/ })).toBeTruthy();
  fireEvent.click(dia.getByRole("button", { name: /Veterinário/ }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Registrar pagamento" }));
  expect(liquidar).toHaveBeenCalledWith(itens[0]);
});

it("abrevia o mês no celular, preserva a leitura completa e a navegação na virada do ano", () => {
  vi.stubGlobal("innerWidth", 320);
  try {
    render(<Calendario mesInicial="2026-12" />);
    expect(screen.getByRole("heading", { name: "Dezembro de 2026" }).textContent).toBe("Dez 2026");
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByRole("heading", { name: "Janeiro de 2027" }).textContent).toBe("Jan 2027");
  } finally {
    vi.unstubAllGlobals();
  }
});

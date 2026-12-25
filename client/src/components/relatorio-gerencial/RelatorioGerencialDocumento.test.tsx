// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RelatorioGerencialDocumento } from "./RelatorioGerencialDocumento";
import type { RelatorioGerencialDTO } from "./types";

afterEach(cleanup);

const dtoExemplo: RelatorioGerencialDTO = {
  meta: { geradoEm: "2026-09-08T12:00:00.000Z", propriedade: { id: 1, nome: "Sede" }, periodo: { inicio: "2026-03-01", fim: "2026-03-31" }, regime: "ambos", hoje: "2026-09-08" },
  resumo: { entradas: 1000.5, saidas: 400, resultado: 600.5, saldoContasFinal: 5000, nLancamentos: 3, aPagar: 250, aReceber: 0 },
  saldoContas: { contas: [{ id: "acct-1", nome: "Sicoob", banco: "756", saldoInicial: 4399.5, entradas: 1000.5, saidas: 400, saldoFinal: 5000 }], total: { saldoInicial: 4399.5, entradas: 1000.5, saidas: 400, saldoFinal: 5000 } },
  entradasSaidas: { meses: [{ mes: "2026-03", entradas: 1000.5, saidas: 400, resultado: 600.5 }], total: { entradas: 1000.5, saidas: 400, resultado: 600.5 } },
  resultado: { receita: 1000.5, despesa: 400, resultado: 600.5, porAtividade: [{ atividade: "leite", receita: 1000.5, despesa: 400, resultado: 600.5 }, { atividade: "cafe", receita: 0, despesa: 0, resultado: 0 }, { atividade: "outros", receita: 0, despesa: 0, resultado: 0 }] },
  compromissos: { hoje: "2026-09-08", aPagar: { total: 250, vencido: 250, aVencer: 0, quantidade: 1, itens: [{ id: "comp-9", descricao: "Energia", fornecedor: "Cemig", categoria: "Energia elétrica", valor: 250, dataVencimento: "2026-03-20", diasAtraso: 172, vencido: true }] }, aReceber: { total: 0, vencido: 0, aVencer: 0, quantidade: 0, itens: [] } },
  categorias: { itens: [{ categoria: "Ração", total: 300, pct: 75 }, { categoria: "Cerca", total: 100, pct: 25 }], centros: [{ centro: "Atv. Leiteira", total: 400, pct: 100 }] },
  operacoes: [{ tipo: "receita", quantidade: 1, valor: 1000.5, entraNoTotal: true }, { tipo: "despesa", quantidade: 2, valor: 400, entraNoTotal: true }, { tipo: "transferencia", quantidade: 0, valor: 0, entraNoTotal: false }, { tipo: "compromisso", quantidade: 1, valor: 250, entraNoTotal: false }, { tipo: "parcial", quantidade: 0, valor: 0, entraNoTotal: false }, { tipo: "estorno", quantidade: 1, valor: 80, entraNoTotal: false }],
  rastreabilidade: { totalLancamentos: 4, estornados: 1, comDocumento: 3, semDocumento: 1, comNotaFiscal: 2, semNotaFiscal: 2, semCentroCusto: 0, mesesFechados: ["2026-03"], mesesAbertos: [] },
};

const vazio: RelatorioGerencialDTO = {
  ...dtoExemplo,
  resumo: { entradas: 0, saidas: 0, resultado: 0, saldoContasFinal: 0, nLancamentos: 0, aPagar: 0, aReceber: 0 },
  saldoContas: { contas: [], total: { saldoInicial: 0, entradas: 0, saidas: 0, saldoFinal: 0 } },
  entradasSaidas: { meses: [{ mes: "2026-03", entradas: 0, saidas: 0, resultado: 0 }], total: { entradas: 0, saidas: 0, resultado: 0 } },
  resultado: { receita: 0, despesa: 0, resultado: 0, porAtividade: [] },
  compromissos: { hoje: "2026-09-08", aPagar: { total: 0, vencido: 0, aVencer: 0, quantidade: 0, itens: [] }, aReceber: { total: 0, vencido: 0, aVencer: 0, quantidade: 0, itens: [] } },
  categorias: { itens: [], centros: [] },
  operacoes: dtoExemplo.operacoes.map((o) => ({ ...o, quantidade: 0, valor: 0 })),
  rastreabilidade: { totalLancamentos: 0, estornados: 0, comDocumento: 0, semDocumento: 0, comNotaFiscal: 0, semNotaFiscal: 0, semCentroCusto: 0, mesesFechados: [], mesesAbertos: ["2026-03"] },
};

describe("RelatorioGerencialDocumento", () => {
  it("mostra o título salvo no relatório com os metadados de geração", () => {
    render(<RelatorioGerencialDocumento dto={dtoExemplo} titulo="Relatório da Sede" />);
    expect(screen.getByRole("heading", { level: 1, name: "Relatório da Sede" })).toBeTruthy();
    expect(screen.getByText(/Gerado em/)).toBeTruthy();
    expect(screen.getByText("Terrano · Sede")).toBeTruthy();
    expect(screen.getAllByText(/Regime: realizado e previsto/).length).toBeGreaterThanOrEqual(1);
  });

  it("mantém realizado e previsto em blocos separados, sem somar compromissos ao saldo", () => {
    render(<RelatorioGerencialDocumento dto={dtoExemplo} titulo="Gerencial" />);
    const realizado = screen.getByRole("region", { name: "Resumo executivo" });
    expect(within(realizado).getByText("R$ 5.000,00")).toBeTruthy();
    const previsto = screen.getByRole("region", { name: "Compromissos a pagar e a receber" });
    expect(within(previsto).getByText(/Previsto/)).toBeTruthy();
    expect(within(previsto).getByText("Energia")).toBeTruthy();
    expect(within(realizado).queryByText("Energia")).toBeNull();
  });

  it("no regime realizado não renderiza a seção de compromissos", () => {
    render(<RelatorioGerencialDocumento dto={{ ...dtoExemplo, meta: { ...dtoExemplo.meta, regime: "realizado" }, compromissos: null }} titulo="Gerencial" />);
    expect(screen.queryByRole("region", { name: "Compromissos a pagar e a receber" })).toBeNull();
    expect(screen.queryByText("Previsto — a pagar")).toBeNull();
  });

  it("mostra só as seções de previsão e de recorte no regime previsto", () => {
    render(<RelatorioGerencialDocumento dto={{ ...dtoExemplo, meta: { ...dtoExemplo.meta, regime: "previsto" } }} titulo="Gerencial" />);
    expect(screen.queryByRole("region", { name: "Saldo por conta" })).toBeNull();
    expect(screen.queryByText("Entradas realizadas")).toBeNull();
    expect(screen.queryByText(/regime de caixa/i)).toBeNull();
    expect(screen.getByRole("region", { name: "Compromissos a pagar e a receber" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Rastreabilidade e documentos" })).toBeTruthy();
  });

  it("estado vazio produz documento válido com avisos, sem tabelas enganosas", () => {
    render(<RelatorioGerencialDocumento dto={vazio} titulo="Gerencial" />);
    expect(screen.getAllByText("Sem registros no período").length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText("Sicoob")).toBeNull();
    expect(within(screen.getByRole("region", { name: "Resumo executivo" })).getByText(/^0 lançamentos realizados/)).toBeTruthy();
  });
});

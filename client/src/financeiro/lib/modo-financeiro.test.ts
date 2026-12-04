import { describe, expect, it } from "vitest";
import { modoDoSitio, possuiSitioComContas, transacaoImediataDaOperacao, vinculoDaLiquidacao } from "./modo-financeiro";

describe("escopo do modo financeiro", () => {
  const misto = { modosPorPropriedade: { 11: "GASTOS", 13: "CONTAS" } } as const;

  it("resolve o modo pela propriedade e mantém a área bancária do consolidado misto", () => {
    expect(modoDoSitio(misto, 11)).toBe("GASTOS");
    expect(modoDoSitio(misto, 13)).toBe("CONTAS");
    expect(modoDoSitio(misto, null)).toBeUndefined();
    expect(possuiSitioComContas(misto, null)).toBe(true);
    expect(possuiSitioComContas(misto, 11)).toBe(false);
    expect(possuiSitioComContas(misto, 99)).toBe(false);
  });

  it("oculta a área bancária quando todos os sítios usam Gastos", () => {
    const gastos = { modosPorPropriedade: { 11: "GASTOS", 13: "GASTOS" } } as const;
    expect(modoDoSitio(gastos, null)).toBe("GASTOS");
    expect(possuiSitioComContas(gastos, null)).toBe(false);
  });

  it("mantém o modo padrão quando recebe uma resposta antiga", () => {
    expect(modoDoSitio({}, null)).toBe("CONTAS");
    expect(possuiSitioComContas({}, null)).toBe(true);
  });

  it("envia banco de referência em Gastos e conta em Contas", () => {
    expect(vinculoDaLiquidacao("CONTAS", "conta", "Sicredi")).toEqual({ contaId: "conta" });
    expect(vinculoDaLiquidacao("GASTOS", "conta", " Sicredi ")).toEqual({ bancoReferencia: "Sicredi" });
    expect(vinculoDaLiquidacao("GASTOS", "conta", "")).toEqual({});
  });
});


it("conserva o acordo original quando uma compra a prazo já teve baixa de parcela", () => {
  const baixa = { id: "baixa", seq: 2, tipo: "PAGAMENTO" };
  const estorno = { id: "estorno", seq: 3, tipo: "REVERSAO" };
  const parcela = { liquidacoes: [{ transacao: baixa }] };
  const base = { compromissos: [parcela, {}, {}], transacoes: [baixa, estorno] } as Parameters<typeof transacaoImediataDaOperacao>[0];
  expect(transacaoImediataDaOperacao(base)).toBeUndefined();
  const entrada = { id: "entrada", seq: 1, tipo: "PAGAMENTO" };
  expect(transacaoImediataDaOperacao({ ...base, transacoes: [entrada, ...base.transacoes] as typeof base.transacoes })).toBe(entrada);
  expect(transacaoImediataDaOperacao({
    ...base,
    transacoes: [baixa, entrada, estorno] as typeof base.transacoes,
    compromissos: [{ parcelaImediata: true, liquidacoes: [{ transacao: entrada }] }, ...base.compromissos] as typeof base.compromissos,
  })).toBe(entrada);
});

it.each(["APORTE", "RETIRADA"])("conserva a transação original do legado para %s", tipo => {
  const original = { id: "original", seq: 1, tipo, status: "REVERTIDA", data: "2026-10-01", valorTotal: "10", formaPagamento: null, movimentos: [] };
  const operacao = { compromissos: [], transacoes: [original, { ...original, id: "estorno", seq: 2, tipo: "REVERSAO", status: "CONFIRMADA" }] };
  expect(transacaoImediataDaOperacao(operacao)).toBe(original);
});

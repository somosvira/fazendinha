import { describe, expect, it } from "vitest";
import { classificarLancamentoRealizado, ratearCompromissos } from "./classificacao.js";
import { uid } from "../../lib/uid.fixture.js";
import { agruparOperacoesHistoricoFolha, conferirAlocacoes, conferirDatasPagamentoFolha, mesFolha } from "./folha.regras.js";
import { pagarFolhaSchema } from "./folha.schemas.js";
import { valoresCompromisso, dinheiro } from "./regras.js";

describe("composição do pagamento de folha", () => {
  const id = uid(1);
  const input = (linhas: { itemId: string; valor: string }[]) => pagarFolhaSchema.parse({
    chave: uid(3), itens: [{ itemId: id, valor: "0.30", saldoEsperado: "1.00" }],
    debitos: linhas.map(item => ({ data: "2026-11-01", alocacoes: [item] })),
  });

  it("soma exatamente as parcelas confirmadas em dois débitos", () => {
    const plano = conferirAlocacoes(input([{ itemId: id, valor: "0.10" }, { itemId: id, valor: "0.20" }]));
    expect(plano.total.toFixed(2)).toBe("0.30");
    expect(plano.debitos.map(d => d.total.toFixed(2))).toEqual(["0.10", "0.20"]);
  });

  it("rejeita alocações fora da seleção e valores que não fecham", () => {
    expect(() => conferirAlocacoes(input([{ itemId: uid(2), valor: "0.30" }]))).toThrow("fora da seleção");
    expect(() => conferirAlocacoes(input([{ itemId: id, valor: "0.31" }]))).toThrow("fechar cada valor");
  });

  it("mantém valor já pago ao desfazer somente a conciliação", () => {
    const confirmado = { status: "CONFIRMADA" };
    const resultado = valoresCompromisso({ status: "PARCIAL", valorOriginal: dinheiro(1000), liquidacoes: [
      { valor: dinheiro(400), transacao: confirmado },
      { valor: dinheiro(600), transacao: confirmado, revogadoEm: new Date("2026-11-02") },
    ] });
    expect(resultado.valorLiquidado.toFixed(2)).toBe("400.00");
    expect(resultado.saldoExigivel.toFixed(2)).toBe("600.00");
  });

  it("agrupa baixas ativas e estornadas pela OP sem depender da ordem das transações", () => {
    const baixa = (data: string, valor: number, ativa: boolean) => ({ id, numero: 1, data: new Date(data), valor: dinheiro(valor), ativa });
    const baixas = [baixa("2026-11-02", 100, true), baixa("2026-11-01", 50, true), baixa("2026-11-03", 200, false)];
    const atual = [{ id, numero: 1, data: "2026-11-02", valor: "150.00", valorEstornado: "200.00", status: "CONFIRMADA" }];
    expect(agruparOperacoesHistoricoFolha(baixas)).toEqual(atual);
    expect(agruparOperacoesHistoricoFolha([...baixas].reverse())).toEqual(atual);
    expect(agruparOperacoesHistoricoFolha(baixas.map(b => ({ ...b, ativa: false })))).toEqual([
      { id, numero: 1, data: "2026-11-03", valor: "350.00", valorEstornado: "350.00", status: "CANCELADA" },
    ]);
  });

  it("separa no caixa a parte conciliada, conservando o valor total do débito", () => {
    const transacao = { id, tipo: "PAGAMENTO", operacao: null, debitosFolha: [{
      pagamento: { operacao: { id: uid(3), tipo: "PAGAMENTO_FOLHA_SALARIAL", status: "CONFIRMADA", descricao: null, categoriaId: uid(2), categoriaNome: "Salários" } },
      liquidacoes: [{ valor: dinheiro(600), compromisso: { parceiroId: null }, itemFolha: { nome: "Ana" } }],
    }] };
    expect(classificarLancamentoRealizado({ transacao, valor: dinheiro(1000) }).map(p => [p.categoriaNome, p.valor.toFixed(2)]))
      .toEqual([["Salários", "600.00"], ["Sem categoria", "400.00"]]);
    const movimentos = [{ id: uid(4), valor: dinheiro(500) }, { id: uid(5), valor: dinheiro(500) }];
    const depositos = movimentos.map(m => classificarLancamentoRealizado({ ...m, transacao: { ...transacao, movimentos } }));
    expect(depositos.map(partes => partes.map(p => [p.folha?.nome ?? null, p.valor.toFixed(2)]))).toEqual([
      [["Ana", "500.00"]], [["Ana", "100.00"], [null, "400.00"]],
    ]);
  });

  it("calcula parcela pendente liquidada parcialmente por uma OP executora", () => {
    const parcelas = ratearCompromissos({
      itens: [], transacoes: [], categoriaNome: "Salários", valorTotal: dinheiro(1000), compromissos: [{
        seq: 1, id, status: "PARCIAL", valorOriginal: dinheiro(1000), liquidacoes: [
          { transacaoId: uid(2), valor: dinheiro(400), transacao: { status: "CONFIRMADA" } },
        ],
      }],
    });
    expect(parcelas.get(id)?.[0].valor.toFixed(2)).toBe("600.00");
  });

  it("recusa data futura de pagamento no fuso da fazenda", () => {
    const agora = new Date("2026-12-10T01:00:00Z"); // Ainda é dia 9 em São Paulo.
    expect(() => conferirDatasPagamentoFolha(["2026-12-09"], agora)).not.toThrow();
    expect(() => conferirDatasPagamentoFolha(["2026-12-09", "2026-12-10"], agora)).toThrow("não pode ser futura");
  });

  it("consulta a competência até o início do mês seguinte, em UTC", () => {
    expect(mesFolha("2026-12")).toEqual({ inicio: new Date("2026-12-01"), fim: new Date("2027-01-01") });
  });
});

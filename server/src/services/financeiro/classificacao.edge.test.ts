import { describe, expect, it, vi } from "vitest";

// Usa a implementação real selecionada pelo Prisma no bundle do Worker.
// O Decimal do Node possui métodos extras e não reproduz esse erro.
vi.mock("@prisma/client", async (importOriginal) => {
  const client = await importOriginal<typeof import("@prisma/client")>();
  const { Decimal } = await import("@prisma/client/runtime/wasm-compiler-edge");
  return { ...client, Prisma: { ...client.Prisma, Decimal } };
});

import { Prisma } from "@prisma/client";
import { classificarFluxo, classificarLancamentoRealizado, ratearCategorias, ratearCompromissos } from "./classificacao.js";
import { uid } from "../../lib/uid.fixture.js";

describe("classificação no runtime do Worker", () => {
  const operacao = {
    valorTotal: new Prisma.Decimal("0.03"),
    itens: [
      { id: uid(1), ordem: 1, categoriaId: uid(101), categoriaNome: "Custeio", valorTotal: new Prisma.Decimal("0.01") },
      { id: uid(2), ordem: 2, categoriaId: uid(102), categoriaNome: "Investimento", valorTotal: new Prisma.Decimal("0.02") },
    ],
    transacoes: [
      { id: uid(11), seq: 1, tipo: "PAGAMENTO", valorTotal: new Prisma.Decimal("0.01"), reversaoDeId: null, status: "CONFIRMADA" },
    ],
  };

  it("rateia centavos sem os atalhos round/floor disponíveis apenas no Node", () => {
    expect(ratearCategorias(operacao, "0.01").map(p => p.valor.toFixed(2))).toEqual(["0.00", "0.01"]);
    expect(ratearCategorias(operacao, "-0.01").map(p => p.valor.toFixed(2))).toEqual(["0.00", "-0.01"]);
    expect(ratearCategorias(null, "1.235")[0].valor.toFixed(2)).toBe("1.24");
  });

  it("conserva o saldo por categoria após pagamento parcial e estorno", () => {
    expect(classificarFluxo(operacao).saldo.map(p => p.valor.toFixed(2))).toEqual(["0.01", "0.01"]);
    const compromissos = [{ id: uid(21), seq: 1, status: "PARCIAL", valorOriginal: new Prisma.Decimal("0.03"), liquidacoes: [{ transacaoId: uid(11), valor: new Prisma.Decimal("0.01") }] }];
    expect(ratearCompromissos({ ...operacao, compromissos }).get(uid(21))!.map(p => p.valor.toFixed(2))).toEqual(["0.01", "0.01"]);
    const estornada = { ...operacao, transacoes: [...operacao.transacoes, { id: uid(12), seq: 2, tipo: "REVERSAO", valorTotal: new Prisma.Decimal("0.01"), reversaoDeId: uid(11), status: "CONFIRMADA" }] };
    expect(classificarFluxo(estornada).saldo.map(p => p.valor.toFixed(2))).toEqual(["0.01", "0.02"]);
  });

  it("reparte o débito conciliado entre movimentos com estorno simétrico", () => {
    const movimentos = [{ id: uid(31), valor: new Prisma.Decimal("500.01") }, { id: uid(32), valor: new Prisma.Decimal("500.00") }];
    const debitosFolha = [{
      pagamento: { operacao: { id: uid(41), status: "CONFIRMADA", descricao: null, categoriaId: uid(101), categoriaNome: "Salários" } },
      liquidacoes: [{ valor: new Prisma.Decimal("600.02"), compromisso: { parceiroId: uid(51) }, itemFolha: { nome: "Ana" } }],
    }];
    const pagamento = { id: uid(61), tipo: "PAGAMENTO", operacao: null, movimentos, debitosFolha };
    const estorno = { ...pagamento, tipo: "REVERSAO", debitosFolha: [], reversaoDe: { debitosFolha } };
    const classificar = (transacao: typeof pagamento) => movimentos.map(m =>
      classificarLancamentoRealizado({ ...m, transacao }).map(p => [p.folha?.parceiroId ?? null, p.valor.toFixed(2)]),
    );
    expect(classificar(pagamento)).toEqual([[[uid(51), "500.01"]], [[uid(51), "100.01"], [null, "399.99"]]]);
    expect(classificar(estorno)).toEqual([[[uid(51), "-500.01"]], [[uid(51), "-100.01"], [null, "-399.99"]]]);
  });
});

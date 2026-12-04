import { Prisma } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../db.js";
import { listarRealizadosDoPeriodo, projetarLancamentos } from "./lancamentos-realizados.js";
import { movimentoRealizado } from "./dashboard.calc.js";

const valor = new Prisma.Decimal(1000);
const pagamento = {
  id: "pagamento", seq: 10, tipo: "PAGAMENTO" as const, status: "CONFIRMADA",
  valorTotal: valor, semMovimentoConta: true, propriedade: { modoFinanceiro: "GASTOS" as const },
  movimentos: [], reversaoDe: null,
};

describe("leituras de pagamentos e recebimentos", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it("reconhece o pagamento pelo modo de registro mesmo depois de o sítio voltar a usar contas", () => {
    const [linha] = projetarLancamentos({ ...pagamento, propriedade: { modoFinanceiro: "CONTAS" } });
    expect(linha).toMatchObject({ id: "pagamento", contaId: null, movimentoId: null, direcao: "SAIDA" });
    expect(movimentoRealizado(linha)).toEqual({ campo: "saidas", valor });
  });

  it("um estorno reduz a natureza original em sua própria data", () => {
    const data = new Date("2026-11-01");
    const [linha] = projetarLancamentos({ ...pagamento, tipo: "REVERSAO", data, reversaoDe: { tipo: "PAGAMENTO" } });
    expect(linha.transacao.data).toEqual(data);
    expect(movimentoRealizado(linha)).toEqual({ campo: "saidas", valor: valor.negated() });
  });

  it("um pagamento legado mantém valor e direção, com identidade bancária oculta no modo Gastos", () => {
    const movimento = { id: "movimento", seq: 4, contaId: "conta", direcao: "SAIDA" as const, valor };
    const transacao = { ...pagamento, semMovimentoConta: false, movimentos: [movimento] };
    expect(projetarLancamentos(transacao)).toEqual([expect.objectContaining({ id: movimento.id, seq: movimento.seq, valor, contaId: null, movimentoId: null })]);
    expect(projetarLancamentos({ ...transacao, propriedade: { modoFinanceiro: "CONTAS" } })[0])
      .toMatchObject({ contaId: "conta", movimentoId: "movimento" });
    expect(projetarLancamentos({ ...transacao, movimentos: [] })).toEqual([]);
  });

  it("identifica um pagamento bancário antigo apenas pela transação na resposta pública de Gastos", async () => {
    const movimento = { id: "movimento-privado", seq: 712, contaId: "conta-privada", direcao: "SAIDA", valor };
    const data = new Date("2026-12-01");
    const registro = {
      ...pagamento, data, status: "CONFIRMADA" as const, semMovimentoConta: false,
      propriedadeId: 1, criadoPorId: null, formaPagamento: null, bancoReferencia: null, descricao: null,
      operacaoId: null, parceiroId: null, reversaoDeId: null, createdAt: data, updatedAt: data,
      movimentos: [movimento], operacao: null, parceiro: null,
    };
    vi.spyOn(prisma.transacaoFinanceira, "findMany").mockResolvedValueOnce([registro]);
    const resposta = await listarRealizadosDoPeriodo(1, data, data);
    expect(resposta).toMatchObject([{ id: pagamento.id, seq: pagamento.seq, contaId: null, movimentoId: null }]);
    expect(JSON.stringify(resposta)).not.toMatch(/movimento-privado|conta-privada|712/);
  });

  it("registra recebimento sem banco e não atribui despesa às duas pontas de transferência histórica", () => {
    const [receita] = projetarLancamentos({ ...pagamento, tipo: "RECEBIMENTO" });
    expect(movimentoRealizado(receita)).toEqual({ campo: "entradas", valor });
    const comum = { seq: 1, valor, contaId: "conta" };
    const pontas = projetarLancamentos({ ...pagamento, tipo: "TRANSFERENCIA", semMovimentoConta: false, movimentos: [
      { ...comum, id: "origem", direcao: "SAIDA" }, { ...comum, id: "destino", direcao: "ENTRADA" },
    ] });
    expect(pontas.map(ponta => ponta.id)).toEqual(["origem", "destino"]);
    expect(pontas.map(movimentoRealizado)).toEqual([null, null]);
  });
});

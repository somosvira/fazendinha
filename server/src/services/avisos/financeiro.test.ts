import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { avisoParcela, avisosFinanceiro } from "./financeiro.js";

const fontes = vi.hoisted(() => ({ parcelas: vi.fn(), pendencias: vi.fn(), configs: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: { compromissoFinanceiro: { findMany: fontes.parcelas },
  configuracaoRecorrenciaFolha: { findMany: fontes.configs }, $queryRaw: fontes.pendencias } }));
const ctx = { hoje: "2026-12-24", ate: "2027-01-23", agora: new Date(), propriedadeId: 1, verValores: true, verSalarios: true };
const parcela: Parameters<typeof avisoParcela>[0] = {
  id: "a", seq: 8, numeroParcela: 1, totalParcelas: 2, status: "PARCIAL", dataVencimento: new Date("2026-09-19"),
  parceiro: { nome: "Fornecedor" }, valorOriginal: new Prisma.Decimal(1000),
  operacao: { numero: 10, propriedadeId: 1, tipo: "COMPRA_ESTOQUE", descricao: "Compra", folhaSalarial: null },
  folhaAgrupada: null, itensFolha: [],
  liquidacoes: [{ valor: new Prisma.Decimal(200), revogadoEm: null, transacao: { status: "CONFIRMADA" } }],
};
const folha = { ...parcela, itensFolha: [{ folha: { competencia: new Date("2026-09-01") } }] };
describe("Pagamentos em aberto", () => {
  it("conta baixas válidas, reabre após estorno e retira saldo já coberto", () => {
    const aviso = (p: typeof parcela) => avisoParcela(p, ctx, new Map());
    expect(aviso(parcela)?.resumo).toContain("800,00");
    expect(aviso({ ...parcela, liquidacoes: [{ ...parcela.liquidacoes[0], revogadoEm: new Date() }] })?.resumo).toContain("1.000,00");
    expect(aviso({ ...parcela, valorOriginal: new Prisma.Decimal(200) })).toBeNull();
    expect(aviso({ ...parcela, status: "CANCELADO" })).toBeNull();
    expect(aviso({ ...parcela, status: "LIQUIDADO" })).toBeNull();
  });
  it("respeita zero e o padrão de cinco dias por sítio, inclusive em parcela vinculada", () => {
    expect(avisoParcela(folha, ctx, new Map([[1,0]]))).toMatchObject({ subeixo: "Folha salarial", antecedencia: 0 });
    expect(avisoParcela(folha, ctx, new Map([[2,10]]))?.antecedencia).toBe(5);
    expect(avisoParcela(parcela, ctx, new Map([[1,0]]))?.antecedencia).toBe(7);
    expect(avisoParcela(folha, { ...ctx, verSalarios: false }, new Map())).toBeNull();
  });
  it("filtra o sítio e não consulta pendências nem recorrência sem verSalarios", async () => {
    fontes.parcelas.mockResolvedValue([parcela, folha]);
    expect(await avisosFinanceiro({ ...ctx, verSalarios: false })).toHaveLength(1);
    expect(fontes.parcelas).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      tipo: "PAGAR", folhaAgrupadaId: null, operacao: expect.objectContaining({ propriedadeId: 1, status: "CONFIRMADA" }),
    }) }));
    expect(fontes.pendencias).not.toHaveBeenCalled();
    expect(fontes.configs).not.toHaveBeenCalled();
  });
  it("mostra as pendências da competência separadas da parcela a pagar", async () => {
    fontes.parcelas.mockResolvedValue([folha]);
    fontes.configs.mockResolvedValue([{ propriedadeId: 1, antecedenciaDias: 30 }]);
    fontes.pendencias.mockResolvedValue([{ competencia: new Date("2026-10-01"), propriedadeId: 1, quantidade: 2 }]);
    const avisos = await avisosFinanceiro(ctx);
    expect(avisos).toHaveLength(2);
    expect(avisos[0].antecedencia).toBe(30);
    expect(avisos[1]).toMatchObject({ data: null, titulo: "Folha salarial · 10/2026" });
  });
});

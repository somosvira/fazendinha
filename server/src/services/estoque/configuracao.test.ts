import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    configuracaoEstoque: { update: vi.fn() },
    propriedade: { findMany: vi.fn(), updateMany: vi.fn() },
    auditoriaFinanceira: { create: vi.fn() },
  };
  return { tx, $transaction: vi.fn((executar: (entrada: typeof tx) => unknown) => executar(tx)) };
});
vi.mock("../../db.js", () => ({ prisma: { $transaction: banco.$transaction } }));

import { alterarConfiguracaoEstoque, configuracaoEstoqueSchema } from "./configuracao.js";

const entrada = { modo: "UNICO" as const, versaoEsperada: "1" };

beforeEach(() => {
  vi.clearAllMocks();
  banco.tx.$queryRaw.mockResolvedValue([{ modo: "POR_SITIO", versao: "1", impedimentos: [] }]);
  banco.tx.configuracaoEstoque.update.mockResolvedValue({ modo: "UNICO", versao: 2 });
  banco.tx.propriedade.findMany.mockResolvedValue([]);
});

describe("configuração de estoque da fazenda", () => {
  it("valida modo e versão sem aceitar sítio ou campos extras", () => {
    expect(configuracaoEstoqueSchema.safeParse(entrada).success).toBe(true);
    expect(configuracaoEstoqueSchema.safeParse({ modo: "UNICO" }).success).toBe(false);
    expect(configuracaoEstoqueSchema.safeParse({ ...entrada, propriedadeId: 7 }).success).toBe(false);
  });

  it("trava a configuração antes de consultar impedimentos, grava versão e audita a troca", async () => {
    await expect(alterarConfiguracaoEstoque(entrada, 42)).resolves.toEqual({ modo: "UNICO", versao: "2", impedimentos: [] });
    expect(banco.tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(banco.tx.$queryRaw.mock.invocationCallOrder[0]);
    expect(banco.tx.configuracaoEstoque.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { modo: "UNICO", versao: { increment: 1 } } });
    expect(banco.tx.auditoriaFinanceira.create).toHaveBeenCalledWith({ data: expect.objectContaining({ acao: "MODO_ESTOQUE_ATUALIZADO", usuarioId: 42 }) });
  });

  it("ao ativar o estoque único passa os sítios em Contas para o modo Gastos e audita cada um", async () => {
    banco.tx.propriedade.findMany.mockResolvedValue([{ id: 2, bancosReferencia: [] }, { id: 3, bancosReferencia: ["Sicredi"] }]);
    await alterarConfiguracaoEstoque(entrada, 42);
    expect(banco.tx.propriedade.updateMany).toHaveBeenCalledWith({ where: { id: { in: [2, 3] } }, data: { modoFinanceiro: "GASTOS" } });
    expect(banco.tx.auditoriaFinanceira.create).toHaveBeenCalledWith({ data: expect.objectContaining({ entidade: "Propriedade", entidadeId: "3", acao: "CONFIGURACAO_FINANCEIRA_ATUALIZADA" }) });
  });

  it("voltar ao estoque por sítio não mexe no modo financeiro", async () => {
    banco.tx.$queryRaw.mockResolvedValue([{ modo: "UNICO", versao: "1", impedimentos: [] }]);
    banco.tx.configuracaoEstoque.update.mockResolvedValue({ modo: "POR_SITIO", versao: 2 });
    await alterarConfiguracaoEstoque({ modo: "POR_SITIO", versaoEsperada: "1" }, 42);
    expect(banco.tx.propriedade.findMany).not.toHaveBeenCalled();
    expect(banco.tx.propriedade.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    { modo: "POR_SITIO", versao: "1", impedimentos: ["MOVIMENTOS"] },
    { modo: "POR_SITIO", versao: "3", impedimentos: [] },
  ])("rejeita uma troca bloqueada ou desatualizada (%j)", async atual => {
    banco.tx.$queryRaw.mockResolvedValue([atual]);
    await expect(alterarConfiguracaoEstoque(entrada, 42)).rejects.toMatchObject({ impedimentos: atual.impedimentos });
    expect(banco.tx.configuracaoEstoque.update).not.toHaveBeenCalled();
    expect(banco.tx.auditoriaFinanceira.create).not.toHaveBeenCalled();
  });

  it("o reenvio do modo vigente conserva a versão mesmo após o primeiro movimento", async () => {
    const atual = { modo: "UNICO", versao: "2", impedimentos: ["MOVIMENTOS"] };
    banco.tx.$queryRaw.mockResolvedValue([atual]);
    await expect(alterarConfiguracaoEstoque(entrada, 42)).resolves.toEqual(atual);
    expect(banco.tx.configuracaoEstoque.update).not.toHaveBeenCalled();
  });
});

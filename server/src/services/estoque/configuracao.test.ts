import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    configuracaoEstoque: { update: vi.fn() },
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

import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";
import { perdaEstoqueSchema, transferenciaEstoqueSchema } from "./transferencias.schemas.js";

const mocks = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: { $transaction: mocks.transaction } }));
import { transferirEstoque } from "./transferencias.js";
vi.mock("./valorizacao.js", async original => ({
  ...await original<typeof import("./valorizacao.js")>(),
  planejarSaidaTx: vi.fn().mockResolvedValue({ custoUnitario: new Prisma.Decimal(1), valorTotal: new Prisma.Decimal(20) }),
  registrarSaidaValorizadaTx: vi.fn(),
  registrarEntradaValorizadaTx: vi.fn(),
}));

const entrada = { chave: uid(1), produtoId: uid(2), origemId: 1, destinoId: 1, modo: "PERDA" as const, quantidade: "2", data: "2026-10-04", motivo: "Embalagem danificada" };
const { modo, destinoId, ...payload } = entrada;
beforeEach(() => { vi.clearAllMocks(); });
describe("motivo da perda", () => {
  it.each([undefined, null, "", "    ", " abcd ", "x".repeat(201)])("recusa %s antes de entrar na transação", async (motivo) => {
    expect(perdaEstoqueSchema.safeParse({ ...payload, motivo }).success).toBe(false);
    await expect(transferirEstoque({ ...entrada, motivo: motivo as string }, null)).rejects.toMatchObject({ code: "VALIDACAO", campo: "motivo" });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it.each([" abcde ", ` ${"x".repeat(200)} `])("valida os limites depois de retirar espaços", (motivo) => {
    expect(perdaEstoqueSchema.parse({ ...payload, motivo }).motivo).toBe(motivo.trim());
  });
});

it("recusa transferência no estoque único antes de ler saldo ou criar operação", async () => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn().mockResolvedValue([{ modo: "UNICO" }]),
    auditoriaFinanceira: { findFirst: vi.fn().mockResolvedValue(null) },
    movimentoEstoque: { findMany: vi.fn() },
    operacao: { create: vi.fn() },
  };
  mocks.transaction.mockImplementation(async executar => executar(tx));
  await expect(transferirEstoque({ ...payload, destinoId: 2 }, 42)).rejects.toMatchObject({ code: "CONFLITO" });
  expect(tx.movimentoEstoque.findMany).not.toHaveBeenCalled();
  expect(tx.operacao.create).not.toHaveBeenCalled();
});

describe("validade na transferência e no descarte", () => {
  const quantidade = (n: number) => new Prisma.Decimal(n);
  const loteId = uid(9);
  const lote = (validade: Date | null) => ({ id: loteId, validade, codigo: "L001", nome: "Frasco" });
  const transacao = (validade: Date | null) => {
    const tx = {
      $executeRaw: vi.fn(),
      $queryRaw: vi.fn().mockResolvedValue([{ modo: "POR_SITIO" }]),
      auditoriaFinanceira: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
      propriedade: { count: vi.fn(async ({ where }) => where.id.in.length), findFirst: vi.fn().mockResolvedValue({ id: 1 }) },
      produto: { findFirst: vi.fn().mockResolvedValue({ id: entrada.produtoId, unidade: "ML", apresentacao: "Frasco 100 mL", rastrearPartidas: true }) },
      periodoFinanceiro: { findUnique: vi.fn().mockResolvedValue(null) },
      partidaProduto: { findFirst: vi.fn().mockResolvedValue(lote(validade)), findMany: vi.fn().mockResolvedValue([]) },
      alocacaoPartidaEstoque: { findMany: vi.fn().mockResolvedValue([{ movimentoEstoque: { tipo: "ENTRADA" }, quantidade: quantidade(500) }]) },
      movimentoEstoque: {
        findMany: vi.fn().mockResolvedValue([{ tipo: "ENTRADA", quantidade: quantidade(500) }]),
        create: vi.fn().mockResolvedValue({ id: uid(10) }),
      },
      operacao: { create: vi.fn().mockResolvedValue({ id: uid(11) }) },
    };
    mocks.transaction.mockImplementation(async executar => executar(tx));
    return tx;
  };
  const pedido = { ...payload, destinoId: 2, quantidade: "20", partidas: [{ partidaId: loteId, quantidade: 20 }] };

  it("recusa lote vencido na transferência e admite perda avulsa no sítio de origem", async () => {
    const tx = transacao(new Date("2026-10-03"));
    await expect(transferirEstoque(pedido, 42)).rejects.toThrow(/vencido/);
    expect(tx.movimentoEstoque.create).not.toHaveBeenCalled();
    await expect(transferirEstoque({ ...pedido, destinoId: pedido.origemId, modo: "PERDA" }, 42)).resolves.toEqual({ operacaoId: uid(11) });
    expect(tx.movimentoEstoque.create).toHaveBeenCalledTimes(1);
    expect(tx.movimentoEstoque.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ tipo: "SAIDA", origem: "PERDA", propriedadeId: pedido.origemId, quantidade: quantidade(20) }),
    }));
  });

  it("exige ciência para validade desconhecida e audita a confirmação", async () => {
    const tx = transacao(null);
    await expect(transferirEstoque(pedido, 42)).rejects.toThrow(/ciência/);
    expect(tx.movimentoEstoque.create).not.toHaveBeenCalled();
    await transferirEstoque({ ...pedido, partidas: [{ ...pedido.partidas[0], cienciaValidadeDesconhecida: true }] }, 42);
    expect(tx.movimentoEstoque.create).toHaveBeenCalledTimes(2);
    expect(tx.auditoriaFinanceira.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ acao: "CIENCIA_VALIDADE_DESCONHECIDA", usuarioId: 42 }),
    }));
  });

  it("permite transferir no próprio dia de validade", async () => {
    const tx = transacao(new Date(entrada.data));
    await transferirEstoque(pedido, 42);
    expect(tx.movimentoEstoque.create).toHaveBeenCalledTimes(2);
  });

  it("recusa dia inexistente e quantidade fora dos limites no schema de transferência", () => {
    expect(transferenciaEstoqueSchema.safeParse({ ...pedido, data: "2026-02-31" }).success).toBe(false);
    expect(transferenciaEstoqueSchema.safeParse({ ...pedido, quantidade: "1000000000" }).success).toBe(false);
    expect(transferenciaEstoqueSchema.safeParse({ ...pedido, partidas: [{ partidaId: loteId, quantidade: 20.0001 }] }).success).toBe(false);
  });
});

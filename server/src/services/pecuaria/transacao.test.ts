import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const { transacao } = vi.hoisted(() => ({ transacao: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: { $transaction: transacao } }));
import { timeoutTransacaoAnimais, transacaoPecuaria } from "./transacao.js";

const conflito = () => new Prisma.PrismaClientKnownRequestError("serialização", { code: "P2034", clientVersion: "6" });
const conflitoAdapter = () => Object.assign(new Error("TransactionWriteConflict"), { name: "DriverAdapterError", cause: { kind: "TransactionWriteConflict" } });
beforeEach(() => { transacao.mockReset(); });

describe("confirmação pecuária serializável", () => {
  it("repete a transação inteira até a terceira tentativa", async () => {
    const confirmar = vi.fn();
    transacao.mockRejectedValueOnce(conflito()).mockRejectedValueOnce(conflito()).mockResolvedValueOnce({ id: "mesmo-fato" });
    await expect(transacaoPecuaria(confirmar)).resolves.toEqual({ id: "mesmo-fato" });
    expect(transacao).toHaveBeenCalledTimes(3);
    expect(transacao).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "Serializable", timeout: 30000 });
  });
  it("encerra após três conflitos e não repete erro de validação", async () => {
    transacao.mockRejectedValue(conflito());
    await expect(transacaoPecuaria(vi.fn())).rejects.toMatchObject({ code: "P2034" });
    expect(transacao).toHaveBeenCalledTimes(3);
    transacao.mockReset().mockRejectedValue(new Error("dose inválida"));
    await expect(transacaoPecuaria(vi.fn())).rejects.toThrow("dose inválida");
    expect(transacao).toHaveBeenCalledTimes(1);
  });
  it("repete conflito do adapter no commit sem ultrapassar três tentativas", async () => {
    transacao.mockRejectedValueOnce(conflitoAdapter()).mockResolvedValueOnce({ id: "fato-confirmado" });
    await expect(transacaoPecuaria(vi.fn())).resolves.toEqual({ id: "fato-confirmado" });
    expect(transacao).toHaveBeenCalledTimes(2);
    transacao.mockReset().mockRejectedValue(conflitoAdapter());
    await expect(transacaoPecuaria(vi.fn())).rejects.toMatchObject({ name: "DriverAdapterError", cause: { kind: "TransactionWriteConflict" } });
    expect(transacao).toHaveBeenCalledTimes(3);
  });
  it("não repete erro de adapter que não seja conflito transacional", async () => {
    transacao.mockRejectedValue(Object.assign(new Error("ConnectionClosed"), { name: "DriverAdapterError", cause: { kind: "ConnectionClosed" } }));
    await expect(transacaoPecuaria(vi.fn())).rejects.toThrow("ConnectionClosed");
    expect(transacao).toHaveBeenCalledTimes(1);
  });
  const originalMessage = "localização altera animal-dias do fechamento id-interno; estorne-o antes";
  const driverAdapterError = Object.assign(new Error(originalMessage), {
    name: "DriverAdapterError", cause: { kind: "postgres", originalCode: "23514", originalMessage },
  });
  it.each([
    driverAdapterError,
    new Prisma.PrismaClientKnownRequestError("erro", { code: "P2004", clientVersion: "6", meta: { driverAdapterError } }),
    new Prisma.PrismaClientKnownRequestError("erro", { code: "P2004", clientVersion: "6", meta: { database_error: originalMessage } }),
  ])("orienta sobre o fechamento confirmado sem repetir a gravação ou revelar o ID", async erro => {
    transacao.mockRejectedValue(erro);
    const falha = transacaoPecuaria(vi.fn());
    await expect(falha).rejects.toMatchObject({ code: "CONFLITO", message: expect.stringContaining("fechamento de consumo confirmado") });
    await expect(falha).rejects.not.toThrow("id-interno");
    expect(transacao).toHaveBeenCalledTimes(1);
  });
  it("não mascara outra restrição do banco", async () => {
    const outro = new Prisma.PrismaClientKnownRequestError("restrição", {
      code: "P2004", clientVersion: "6", meta: { driverAdapterError: { cause: { originalCode: "23514", originalMessage: "outro fato" } } },
    });
    transacao.mockRejectedValue(outro);
    await expect(transacaoPecuaria(vi.fn())).rejects.toBe(outro);
    expect(transacao).toHaveBeenCalledTimes(1);
  });
  it("aceita limite de tempo próprio e mantém o padrão de 30 s sem ele", async () => {
    transacao.mockResolvedValue("ok");
    await transacaoPecuaria(vi.fn(), { timeout: 110_000 });
    expect(transacao).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "Serializable", timeout: 110000 });
    await transacaoPecuaria(vi.fn());
    expect(transacao).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "Serializable", timeout: 30000 });
  });
  it("limite proporcional ao número de animais: 30 s + 600 ms por animal, até 120 s", () => {
    expect(timeoutTransacaoAnimais(0)).toBe(30_000);
    expect(timeoutTransacaoAnimais(1)).toBe(30_600);
    expect(timeoutTransacaoAnimais(100)).toBe(90_000);
    expect(timeoutTransacaoAnimais(200)).toBe(120_000);
    expect(timeoutTransacaoAnimais(1000)).toBe(120_000);
  });
});

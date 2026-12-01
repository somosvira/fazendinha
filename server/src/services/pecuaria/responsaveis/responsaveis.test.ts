import { describe, expect, it, vi } from "vitest";
import { resolverResponsavelExigidoTx, resolverResponsavelTx } from "./responsaveis.js";
import { RebanhoError } from "../rebanho/regras.js";

const txCom = (pessoa: { id: number; nome: string } | null) => {
  const findFirst = vi.fn().mockResolvedValue(pessoa);
  return { tx: { usuario: { findFirst } } as never, findFirst };
};

describe("resolverResponsavelTx (#404)", () => {
  it("pessoa da fazenda: confere elegibilidade e grava o nome do momento", async () => {
    const { tx, findFirst } = txCom({ id: 7, nome: "Fellipe Martins" });
    await expect(resolverResponsavelTx(tx, { responsavelUsuarioId: 7, responsavel: "qualquer" })).resolves.toEqual({ responsavel: "Fellipe Martins", responsavelUsuarioId: 7 });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 7, status: "ATIVO", areas: { has: "pecuaria" } } }));
  });

  it("pessoa inativa ou sem Pecuária é recusada", async () => {
    const { tx } = txCom(null);
    await expect(resolverResponsavelTx(tx, { responsavelUsuarioId: 9 })).rejects.toBeInstanceOf(RebanhoError);
  });

  it("pessoa de fora: guarda só o nome digitado; vazio vira nulo", async () => {
    const { tx, findFirst } = txCom(null);
    await expect(resolverResponsavelTx(tx, { responsavel: "  Dr. Paulo  " })).resolves.toEqual({ responsavel: "Dr. Paulo", responsavelUsuarioId: null });
    await expect(resolverResponsavelTx(tx, { responsavel: "  " })).resolves.toEqual({ responsavel: null, responsavelUsuarioId: null });
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe("resolverResponsavelExigidoTx (#404)", () => {
  it("registros que exigem responsável recusam vazio e aceitam pessoa da fazenda ou de fora", async () => {
    const { tx } = txCom({ id: 7, nome: "Fellipe Martins" });
    await expect(resolverResponsavelExigidoTx(tx, {})).rejects.toThrow(/Informe o responsável/);
    await expect(resolverResponsavelExigidoTx(tx, { responsavel: " " })).rejects.toThrow(/Informe o responsável/);
    await expect(resolverResponsavelExigidoTx(tx, { responsavel: "Dr. Paulo" })).resolves.toEqual({ responsavel: "Dr. Paulo", responsavelUsuarioId: null });
    await expect(resolverResponsavelExigidoTx(tx, { responsavelUsuarioId: 7 })).resolves.toEqual({ responsavel: "Fellipe Martins", responsavelUsuarioId: 7 });
  });
});

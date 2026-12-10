import { describe, expect, it, vi } from "vitest";
import { fixarResponsavelDoAutor, podeEscolherResponsavel, resolverResponsavelCorrecaoTx, resolverResponsavelExigidoTx, resolverResponsavelTx } from "./responsaveis.js";
import { comUsuario } from "../../auth/contexto-usuario.js";
import type { UsuarioContexto } from "../../auth/sessao.js";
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

describe("quem pode escolher o responsável (#404)", () => {
  const usuario = (extra: Partial<UsuarioContexto>): UsuarioContexto => ({ id: 5, nome: "Operador Silva", email: "", papel: "personalizado", abas: [], areas: ["pecuaria"], flags: ["lancar"], status: "ATIVO", dono: false, ...extra });

  it("admin é o dono ou quem gerencia acessos; fora de requisição vale o informado", () => {
    expect(podeEscolherResponsavel(usuario({ dono: true }))).toBe(true);
    expect(podeEscolherResponsavel(usuario({ flags: ["lancar", "gerenciarAcessos"] }))).toBe(true);
    expect(podeEscolherResponsavel(usuario({}))).toBe(false);
    expect(podeEscolherResponsavel(null)).toBe(true);
  });

  it("quem não é admin registra em nome próprio, mesmo enviando outra pessoa ou alguém de fora", async () => {
    const { tx, findFirst } = txCom({ id: 7, nome: "Fellipe Martins" });
    await comUsuario(usuario({}), async () => {
      await expect(resolverResponsavelTx(tx, { responsavelUsuarioId: 7 })).resolves.toEqual({ responsavel: "Operador Silva", responsavelUsuarioId: 5 });
      await expect(resolverResponsavelExigidoTx(tx, { responsavel: "Dr. Paulo" })).resolves.toEqual({ responsavel: "Operador Silva", responsavelUsuarioId: 5 });
    });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("na correção, só o admin altera o responsável gravado", async () => {
    const { tx } = txCom({ id: 7, nome: "Fellipe Martins" });
    await comUsuario(usuario({}), async () => {
      await expect(resolverResponsavelCorrecaoTx(tx, { responsavelUsuarioId: 7 })).resolves.toEqual({});
    });
    await comUsuario(usuario({ dono: true }), async () => {
      await expect(resolverResponsavelCorrecaoTx(tx, { responsavelUsuarioId: 7 })).resolves.toEqual({ responsavel: "Fellipe Martins", responsavelUsuarioId: 7 });
    });
  });

  it("automação preparada por quem não é admin guarda o próprio autor como responsável", () => {
    const item = { tipo: "RETIRADA", responsavel: "Dr. Paulo", responsavelUsuarioId: 7 };
    expect(comUsuario(usuario({}), () => fixarResponsavelDoAutor(item))).toEqual({ tipo: "RETIRADA", responsavel: "Operador Silva" });
    expect(comUsuario(usuario({ dono: true }), () => fixarResponsavelDoAutor(item))).toEqual(item);
  });
});

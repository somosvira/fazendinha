// Responsável por um procedimento da Pecuária (#404): uma pessoa da fazenda (usuário ativo com acesso
// à Pecuária) ou alguém de fora, pelo nome. Quem lança o registro continua gravado à parte (criadoPorId).
import type { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { RebanhoError } from "../rebanho/regras.js";

export type PessoaResponsavel = { id: number; nome: string };

const ELEGIVEL = { status: "ATIVO", areas: { has: "pecuaria" } } as const satisfies Prisma.UsuarioWhereInput;

/** Pessoas que podem ser escolhidas como responsável: só id e nome, sem dados de acesso. */
export async function listarResponsaveis(): Promise<PessoaResponsavel[]> {
  return prisma.usuario.findMany({ where: ELEGIVEL, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
}

/**
 * Normaliza o responsável informado. Com `responsavelUsuarioId`, confere que a pessoa é elegível e grava
 * o nome dela no momento do registro (o texto continua legível mesmo se o usuário mudar de nome ou sair).
 * Sem ele, o texto informado é de alguém de fora da fazenda (ou de um registro antigo).
 */
export async function resolverResponsavelTx(
  tx: Prisma.TransactionClient,
  input: { responsavel?: string | null; responsavelUsuarioId?: number | null },
): Promise<{ responsavel: string | null; responsavelUsuarioId: number | null }> {
  if (input.responsavelUsuarioId == null) return { responsavel: input.responsavel?.trim() || null, responsavelUsuarioId: null };
  const pessoa = await tx.usuario.findFirst({ where: { id: input.responsavelUsuarioId, ...ELEGIVEL }, select: { id: true, nome: true } });
  if (!pessoa) throw new RebanhoError("VALIDACAO", "Escolha uma pessoa ativa da fazenda ou informe alguém de fora.", "responsavelUsuarioId");
  return { responsavel: pessoa.nome, responsavelUsuarioId: pessoa.id };
}

/** Igual a `resolverResponsavelTx`, mas o registro exige alguém: pessoa da fazenda ou nome de quem é de fora. */
export async function resolverResponsavelExigidoTx(
  tx: Prisma.TransactionClient,
  input: { responsavel?: string | null; responsavelUsuarioId?: number | null },
): Promise<{ responsavel: string; responsavelUsuarioId: number | null }> {
  const resolvido = await resolverResponsavelTx(tx, input);
  if (!resolvido.responsavel) throw new RebanhoError("VALIDACAO", "Informe o responsável: uma pessoa da fazenda ou o nome de quem é de fora.", "responsavel");
  return { responsavel: resolvido.responsavel, responsavelUsuarioId: resolvido.responsavelUsuarioId };
}

import type { ModoEstoque, Prisma } from "@prisma/client";
import { propriedadePrincipalId } from "../propriedade.js";
import { modoEstoque } from "./configuracao.js";

type DbEscopo = Pick<Prisma.TransactionClient, "propriedade" | "$queryRaw">;

/** Fatos mantêm o sítio de origem, inclusive quando o estoque é compartilhado. */
export async function filtroMovimentoPorSitioFato(db: Pick<DbEscopo, "propriedade">, propriedadeId: number | null): Promise<Prisma.MovimentoEstoqueWhereInput> {
  if (propriedadeId == null) return {};
  return propriedadeId === await propriedadePrincipalId(db) ? { OR: [{ propriedadeId }, { propriedadeId: null }] } : { propriedadeId };
}

/** Saldo, lastro e lotes usam o mesmo estoque físico. */
export async function filtroMovimentoEstoque(db: DbEscopo, propriedadeId: number | null, modo?: ModoEstoque): Promise<Prisma.MovimentoEstoqueWhereInput> {
  if (propriedadeId == null) return {};
  if ((modo ?? await modoEstoque(db)) === "UNICO") return { estoqueUnico: true };
  return filtroMovimentoPorSitioFato(db, propriedadeId);
}

export async function filtroBaseEstoque(db: Pick<DbEscopo, "$queryRaw">, propriedadeId: number | null): Promise<Prisma.BaseValorizacaoEstoqueWhereInput> {
  if (propriedadeId == null) return {};
  return await modoEstoque(db) === "UNICO" ? { estoqueUnico: true } : { propriedadeId };
}

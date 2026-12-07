/* Caixa de notificações do app (o sininho do topo): os avisos que o vigia
 * montou para a pessoa nos últimos dias e quantos ela ainda não viu. */

import { prisma } from "../../db.js";

export const LIMITE_CAIXA = 50;

export type ItemCaixa = { id: string; titulo: string; corpo: string; url: string; createdAt: Date; lida: boolean };

export async function caixa(usuarioId: number): Promise<{ novas: number; itens: ItemCaixa[] }> {
  const [linhas, novas] = await Promise.all([
    prisma.notificacaoUsuario.findMany({
      where: { usuarioId },
      orderBy: { createdAt: "desc" },
      take: LIMITE_CAIXA,
      select: { id: true, titulo: true, corpo: true, url: true, createdAt: true, lidaEm: true },
    }),
    prisma.notificacaoUsuario.count({ where: { usuarioId, lidaEm: null } }),
  ]);
  return { novas, itens: linhas.map(({ lidaEm, ...item }) => ({ ...item, lida: lidaEm != null })) };
}

/** Abrir a caixa marca tudo como visto: o número do sininho volta a zero. */
export async function marcarLidas(usuarioId: number, agora = new Date()): Promise<{ marcadas: number }> {
  const r = await prisma.notificacaoUsuario.updateMany({ where: { usuarioId, lidaEm: null }, data: { lidaEm: agora } });
  return { marcadas: r.count };
}

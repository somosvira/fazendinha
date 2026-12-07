/* Caixa de notificações do app (o sininho do topo): os avisos que o vigia
 * montou para a pessoa nos últimos dias e quantos ela ainda não viu. */

import { prisma } from "../../db.js";
import { podeVerTipo, TIPOS_NOTIFICACAO } from "./mensagens.js";

export const LIMITE_CAIXA = 50;

export type ItemCaixa = { id: string; titulo: string; corpo: string; url: string; createdAt: Date; lida: boolean };

type Leitor = { id: number; dono: boolean; areas: string[]; flags: string[] };

/** Os tipos que a pessoa pode ver agora: quem perdeu "ver valores" deixa de ver
 * os avisos do financeiro já guardados, que trazem valores no texto. */
function filtro(u: Leitor) {
  return { usuarioId: u.id, tipo: { in: TIPOS_NOTIFICACAO.filter((t) => podeVerTipo(u, t)) } };
}

export async function caixa(u: Leitor): Promise<{ novas: number; itens: ItemCaixa[] }> {
  const [linhas, novas] = await Promise.all([
    prisma.notificacaoUsuario.findMany({
      where: filtro(u),
      orderBy: { createdAt: "desc" },
      take: LIMITE_CAIXA,
      select: { id: true, titulo: true, corpo: true, url: true, createdAt: true, lidaEm: true },
    }),
    prisma.notificacaoUsuario.count({ where: { ...filtro(u), lidaEm: null } }),
  ]);
  return { novas, itens: linhas.map(({ lidaEm, ...item }) => ({ ...item, lida: lidaEm != null })) };
}

/** Abrir a caixa marca tudo como visto: o número do sininho volta a zero. */
export async function marcarLidas(usuarioId: number, agora = new Date()): Promise<{ marcadas: number }> {
  const r = await prisma.notificacaoUsuario.updateMany({ where: { usuarioId, lidaEm: null }, data: { lidaEm: agora } });
  return { marcadas: r.count };
}

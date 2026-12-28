/* A caixa respeita as permissões atuais e o prazo informado no app mesmo se
 * a limpeza do vigia ainda não tiver rodado. */
import { prisma } from "../../db.js";
import { destinoAcessivel, DIAS_CAIXA, podeVerTipo, TIPOS_NOTIFICACAO } from "./mensagens.js";

export const LIMITE_CAIXA = 50;
export type ItemCaixa = { id: string; titulo: string; corpo: string; url: string | null; createdAt: Date; lida: boolean };
type Leitor = { id: number; dono: boolean; areas: string[]; flags: string[] };

function filtro(u: Leitor, agora: Date) {
  return {
    usuarioId: u.id,
    tipo: { in: TIPOS_NOTIFICACAO.filter(t => podeVerTipo(u, t)) },
    createdAt: { gte: new Date(agora.getTime() - DIAS_CAIXA * 86_400_000), lte: agora },
  };
}

/** Na atualização periódica basta o contador, sem carregar os textos da caixa. */
export function contarNovas(u: Leitor, agora = new Date()) {
  return prisma.notificacaoUsuario.count({ where: { ...filtro(u, agora), lidaEm: null } });
}

export async function caixa(u: Leitor & { abas: string[] }, agora = new Date()): Promise<{ novas: number; itens: ItemCaixa[] }> {
  const [linhas, novas] = await Promise.all([
    prisma.notificacaoUsuario.findMany({
      where: filtro(u, agora),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: LIMITE_CAIXA,
      select: { id: true, tipo: true, titulo: true, corpo: true, url: true, createdAt: true, lidaEm: true },
    }),
    contarNovas(u, agora),
  ]);
  return { novas, itens: linhas.map(({ lidaEm, tipo, url, ...item }) => ({
    ...item, url: destinoAcessivel({ tipo, url }, u), lida: lidaEm != null,
  })) };
}

/** A abertura marca a caixa permitida até o aviso mais recente daquela leitura.
 * Não consome avisos que chegaram durante a resposta ou mudaram de permissão. */
export async function marcarLidas(u: Leitor, ate?: Date, agora = new Date()): Promise<{ marcadas: number }> {
  const where = filtro(u, agora);
  if (ate && ate < agora) where.createdAt.lte = ate;
  const r = await prisma.notificacaoUsuario.updateMany({ where: { ...where, lidaEm: null }, data: { lidaEm: agora } });
  return { marcadas: r.count };
}

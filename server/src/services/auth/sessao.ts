import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { gerarToken, hashToken, tokenExpirado } from "./token.js";
import { normalizarAreas } from "./papeis.js";

export type UsuarioContexto = {
  id: number;
  nome: string;
  email: string;
  papel: string;
  abas: string[];
  areas: string[];
  flags: string[];
  status: string;
  dono: boolean;
};

function expiraSessao(agora: Date = new Date()): Date {
  return new Date(agora.getTime() + env.AUTH_SESSAO_DIAS * 24 * 60 * 60 * 1000);
}

export async function criarSessao(usuarioId: number, userAgent?: string): Promise<string> {
  const { raw, hash } = gerarToken();
  await prisma.sessao.create({
    data: { usuarioId, tokenHash: hash, expiraEm: expiraSessao(), userAgent: userAgent ?? null },
  });
  return raw;
}

// A abertura dispara várias chamadas no mesmo segundo. Autorização e expiração
// são lidas a cada uma. Só o registro de atividade pode esperar até 30 segundos.
const INTERVALO_ATIVIDADE_MS = 30_000;

type SessaoAtual = UsuarioContexto & {
  sessaoId: string;
  expiraEm: Date;
  ultimoUso: Date;
  ultimoAcesso: Date | null;
};

async function lerSessao(hash: string): Promise<SessaoAtual | undefined> {
  // O include do Prisma fazia duas idas ao Neon e carregava inclusive senhaHash.
  const [sessao] = await prisma.$queryRaw<SessaoAtual[]>`
    SELECT s.id AS "sessaoId", s."expiraEm", s."ultimoUso",
           u.id, u.nome, u.email, u.papel, u.abas, u.areas, u.flags,
           u.status::text AS status, u.dono, u."ultimoAcesso"
    FROM public."Sessao" s JOIN public."Usuario" u ON u.id = s."usuarioId"
    WHERE s."tokenHash" = ${hash}`;
  return sessao;
}

export async function resolverSessao(rawToken: string): Promise<UsuarioContexto | null> {
  const hash = hashToken(rawToken);
  let s = await lerSessao(hash);
  if (!s) return null;
  const agora = new Date();
  if (tokenExpirado(s.expiraEm, agora)) {
    await prisma.sessao.deleteMany({ where: { id: s.sessaoId, expiraEm: { lte: agora } } }).catch(() => {});
    return null;
  }
  if (s.status !== "ATIVO") return null;
  const limite = agora.getTime() - INTERVALO_ATIVIDADE_MS;
  if (s.ultimoUso.getTime() <= limite
    || s.expiraEm.getTime() <= agora.getTime() + INTERVALO_ATIVIDADE_MS) {
    const renovacao = await prisma.sessao.updateMany({
      where: { id: s.sessaoId, ultimoUso: s.ultimoUso, expiraEm: { gt: agora }, usuario: { status: "ATIVO" } },
      data: { ultimoUso: agora, expiraEm: expiraSessao(agora) },
    });
    if (renovacao.count !== 1) {
      // Outra chamada renovou, ou a sessão foi revogada enquanto a requisição esperava.
      s = await lerSessao(hash);
      if (!s || s.status !== "ATIVO" || tokenExpirado(s.expiraEm)) return null;
    }
  }
  // O acesso é compartilhado por todas as sessões. A condição na própria
  // escrita impede que duas requisições atualizem o mesmo intervalo.
  if (!s.ultimoAcesso || s.ultimoAcesso.getTime() <= limite) {
    await prisma.usuario.updateMany({
      where: { id: s.id, status: "ATIVO", OR: [{ ultimoAcesso: null }, { ultimoAcesso: { lte: new Date(limite) } }] },
      data: { ultimoAcesso: agora },
    });
  }
  return { id: s.id, nome: s.nome, email: s.email, papel: s.papel, abas: s.abas, areas: normalizarAreas(s.areas), flags: s.flags, status: s.status, dono: s.dono };
}

export async function revogarSessao(rawToken: string): Promise<void> {
  await prisma.sessao.deleteMany({ where: { tokenHash: hashToken(rawToken) } });
}

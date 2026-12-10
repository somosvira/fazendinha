// Inscrições de aparelhos e preferências de aviso de cada usuário.
import { z } from "zod";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { ROTULOS_NOTIFICACAO, TIPOS_NOTIFICACAO, type TipoNotificacao } from "./mensagens.js";
import { chavesVapid, enviarParaAparelhos } from "./vigia.js";

// O servidor só faz POST para serviços de push conhecidos: o endpoint vem do
// navegador, mas não pode virar um caminho para chamar endereços internos.
const HOSTS_PUSH = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export const inscricaoSchema = z.object({
  endpoint: z.string().url().max(2048).refine((valor) => {
    const url = new URL(valor);
    return url.protocol === "https:" && HOSTS_PUSH.some((h) => h.test(url.hostname));
  }, "Serviço de notificação não reconhecido"),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/, "Chave do aparelho inválida"),
    auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}$/, "Chave do aparelho inválida"),
  }),
});

export const remocaoInscricaoSchema = z.object({ endpoint: z.string().url().max(2048) });
export const preferenciasSchema = z.object({ desligadas: z.array(z.enum(TIPOS_NOTIFICACAO)).max(TIPOS_NOTIFICACAO.length) });

export async function situacao(usuarioId: number) {
  const [preferencia, aparelhos] = await Promise.all([
    prisma.preferenciaNotificacao.findUnique({ where: { usuarioId } }),
    prisma.inscricaoPush.count({ where: { usuarioId } }),
  ]);
  const chaves = chavesVapid();
  const desligadas = preferencia?.desligadas ?? [];
  return {
    disponivel: env.NOTIFICACOES_PUSH_ENABLED && chaves != null,
    chavePublica: chaves?.publica ?? null,
    aparelhos,
    tipos: TIPOS_NOTIFICACAO.map((id) => ({ id, rotulo: ROTULOS_NOTIFICACAO[id], ligado: !desligadas.includes(id) })),
  };
}

export class InscricaoDeOutroAparelho extends Error {}

export async function inscrever(usuarioId: number, input: z.infer<typeof inscricaoSchema>, userAgent: string | undefined) {
  const dados = { usuarioId, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null, falhas: 0 };
  const existente = await prisma.inscricaoPush.findUnique({ where: { endpoint: input.endpoint } });
  if (!existente) {
    await prisma.inscricaoPush.upsert({ where: { endpoint: input.endpoint }, create: { endpoint: input.endpoint, ...dados }, update: {} });
  } else if (existente.usuarioId === usuarioId) {
    await prisma.inscricaoPush.update({ where: { id: existente.id }, data: dados });
  } else {
    // O mesmo aparelho pode trocar de conta (sair e entrar com outra pessoa). Só o
    // próprio aparelho tem as chaves da inscrição: sem elas, o endereço de outra
    // pessoa não muda de dono.
    if (existente.p256dh !== input.keys.p256dh || existente.auth !== input.keys.auth) throw new InscricaoDeOutroAparelho();
    await prisma.inscricaoPush.updateMany({ where: { id: existente.id, p256dh: input.keys.p256dh, auth: input.keys.auth }, data: dados });
  }
  return situacao(usuarioId);
}

export async function desinscrever(usuarioId: number, endpoint: string) {
  await prisma.inscricaoPush.deleteMany({ where: { usuarioId, endpoint } });
  return situacao(usuarioId);
}

export async function salvarPreferencias(usuarioId: number, desligadas: TipoNotificacao[]) {
  const unicas = [...new Set(desligadas)];
  await prisma.preferenciaNotificacao.upsert({ where: { usuarioId }, create: { usuarioId, desligadas: unicas }, update: { desligadas: unicas } });
  return situacao(usuarioId);
}

/** Aviso de teste para os aparelhos do próprio usuário. Devolve quantos receberam. */
export async function enviarTeste(usuarioId: number): Promise<number | null> {
  const chaves = chavesVapid();
  if (!env.NOTIFICACOES_PUSH_ENABLED || !chaves) return null;
  const inscricoes = await prisma.inscricaoPush.findMany({ where: { usuarioId }, select: { id: true, endpoint: true, p256dh: true, auth: true } });
  return enviarParaAparelhos(prisma, inscricoes, [{
    titulo: "Notificações ligadas",
    corpo: "Você vai receber aqui os lançamentos e o estoque do Terrano.",
    url: "/financeiro",
    tag: `teste:${usuarioId}`,
  }], chaves);
}

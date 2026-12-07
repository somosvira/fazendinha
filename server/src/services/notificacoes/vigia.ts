// Vigia das notificações: a cada minuto relê os últimos minutos do financeiro
// (auditoria) e do estoque (movimentos) e avisa no celular o que ainda não foi
// avisado. Não muda nenhuma gravação existente: só lê fatos já confirmados.
import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { listarSaldos } from "../estoque/estoque.js";
import { rotuloUnidade } from "../estoque/unidades.js";
import { propriedadePrincipalId } from "../propriedade.js";
import {
  destinoComFoco, destinoDoAviso, montarAvisos, moeda, podeReceber, quantidade,
  ROTULO_OPERACAO, ROTULO_ORIGEM_ESTOQUE, ROTULO_TRANSACAO,
  type Aviso, type Destinatario, type Fato,
} from "./mensagens.js";
import { enviarPush, type ChavesVapid } from "./webpush.js";

/** Janela relida a cada rodada: cobre transação demorada e rodada perdida do cron. */
export const JANELA_MINUTOS = 15;
/** A caixa do sininho guarda os avisos dos últimos dias. */
export const DIAS_CAIXA = 30;

type Db = Prisma.TransactionClient | typeof prisma;

export function chavesVapid(): ChavesVapid | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  const assunto = env.VAPID_SUBJECT || (env.APP_BASE_URL.startsWith("https://") ? env.APP_BASE_URL : "");
  return assunto ? { publica: env.VAPID_PUBLIC_KEY, privada: env.VAPID_PRIVATE_KEY, assunto } : null;
}

const ACOES_FINANCEIRO: Prisma.AuditoriaFinanceiraWhereInput[] = [
  { entidade: "Operacao", acao: { in: ["CONFIRMADA", "CANCELADA"] } },
  { entidade: "CompromissoFinanceiro", acao: "LIQUIDADO" },
  { entidade: "TransacaoFinanceira", acao: { in: ["CONFIRMADA", "TRANSFERENCIA_CONFIRMADA", "ESTORNADA"] } },
];

function primeiroNome(nome: string | null | undefined): string | null {
  return nome?.trim().split(/\s+/)[0] || null;
}

async function fatosFinanceiro(db: Db, desde: Date, jaAvisados: (chaves: string[]) => Promise<Set<string>>): Promise<Fato[]> {
  const registros = await db.auditoriaFinanceira.findMany({
    where: { createdAt: { gte: desde }, OR: ACOES_FINANCEIRO },
    orderBy: { createdAt: "asc" },
    select: { id: true, entidade: true, entidadeId: true, acao: true, estadoPosterior: true, usuario: { select: { id: true, nome: true } } },
  });
  const avisados = await jaAvisados(registros.map((r) => `auditoria:${r.id}`));
  const novos = registros.filter((r) => !avisados.has(`auditoria:${r.id}`));
  if (novos.length === 0) return [];

  const idsDe = (entidade: string) => novos.filter((r) => r.entidade === entidade).map((r) => r.entidadeId);
  const [operacoes, compromissos, transacoes] = await Promise.all([
    db.operacao.findMany({ where: { id: { in: idsDe("Operacao") } }, select: { id: true, numero: true, tipo: true, valorTotal: true, descricao: true, parceiro: { select: { nome: true } } } }),
    db.compromissoFinanceiro.findMany({ where: { id: { in: idsDe("CompromissoFinanceiro") } }, select: { id: true, tipo: true, numeroParcela: true, totalParcelas: true, operacao: { select: { id: true, numero: true, descricao: true, parceiro: { select: { nome: true } } } } } }),
    db.transacaoFinanceira.findMany({ where: { id: { in: idsDe("TransacaoFinanceira") } }, select: { id: true, tipo: true, valorTotal: true, descricao: true, operacaoId: true, semMovimentoConta: true, propriedadeId: true, propriedade: { select: { ativo: true, modoFinanceiro: true } }, parceiro: { select: { nome: true } } } }),
  ]);
  const op = new Map(operacoes.map((o) => [o.id, o]));
  const comp = new Map(compromissos.map((c) => [c.id, c]));
  const tr = new Map(transacoes.map((t) => [t.id, t]));

  const fatos: Fato[] = [];
  for (const r of novos) {
    const autor = primeiroNome(r.usuario?.nome);
    const base = { chave: `auditoria:${r.id}`, tipo: "financeiro" as const, autorId: r.usuario?.id ?? null, autorNome: autor };
    const quem = autor ?? "O sistema";
    if (r.entidade === "Operacao") {
      const o = op.get(r.entidadeId);
      if (!o) continue;
      const sobre = o.descricao || o.parceiro?.nome;
      const rotulo = ROTULO_OPERACAO[o.tipo] ?? "Operação";
      fatos.push(r.acao === "CANCELADA"
        ? { ...base, titulo: `${rotulo} cancelada · ${moeda(o.valorTotal)}`, corpo: `${quem} cancelou a operação #${o.numero}${sobre ? `: ${sobre}` : ""}`, url: destinoComFoco(`/financeiro/operacoes/${o.id}`, "operacao") }
        : { ...base, titulo: `${rotulo} · ${moeda(o.valorTotal)}`, corpo: `${quem} lançou a operação #${o.numero}${sobre ? `: ${sobre}` : ""}`, url: destinoComFoco(`/financeiro/operacoes/${o.id}`, "operacao") });
    } else if (r.entidade === "CompromissoFinanceiro") {
      const c = comp.get(r.entidadeId);
      if (!c) continue;
      const depois = (r.estadoPosterior ?? {}) as { valor?: string | number };
      const sobre = c.operacao.descricao || c.operacao.parceiro?.nome;
      const parcela = (c.totalParcelas ?? 1) > 1 ? ` (parcela ${c.numeroParcela}/${c.totalParcelas})` : "";
      fatos.push({
        ...base,
        titulo: `${c.tipo === "RECEBER" ? "Recebimento" : "Pagamento"}${depois.valor != null ? ` · ${moeda(depois.valor)}` : ""}`,
        corpo: `${quem} ${c.tipo === "RECEBER" ? "recebeu" : "pagou"} a operação #${c.operacao.numero}${parcela}${sobre ? `: ${sobre}` : ""}`,
        url: destinoComFoco(`/financeiro/operacoes/${c.operacao.id}`, `compromisso-${c.id}`),
      });
    } else {
      const t = tr.get(r.entidadeId);
      if (!t) continue;
      const sobre = t.descricao || t.parceiro?.nome;
      const rotulo = r.acao === "ESTORNADA" ? "Estorno" : r.acao === "TRANSFERENCIA_CONFIRMADA" ? "Transferência" : ROTULO_TRANSACAO[t.tipo] ?? "Lançamento";
      const verbo = r.acao === "ESTORNADA" ? "estornou" : "registrou";
      fatos.push({
        ...base,
        titulo: `${rotulo} · ${moeda(t.valorTotal)}`,
        corpo: `${quem} ${verbo} ${r.acao === "ESTORNADA" ? "um lançamento" : rotulo.toLowerCase()}${sobre ? `: ${sobre}` : ""}`,
        ...(!t.operacaoId && t.semMovimentoConta ? { avulsoGastos: { id: t.id, propriedadeId: t.propriedadeId, permiteBalanco: t.propriedade.ativo && t.propriedade.modoFinanceiro === "GASTOS" } } : {}),
        url: t.operacaoId ? destinoComFoco(`/financeiro/operacoes/${t.operacaoId}`, `transacao-${t.id}`) : "/financeiro/contas",
      });
    }
  }
  return fatos;
}

async function movimentosNovos(db: Db, desde: Date) {
  return db.movimentoEstoque.findMany({
    where: { createdAt: { gte: desde } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, tipo: true, origem: true, quantidade: true, operacaoId: true, propriedadeId: true, estoqueUnico: true, criadoPorId: true, reversaoDeId: true,
      produto: { select: { id: true, nome: true, unidade: true } },
      criadoPor: { select: { nome: true } },
    },
  });
}
type MovimentoNovo = Awaited<ReturnType<typeof movimentosNovos>>[number];

/** Movimento manual de outra pessoa. Os da operação já saem no aviso da operação; os automáticos (sem autor) não avisam. */
function fatosEstoque(movimentos: MovimentoNovo[], avisados: Set<string>): Fato[] {
  return movimentos
    .filter((m) => m.operacaoId == null && m.criadoPorId != null && !avisados.has(`movimento:${m.id}`))
    .map((m) => {
      const autor = primeiroNome(m.criadoPor?.nome);
      const sentido = m.reversaoDeId ? "estorno" : m.tipo === "ENTRADA" ? "entrada" : m.tipo === "SAIDA" ? "saída" : "ajuste";
      const origem = ROTULO_ORIGEM_ESTOQUE[m.origem];
      return {
        chave: `movimento:${m.id}`,
        tipo: "estoque" as const,
        autorId: m.criadoPorId,
        autorNome: autor,
        titulo: `Estoque · ${m.produto.nome}`,
        corpo: `${autor ?? "Alguém"} registrou ${sentido} de ${quantidade(m.quantidade.abs(), rotuloUnidade(m.produto.unidade))}${origem ? ` (${origem})` : ""}`,
        url: destinoComFoco(`/estoque/produtos/${m.produto.id}`, `movimento-${m.id}`, { aba: "movimentos" }),
      };
    });
}

/** Registra a mudança de faixa uma só vez, inclusive entre rodadas simultâneas do vigia. */
async function cruzouMinimo(db: Db, produtoId: string, propriedadeId: number | null, abaixo: boolean) {
  const tabela = propriedadeId === null ? Prisma.sql`"EstadoMinimoEstoqueFazenda"` : Prisma.sql`"EstadoMinimoEstoque"`;
  const colunas = propriedadeId === null ? Prisma.sql`"produtoId"` : Prisma.sql`"produtoId", "propriedadeId"`;
  const chaves = propriedadeId === null ? Prisma.sql`${produtoId}` : Prisma.sql`${produtoId}, ${propriedadeId}`;
  const atualizado = await db.$queryRaw<{ abaixo: boolean }[]>(Prisma.sql`
    INSERT INTO ${tabela} (${colunas}, "abaixo", "updatedAt") VALUES (${chaves}, ${abaixo}, now())
    ON CONFLICT (${colunas}) DO UPDATE SET "abaixo" = EXCLUDED."abaixo", "updatedAt" = now()
    WHERE ${tabela}."abaixo" <> EXCLUDED."abaixo"
    RETURNING "abaixo"`);
  return atualizado[0]?.abaixo === true;
}

export async function fatosMinimo(db: Db, movimentos: { propriedadeId: number | null; estoqueUnico: boolean; produto: { id: string } }[]): Promise<Fato[]> {
  if (movimentos.length === 0) return [];
  const principal = await propriedadePrincipalId(db);
  const porEstoque = new Map<number | null, Set<string>>();
  for (const m of movimentos) {
    const sitio = m.estoqueUnico ? null : m.propriedadeId ?? principal;
    const produtos = porEstoque.get(sitio) ?? new Set<string>();
    produtos.add(m.produto.id);
    porEstoque.set(sitio, produtos);
  }
  const sitios = await db.propriedade.findMany({ select: { id: true, nome: true } });
  const fatos: Fato[] = [];
  for (const [propriedadeId, produtos] of porEstoque) {
    const saldos = await listarSaldos({ propriedadeId, produtoIds: [...produtos] });
    for (const s of saldos) {
      if (s.minimoEstoque == null || !await cruzouMinimo(db, s.produtoId, propriedadeId, s.abaixoMinimo)) continue;
      const sitio = sitios.length > 1 ? sitios.find((p) => p.id === propriedadeId)?.nome : undefined;
      fatos.push({
        chave: `minimo:${s.produtoId}:${propriedadeId ?? "fazenda"}:${Date.now()}`,
        tipo: "estoqueMinimo",
        autorId: null,
        autorNome: null,
        titulo: `Acabando: ${s.nome}${sitio ? ` (${sitio})` : ""}`,
        corpo: `Restam ${quantidade(s.saldo, rotuloUnidade(s.unidade))}; o mínimo é ${quantidade(s.minimoEstoque, rotuloUnidade(s.unidade))}`,
        url: destinoComFoco(`/estoque/produtos/${s.produtoId}`, "saldo"),
      });
    }
  }
  return fatos;
}

/** Reserva as chaves; devolve só as que esta rodada conseguiu reservar. */
async function reservar(db: Db, chaves: string[]): Promise<Set<string>> {
  if (chaves.length === 0) return new Set();
  const linhas = await db.$queryRaw<{ chave: string }[]>`INSERT INTO "AvisoNotificacao" ("chave")
    SELECT unnest(${chaves}::text[]) ON CONFLICT DO NOTHING RETURNING "chave"`;
  return new Set(linhas.map((l) => l.chave));
}

async function destinatarios(db: Db): Promise<(Destinatario & { abas: string[]; inscricoes: { id: string; endpoint: string; p256dh: string; auth: string }[] })[]> {
  const usuarios = await db.usuario.findMany({
    // Todos os ativos: a caixa do sininho vale com ou sem aparelho inscrito.
    where: { status: "ATIVO" },
    select: {
      id: true, dono: true, areas: true, flags: true, abas: true,
      preferenciaNotificacao: { select: { desligadas: true } },
      inscricoesPush: { select: { id: true, endpoint: true, p256dh: true, auth: true } },
    },
  });
  return usuarios.map((u) => ({ id: u.id, dono: u.dono, areas: u.areas, flags: u.flags, abas: u.abas, desligadas: u.preferenciaNotificacao?.desligadas ?? [], inscricoes: u.inscricoesPush }));
}

/** Envia para todos os aparelhos do usuário; apaga a inscrição que o aparelho desfez. */
export async function enviarParaAparelhos(
  db: Db,
  inscricoes: { id: string; endpoint: string; p256dh: string; auth: string }[],
  avisos: Aviso[],
  chaves: ChavesVapid,
  enviar: typeof enviarPush = enviarPush,
): Promise<number> {
  let enviados = 0;
  for (const inscricao of inscricoes) {
    for (const aviso of avisos) {
      try {
        const r = await enviar(inscricao, aviso, chaves);
        if (r.ok) {
          enviados++;
          await db.inscricaoPush.update({ where: { id: inscricao.id }, data: { ultimoEnvio: new Date(), falhas: 0 } });
          continue;
        }
        if (r.expirada) {
          await db.inscricaoPush.deleteMany({ where: { id: inscricao.id } });
          break;
        }
        console.error("[notificacoes] serviço de push recusou", r.status);
      } catch (erro) {
        console.error("[notificacoes] falha de envio", erro instanceof Error ? erro.name : "Erro");
      }
      await db.inscricaoPush.updateMany({ where: { id: inscricao.id }, data: { falhas: { increment: 1 } } });
    }
  }
  return enviados;
}

export type ResultadoVigia = { fatos: number; avisos: number; enviados: number };

export async function processarNotificacoes(agora = new Date(), opcoes: { db?: Db; enviar?: typeof enviarPush } = {}): Promise<ResultadoVigia> {
  const db = opcoes.db ?? prisma;
  const chaves = chavesVapid();
  const vazio = { fatos: 0, avisos: 0, enviados: 0 };
  if (!chaves) return vazio;
  const pessoas = await destinatarios(db);
  if (pessoas.length === 0) return vazio;

  const desde = new Date(agora.getTime() - JANELA_MINUTOS * 60_000);
  const jaAvisados = async (lista: string[]) =>
    new Set((await db.avisoNotificacao.findMany({ where: { chave: { in: lista } }, select: { chave: true } })).map((a) => a.chave));
  const movimentos = await movimentosNovos(db, desde);
  const avisadosMov = await jaAvisados(movimentos.map((m) => `movimento:${m.id}`));
  const candidatos = [
    ...(await fatosFinanceiro(db, desde, jaAvisados)),
    ...fatosEstoque(movimentos, avisadosMov),
  ];
  // O mínimo olha só os produtos com movimento ainda não visto: rodadas seguintes não reconsultam o saldo.
  const minimo = await fatosMinimo(db, movimentos.filter((m) => !avisadosMov.has(`movimento:${m.id}`)));
  const reservados = await reservar(db, [...candidatos.map((f) => f.chave), ...movimentos.map((m) => `movimento:${m.id}`)]);
  const fatos = [...candidatos.filter((f) => reservados.has(f.chave)), ...minimo];

  let avisos = 0;
  let enviados = 0;
  for (const pessoa of pessoas) {
    const lista = montarAvisos(fatos.filter(f => podeReceber(pessoa, f)).map(f => destinoDoAviso(f, pessoa)).filter(f => f !== null));
    if (lista.length === 0) continue;
    avisos += lista.length;
    await db.notificacaoUsuario.createMany({ data: lista.map((a) => ({ usuarioId: pessoa.id, tipo: a.tipo, titulo: a.titulo, corpo: a.corpo, url: a.url, createdAt: agora })) });
    if (pessoa.inscricoes.length > 0) enviados += await enviarParaAparelhos(db, pessoa.inscricoes, lista, chaves, opcoes.enviar);
  }
  await db.avisoNotificacao.deleteMany({ where: { createdAt: { lt: new Date(agora.getTime() - 2 * 24 * 3600_000) } } });
  await db.notificacaoUsuario.deleteMany({ where: { createdAt: { lt: new Date(agora.getTime() - DIAS_CAIXA * 24 * 3600_000) } } });
  return { fatos: fatos.length, avisos, enviados };
}

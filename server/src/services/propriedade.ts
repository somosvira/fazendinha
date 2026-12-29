import { prisma } from "../db.js";
import type { Prisma } from "@prisma/client";
import type { Context } from "hono";
import { z } from "zod";

// Multi-propriedade — resolução de escopo num só lugar (Fatia 0 = fundação).
// Fazenda de 1 sítio: a principal é resolvida por default e a camada fica invisível.

export interface PropriedadeDTO {
  id: number;
  nome: string;
  apelido: string | null;
  cidade: string | null;
  uf: string | null;
  principal: boolean;
  ativo: boolean;
  ordem: number;
}

const dto = (p: {
  id: number; nome: string; apelido: string | null; cidade: string | null; uf: string | null; principal: boolean; ativo: boolean; ordem: number;
}): PropriedadeDTO => ({ id: p.id, nome: p.nome, apelido: p.apelido, cidade: p.cidade, uf: p.uf, principal: p.principal, ativo: p.ativo, ordem: p.ordem });

export async function listarPropriedades(incluirInativos = false): Promise<PropriedadeDTO[]> {
  const ps = await prisma.propriedade.findMany({ where: incluirInativos ? {} : { ativo: true }, orderBy: [{ ordem: "asc" }, { id: "asc" }] });
  return ps.map(dto);
}

// id da propriedade principal (default de escrita). Cache de processo — a principal
// não muda em runtime; invalida sozinho se o processo reiniciar.
let _principalId: number | null = null;
export async function propriedadePrincipalId(db: Pick<Prisma.TransactionClient, "propriedade"> = prisma): Promise<number> {
  // O cache evita consultas repetidas no fluxo normal, mas não pode transformar
  // uma mudança administrativa (ou a recriação do banco local) em um ID órfão.
  // Se o sítio deixou de existir ou deixou de ser o principal, recalculamos.
  // Consultas transacionais usam seu próprio snapshot e não compartilham o cache.
  if (db === prisma && _principalId != null) {
    const emCache = await prisma.propriedade.findFirst({
      where: { id: _principalId, principal: true, ativo: true },
      select: { id: true },
    });
    if (emCache) return emCache.id;
    _principalId = null;
  }
  const p =
    (await db.propriedade.findFirst({ where: { principal: true }, orderBy: { id: "asc" } })) ??
    (await db.propriedade.findFirst({ orderBy: { id: "asc" } }));
  if (!p) throw new Error("nenhuma propriedade cadastrada");
  if (db === prisma) _principalId = p.id;
  return p.id;
}

/** Destino padrão de novas operações. Os fatos legados conservam a propriedade principal histórica. */
export async function propriedadeAtivaPadraoId(db: Pick<Prisma.TransactionClient, "propriedade"> = prisma): Promise<number | null> {
  const propriedade = await db.propriedade.findFirst({
    where: { ativo: true }, orderBy: [{ principal: "desc" }, { id: "asc" }], select: { id: true },
  });
  return propriedade?.id ?? null;
}

// Escopo default de leitura quando NÃO há request HTTP para consultar (ex.:
// mensagens do WhatsApp): um ativo define o sítio; vários ativos usam o consolidado.
export async function escopoPadraoLeitura(): Promise<number | null> {
  const ativos = await prisma.propriedade.findMany({ where: { ativo: true }, select: { id: true }, take: 2 });
  if (!ativos.length) return propriedadePrincipalId();
  return ativos.length === 1 ? ativos[0].id : null;
}

// Postgres Int4 (coluna `Propriedade.id`): um id fora da faixa passaria direto para o Prisma e
// voltaria como erro cru de banco (500) em vez de uma rejeição clara (S2).
const INT4_MAX = 2147483647;

/**
 * `X-Propriedade-Id`/`?propriedadeId=` explícito, mas não numérico ou fora da faixa do Postgres
 * (S2): antes esse valor passava direto pro Prisma (que ou ignorava — `Number.isInteger(NaN)` é
 * false — ou estourava com erro cru de banco). Agora rejeita cedo com uma mensagem clara.
 */
function parseEscopoIdHeader(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > INT4_MAX) {
    throw new PropriedadeError("ESCOPO_INVALIDO", "X-Propriedade-Id inválido: informe um número inteiro positivo");
  }
  return id;
}

/** Lê apenas o sítio solicitado, com prioridade do cabeçalho sobre a query. */
export function escopoInformado(c: Context): number | null {
  const raw = c.req.header("X-Propriedade-Id") ?? c.req.query("propriedadeId");
  return raw == null || raw === "" ? null : parseEscopoIdHeader(raw);
}

export async function resolverEscopoLeitura(c: Context): Promise<number | null> {
  return escopoInformado(c) ?? escopoPadraoLeitura();
}

// Mesma prioridade de PREFERIR_ATIVO, inclusive quando só há sítios históricos.
const ordemDocumentos: Prisma.PropriedadeOrderByWithRelationInput[] = [
  { ativo: "desc" }, { principal: "desc" }, { id: "asc" },
];

async function sitioPadraoDocumentoFinanceiro(): Promise<number | null> {
  const sitio = await prisma.propriedade.findFirst({ orderBy: ordemDocumentos, select: { id: true } });
  return sitio?.id ?? null;
}

/** Antes de cadastrar o primeiro sítio, o usuário ainda não tem rascunhos. */
export async function sitioLeituraRascunho(c: Context): Promise<number | null> {
  return escopoInformado(c) ?? sitioPadraoDocumentoFinanceiro();
}

/** Rascunhos pessoais e relatórios admitem o sítio histórico. Nunca redirecione
 * uma escrita com sítio explícito para o cadastro padrão. */
export async function exigirSitioDocumentoFinanceiro(c: Context): Promise<number> {
  const explicito = escopoInformado(c);
  if (explicito != null) {
    const sitio = await prisma.propriedade.findFirst({ where: { id: explicito }, select: { id: true } });
    if (!sitio) throw new PropriedadeError("ESCOPO_INVALIDO", "O sítio selecionado não existe. Selecione um sítio cadastrado para continuar.");
    return sitio.id;
  }
  const sitio = await sitioPadraoDocumentoFinanceiro();
  if (sitio == null) throw new PropriedadeError("ESCOPO_INVALIDO", "Cadastre um sítio antes de continuar.");
  return sitio;
}

/** Sem cadastro não há histórico. O escopo consolidado (null) exige dois sítios ativos. */
export async function escopoHistoricoRelatorios(c: Context): Promise<number | null | "SEM_CADASTRO"> {
  const explicito = escopoInformado(c);
  if (explicito != null) return explicito;
  const sitios = await prisma.propriedade.findMany({
    orderBy: ordemDocumentos, select: { id: true, ativo: true }, take: 2,
  });
  return sitios[1]?.ativo ? null : sitios[0]?.id ?? "SEM_CADASTRO";
}

/** Escopo do seletor global: somente o cabeçalho identifica sítio; ausência é Consolidado. */
export function resolverEscopoSidebar(c: Context): number | null {
  const raw = c.req.header("X-Propriedade-Id");
  return raw == null || raw === "" ? null : parseEscopoIdHeader(raw);
}

// Garante a fundação em runtime, IDEMPOTENTE. Necessário porque prod aplica o
// schema via `prisma db push`, que NÃO roda o SQL de seed/backfill da migration —
// sem isto a tabela nasceria vazia e os propriedadeId ficariam NULL (a Fatia 1
// filtraria por principal e os fatos sumiriam). Chamado no boot.
// Nome neutro (não hardcoda "Rio Novo" — sistema é revendido); o dono renomeia na UI.
export async function garantirFundacaoPropriedade(): Promise<void> {
  const total = await prisma.propriedade.count();
  if (total === 0) {
    await prisma.propriedade.create({ data: { nome: "Propriedade principal", apelido: "Sede", principal: true } });
  }
  _principalId = null; // invalida cache; recomputa a principal (recém-criada ou existente)
  const pid = await propriedadePrincipalId();
  await prisma.movimentoEstoque.updateMany({ where: { propriedadeId: null }, data: { propriedadeId: pid } });

}

// ── Cadastro de propriedades (Fatia 1) ──────────────────────────────────────
export class PropriedadeError extends Error {
  constructor(public code: "NAO_ENCONTRADO" | "NOME_DUPLICADO" | "ESCOPO_INVALIDO", m: string) {
    super(m);
  }
}

export const propriedadeSchema = z.object({
  nome: z.string().min(1, "nome é obrigatório").max(80),
  apelido: z.string().max(40).optional(),
  cidade: z.string().max(80).optional(),
  uf: z.string().length(2, "UF deve ter 2 letras").optional(),
  principal: z.boolean().optional(),
  ativo: z.boolean().optional(),
  ordem: z.number().int().optional(),
});
export type PropriedadeInput = z.infer<typeof propriedadeSchema>;

// Só uma principal por vez; ao marcar uma, desmarca as demais.
async function fixarPrincipalUnica(id: number) {
  await prisma.propriedade.updateMany({ where: { id: { not: id }, principal: true }, data: { principal: false } });
  _principalId = id;
}

export async function criarPropriedade(input: PropriedadeInput): Promise<PropriedadeDTO> {
  if (await prisma.propriedade.findUnique({ where: { nome: input.nome } })) throw new PropriedadeError("NOME_DUPLICADO", `propriedade ${input.nome} já existe`);
  const p = await prisma.$transaction(async tx => {
    // Com o estoque único o sítio novo já nasce no modo Gastos, como os demais.
    const [{ modo }] = await tx.$queryRaw<{ modo: string }[]>`SELECT public.ler_modo_estoque_bloqueado()::text AS modo`;
    return tx.propriedade.create({
      data: {
        nome: input.nome, apelido: input.apelido, cidade: input.cidade, uf: input.uf?.toUpperCase(), principal: input.principal ?? false,
        ativo: input.ativo ?? true, ordem: input.ordem ?? 0, ...(modo === "UNICO" ? { modoFinanceiro: "GASTOS" as const } : {}),
      },
    });
  });
  if (input.principal) await fixarPrincipalUnica(p.id);
  return dto(p);
}

export async function editarPropriedade(id: number, input: PropriedadeInput): Promise<PropriedadeDTO> {
  if (!(await prisma.propriedade.findUnique({ where: { id } }))) throw new PropriedadeError("NAO_ENCONTRADO", "propriedade não encontrada");
  const homonima = await prisma.propriedade.findUnique({ where: { nome: input.nome } });
  if (homonima && homonima.id !== id) throw new PropriedadeError("NOME_DUPLICADO", `propriedade ${input.nome} já existe`);
  const p = await prisma.propriedade.update({
    where: { id },
    data: { nome: input.nome, apelido: input.apelido, cidade: input.cidade, uf: input.uf?.toUpperCase(), principal: input.principal, ativo: input.ativo, ordem: input.ordem },
  });
  if (input.principal) await fixarPrincipalUnica(id);
  else _principalId = null; // a principal pode ter mudado noutro campo; recomputa on demand
  return dto(p);
}

export const MENSAGEM_SITIO_OBRIGATORIO = "Escolha um sítio no seletor de sítio antes de registrar.";

/** Leituras (GET/HEAD) podem cair num sítio padrão; gravações nunca adivinham o sítio. */
const ehGravacao = (c: Context) => !["GET", "HEAD", "OPTIONS"].includes(c.req.method.toUpperCase());

/**
 * Sem sítio informado: com um único sítio ativo ele é o destino; com dois ou mais, a gravação
 * é recusada em vez de cair no sítio principal sem o usuário ver. Sem sítio ativo (fazenda
 * ainda sem cadastro), mantém o principal para não travar a fundação.
 */
async function sitioUnicoOuRecusa(c: Context): Promise<number | null> {
  const ativos = await prisma.propriedade.findMany({ where: { ativo: true }, select: { id: true }, take: 2 });
  if (ativos.length === 1) return ativos[0].id;
  if (ativos.length >= 2 && ehGravacao(c)) throw new PropriedadeError("ESCOPO_INVALIDO", MENSAGEM_SITIO_OBRIGATORIO);
  return null;
}

// Escopo de ESCRITA: id explícito no payload → header/query (sítio ativo) → único sítio ativo.
// Com dois ou mais sítios ativos e nenhum informado, gravações são recusadas
// (ESCOPO_INVALIDO). "PREFERIR_ATIVO" aceita o sítio padrão. Para rascunhos e relatórios
// financeiros, exigirSitioDocumentoFinanceiro também trata o primeiro acesso sem cadastro.
export async function resolverEscopoEscrita(c: Context, explicitoId?: number | null, destino?: "ATIVO" | "PREFERIR_ATIVO"): Promise<number> {
  const raw = c.req.header("X-Propriedade-Id") ?? c.req.query("propriedadeId");
  const id = explicitoId ?? (raw ? parseEscopoIdHeader(raw) : null);
  if (destino === "PREFERIR_ATIVO") return id ?? await propriedadeAtivaPadraoId() ?? propriedadePrincipalId();
  if (destino === "ATIVO") {
    const ativo = id == null
      ? await sitioUnicoOuRecusa(c) ?? await propriedadeAtivaPadraoId()
      : (await prisma.propriedade.findFirst({ where: { id, ativo: true }, select: { id: true } }))?.id;
    if (ativo == null) throw new PropriedadeError("ESCOPO_INVALIDO", "Selecione um sítio ativo para continuar");
    return ativo;
  }
  if (id != null) return id;
  return await sitioUnicoOuRecusa(c) ?? propriedadePrincipalId();
}

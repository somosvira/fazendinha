import { createHmac } from "node:crypto";
import { z } from "zod";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { ARTIGOS_AJUDA, consultarAjuda, RESPOSTA_ACESSO_NEGADO } from "./ajuda.js";
import { ORIENTACAO_SALDO_MODO_GASTOS, podeConsultarFinanceiro } from "./financeiro.js";
import { apresentar, AssistenteError, type ConteudoAssistente, type ContextoAssistente } from "./tipos.js";
const resposta = z.object({
  modo: z.enum([
    "dados",
    "ajuda",
    "fora_escopo",
    "esclarecimento",
    "acesso_negado",
    "proposta",
  ]),
  resposta: z.string().max(12000),
  dados: z
    .object({
      titulo: z.string().max(200),
      contexto: z.string().max(300),
      numeros: z
        .array(
          z.object({
            rotulo: z.string().max(100),
            valor: z.string().max(100),
            detalhe: z.string().max(200).optional(),
            destaque: z.boolean().optional(),
          }),
        )
        .max(6),
      leitura: z.string().max(600).optional(),
      tabela: z
        .object({
          colunas: z
            .array(z.object({ titulo: z.string().max(60), valor: z.boolean().optional() }))
            .max(6),
          linhas: z
            .array(
              z.object({
                celulas: z.array(z.string().max(200)).max(6),
                atraso: z.boolean().optional(),
              }),
            )
            .max(30),
          nota: z.string().max(300).optional(),
        })
        .optional(),
    })
    .optional(),
  fontes: z
    .array(
      z.object({
        titulo: z.string().max(200),
        url: z
          .string()
          .max(500)
          // Tela do Terrano ou página da internet citada pela IA do app.
          .regex(/^(\/(?!\/)|https:\/\/)/),
        periodo: z.object({ inicio: z.string(), fim: z.string() }).optional(),
      }),
    )
    .max(20),
  consultadoEm: z.string().datetime(),
  escopo: z.object({
    propriedadeId: z.number().nullable(),
    nome: z.string().max(200),
  }),
});
const mensagemSalva = z.object({
  pergunta: z.string().max(2000),
  resposta: resposta.extend({ provaHistorico: z.string().max(20_000).optional() }).optional(),
  erro: z.string().max(500).optional(),
});
const mensagensSalvas = z.array(mensagemSalva).max(100);
type MensagensSalvas = z.infer<typeof mensagensSalvas>;
type RespostaSalva = NonNullable<MensagensSalvas[number]["resposta"]>;
export const conversaSchema = z
  .object({
    id: z.string().uuid(),
    versaoBase: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER - 1),
    contextoHistorico: z.string().length(64),
    mensagens: mensagensSalvas.min(1),
  })
  .strict();
export function contextoHistorico(ctx: ContextoAssistente) {
  const u = ctx.usuario;
  // Esses perfis podiam persistir valores financeiros antes de Gastos ser exigido.
  const mudouAcessoFinanceiro = !u.dono && u.areas.includes("financeiro")
    && !u.abas.includes("gastos") && (u.abas.includes("dashboard") || u.abas.includes("caixinha"))
    && u.flags.includes("verValores") && u.flags.includes("verSalarios");
  return createHmac("sha256", env.JWT_SECRET)
    .update(
      JSON.stringify([
        u.id,
        ctx.propriedadeId,
        u.dono,
        [...u.areas].sort(),
        [...u.flags].sort(),
        [...u.abas].sort(),
        ...(ctx.canal === "app" ? ["app"] : []),
        ...(mudouAcessoFinanceiro ? ["gastos-obrigatorio"] : []),
      ]),
    )
    .digest("hex");
}

function assinar(dados: unknown) {
  return createHmac("sha256", env.JWT_SECRET).update(JSON.stringify(dados)).digest("hex");
}

export async function acessoHistorico(ctx: ContextoAssistente) {
  // O consolidado legado pode ter incluído contas de propriedades hoje inativas.
  const sitios = await prisma.propriedade.findMany({
    where: ctx.propriedadeId == null ? {} : { id: ctx.propriedadeId },
    select: { id: true, ativo: true, modoFinanceiro: true },
    orderBy: { id: "asc" },
  });
  const podeConsultarSaldo = podeConsultarFinanceiro(ctx, "saldo");
  const emContas = podeConsultarSaldo
    ? sitios.filter(sitio => sitio.ativo && sitio.modoFinanceiro === "CONTAS").map(sitio => sitio.id)
    : [];
  const cobertura = sitios.map(sitio => [sitio.id, sitio.ativo, sitio.modoFinanceiro]);
  return {
    chave: assinar(["historico-financeiro", contextoHistorico(ctx), cobertura]),
    cobertura,
    podeConsultarSaldo,
    permiteSaldo: emContas.length > 0,
    todasEmContas: emContas.length > 0 && emContas.length === sitios.length,
    emContas: new Set(emContas),
  };
}
type AcessoHistorico = Awaited<ReturnType<typeof acessoHistorico>>;

export function apresentarComProva(conteudo: ConteudoAssistente, ctx: ContextoAssistente) {
  const { sitiosSaldoBancario, ...publico } = conteudo;
  const apresentado = apresentar(publico, ctx);
  const persistivel = resposta.safeParse(apresentado);
  if (!persistivel.success) return apresentado;
  const escopo = sitiosSaldoBancario?.join(",") ?? "livre";
  const assinatura = assinar(["resposta-historico", contextoHistorico(ctx), escopo, persistivel.data]);
  return { ...apresentado, provaHistorico: `${escopo}:${assinatura}` };
}

export async function conferirSaldoAtual(conteudo: ConteudoAssistente, ctx: ContextoAssistente, acessoAtual?: AcessoHistorico) {
  if (!conteudo.sitiosSaldoBancario) return;
  const acesso = acessoAtual ?? await acessoHistorico(ctx);
  if (!acesso.permiteSaldo || !conteudo.sitiosSaldoBancario.every(id => acesso.emContas.has(id)))
    throw new AssistenteError("CONFLITO", "A configuração financeira mudou. Faça a consulta novamente.");
}

function sitiosComProva(respostaSalva: RespostaSalva, ctx: ContextoAssistente) {
  const { provaHistorico, ...conteudo } = respostaSalva;
  const [escopo, assinatura] = provaHistorico?.split(":") ?? [];
  if (escopo === undefined || assinatura !== assinar(["resposta-historico", contextoHistorico(ctx), escopo, conteudo]))
    return null;
  return {
    bancario: escopo !== "livre",
    sitios: escopo && escopo !== "livre" ? escopo.split(",").map(Number) : [],
  };
}

const VALOR_MONETARIO = /R\$|\b\d+(?:\.\d{3})*,\d{2}\b/u;
const TEXTO_BANCARIO = /\b(?:saldos?|contas?|bancos?|extra[ct]os?|banc[aá]ri[oa]s?|ag[eê]ncias?|chaves? pix)\b/iu;
const REFERENCIAS_OPERACIONAIS = /\b(?:saldos? (?:de estoque|a pagar|a receber|pendentes?)|contas? a (?:pagar|receber)|bancos? de refer[eê]ncia)\b/giu;
const PERGUNTA_GENERICA_SALDO = /^(?:por favor,? )?(?:(?:(?:qual(?: e)?|quanto e|e|(?:me )?mostre|consulte|ver)(?: o)? )?saldo(?: atual| geral| disponivel| bancario)?(?: da conta| das contas)?(?: hoje| de hoje| no consolidado)?|quanto (?:eu )?tenho nas? contas?)(?:,? por favor)?[?.!]*$/u;
const ERRO_INTERRUPCAO = "Solicitação interrompida. Envie novamente para continuar.";

function citaValorBancario(pergunta: string) {
  return TEXTO_BANCARIO.test(pergunta) && VALOR_MONETARIO.test(pergunta);
}

function referenciaBancaria(pergunta: string) {
  return TEXTO_BANCARIO.test(pergunta.replace(REFERENCIAS_OPERACIONAIS, ""));
}

function ajudaLegadaConhecida(m: MensagensSalvas[number], ctx: ContextoAssistente) {
  if (m.resposta?.modo !== "ajuda" || referenciaBancaria(m.pergunta) || VALOR_MONETARIO.test(m.pergunta)) return false;
  return ARTIGOS_AJUDA.some(artigo => {
    if (artigo.aba === "caixinha") return false;
    const confiavel = consultarAjuda(artigo.id, ctx);
    return confiavel.modo === "ajuda" && confiavel.resposta === m.resposta?.resposta
      && JSON.stringify(confiavel.fontes) === JSON.stringify(m.resposta?.fontes)
      && !m.resposta?.dados && !m.erro;
  });
}

function perguntaGenericaSobreSaldo(pergunta: string) {
  const texto = pergunta.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
  return PERGUNTA_GENERICA_SALDO.test(texto);
}

function orientacaoSobreSaldo(pergunta: string, resposta: RespostaSalva) {
  return perguntaGenericaSobreSaldo(pergunta) && !resposta.dados && !resposta.fontes.length
    && [ORIENTACAO_SALDO_MODO_GASTOS, RESPOSTA_ACESSO_NEGADO].some(orientacao =>
      resposta.modo === orientacao.modo && resposta.resposta === orientacao.resposta);
}

function conversaVisivel(mensagens: MensagensSalvas, ctx: ContextoAssistente, acesso: AcessoHistorico) {
  return mensagens.every(m => {
    const resposta = m.resposta;
    const prova = resposta && sitiosComProva(resposta, ctx);
    // Em cobertura mista, a prova da resposta não autoriza dados inseridos na pergunta.
    if (prova?.bancario) return acesso.permiteSaldo && prova.sitios.every(id => acesso.emContas.has(id))
      && (acesso.todasEmContas || (!m.erro && perguntaGenericaSobreSaldo(m.pergunta)));
    if (acesso.todasEmContas) return true;
    if (prova && resposta && !m.erro && !citaValorBancario(m.pergunta)) {
      // A assinatura cobre a resposta. A pergunta sobre saldo precisa ser genérica por si só.
      if (!referenciaBancaria(m.pergunta) || orientacaoSobreSaldo(m.pergunta, resposta)) return true;
    }
    if (!m.resposta && m.erro === ERRO_INTERRUPCAO)
      return !TEXTO_BANCARIO.test(m.pergunta) && !m.pergunta.includes("R$");
    // As permissões do arquivo são as mesmas da sessão. Quem nunca pôde consultar
    // saldo nesse perfil mantém o legado sem indício bancário, inclusive pesagens.
    if (!acesso.podeConsultarSaldo) {
      const texto = JSON.stringify(m);
      if (!TEXTO_BANCARIO.test(texto) && !texto.includes("R$")) return true;
    }
    // Em cobertura parcial, uma resposta antiga sem prova pode conter valores de outra propriedade.
    return ajudaLegadaConhecida(m, ctx);
  });
}

export async function listarConversas(ctx: ContextoAssistente) {
  const acesso = await acessoHistorico(ctx);
  const conversas: { id: string; titulo: string; atualizadoEm: Date }[] = [];
  for (let offset = 0; conversas.length < 20; offset += 20) {
    const linhas = await prisma.$queryRaw<Array<{
      id: string;
      atualizadoEm: Date;
      mensagens: unknown;
    }>>`SELECT "id", "atualizadoEm", "mensagens" FROM public."ConversaAssistente" WHERE "usuarioId" = ${ctx.usuario.id} AND "propriedadeId" IS NOT DISTINCT FROM ${ctx.propriedadeId}::integer AND "permissoes" = ${contextoHistorico(ctx)} ORDER BY "atualizadoEm" DESC, "id" DESC LIMIT 20 OFFSET ${offset}`;
    for (const { mensagens, ...linha } of linhas) {
      const conteudo = mensagensSalvas.safeParse(mensagens);
      if (!conteudo.success || !conversaVisivel(conteudo.data, ctx, acesso)) continue;
      // O título histórico também veio do cliente. Em escopos restritos use a mensagem verificada.
      conversas.push({ ...linha, titulo: conteudo.data[0]?.pergunta.slice(0, 100) || "Conversa" });
      if (conversas.length === 20) break;
    }
    if (linhas.length < 20) break;
  }
  if (acesso.chave !== (await acessoHistorico(ctx)).chave)
    throw new AssistenteError("CONFLITO", "A configuração financeira mudou. Reabra o histórico.");
  return conversas;
}

async function lerConversa(id: string, ctx: ContextoAssistente) {
  const linhas = await prisma.$queryRaw<
    Array<{ mensagens: unknown; revisao: string }>
  >`SELECT "mensagens", "revisao"::text AS "revisao" FROM public."ConversaAssistente" WHERE "id" = ${id}::uuid AND "usuarioId" = ${ctx.usuario.id} AND "propriedadeId" IS NOT DISTINCT FROM ${ctx.propriedadeId}::integer AND "permissoes" = ${contextoHistorico(ctx)}`;
  if (!linhas[0]) return null;
  const mensagens = mensagensSalvas.safeParse(linhas[0].mensagens);
  if (!mensagens.success) return null;
  return { mensagens: mensagens.data, revisao: Number(linhas[0].revisao) };
}

export async function obterConversa(id: string, ctx: ContextoAssistente) {
  const conversa = await lerConversa(id, ctx);
  return conversa && conversaVisivel(conversa.mensagens, ctx, await acessoHistorico(ctx))
    ? conversa : null;
}
export async function salvarConversa(
  input: z.infer<typeof conversaSchema>,
  ctx: ContextoAssistente,
) {
  // Conteúdo salvo é apresentação privada, nunca entrada confiável de ferramenta.
  // Anexos, áudio e tokens de confirmação não são persistidos.
  const acesso = await acessoHistorico(ctx);
  if (input.contextoHistorico !== acesso.chave)
    throw new AssistenteError(
      "CONFLITO",
      "Seu acesso, fazenda ou configuração financeira mudou. Reabra o assistente antes de continuar.",
    );
  if (input.versaoBase > 0) {
    const anterior = await lerConversa(input.id, ctx);
    if (!anterior || !conversaVisivel(anterior.mensagens, ctx, acesso))
      throw new AssistenteError("CONFLITO", "A conversa não está disponível para o seu acesso atual.");
  }
  const mensagens = input.mensagens.filter(
    (m) => !m.resposta || m.resposta.escopo.propriedadeId === ctx.propriedadeId,
  );
  for (const mensagem of mensagens) {
    const prova = mensagem.resposta && sitiosComProva(mensagem.resposta, ctx);
    if (prova?.bancario && (!acesso.permiteSaldo || prova.sitios.some(id => !acesso.emContas.has(id))))
      throw new AssistenteError("CONFLITO", "A configuração financeira mudou. Reabra o histórico.");
  }
  const titulo = mensagens[0]?.pergunta.slice(0, 100) || "Conversa";
  const linhas = await prisma.$queryRaw<
    Array<{ revisao: string }>
  >`
    INSERT INTO public."ConversaAssistente" ("id", "usuarioId", "propriedadeId", "permissoes", "titulo", "mensagens", "revisao")
    SELECT ${input.id}::uuid, ${ctx.usuario.id}, ${ctx.propriedadeId}, ${contextoHistorico(ctx)}, ${titulo}, ${JSON.stringify(mensagens)}::jsonb, 1
    WHERE (${input.versaoBase} = 0 OR EXISTS (SELECT 1 FROM public."ConversaAssistente" WHERE "id" = ${input.id}::uuid))
      AND (
        SELECT COALESCE(jsonb_agg(jsonb_build_array(p."id", p."ativo", p."modoFinanceiro") ORDER BY p."id"), '[]'::jsonb)
        FROM public."Propriedade" p
        WHERE ${ctx.propriedadeId}::integer IS NULL OR p."id" = ${ctx.propriedadeId}::integer
      ) = ${JSON.stringify(acesso.cobertura)}::jsonb
    ON CONFLICT ("id") DO UPDATE
      SET "mensagens" = EXCLUDED."mensagens", "atualizadoEm" = now(), "revisao" = "ConversaAssistente"."revisao" + 1
      WHERE "ConversaAssistente"."revisao" = ${BigInt(input.versaoBase)}
        AND "ConversaAssistente"."usuarioId" = EXCLUDED."usuarioId"
        AND "ConversaAssistente"."propriedadeId" IS NOT DISTINCT FROM EXCLUDED."propriedadeId"
        AND "ConversaAssistente"."permissoes" = EXCLUDED."permissoes"
    RETURNING "revisao"::text AS "revisao"
  `;
  if (!linhas.length)
    throw new AssistenteError(
      "CONFLITO",
      "A conversa foi atualizada em outra aba. Reabra pelo Histórico antes de salvar novamente.",
    );
  return { revisao: Number(linhas[0].revisao) };
}

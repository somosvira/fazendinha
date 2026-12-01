// Área Leilões: arremates (com ou sem condomínio), condomínios e cadastros de apoio.
// Gate próprio (área "leiloes"); escrita exige a flag "lancar". Valores em R$ respeitam "verValores".
import { Prisma } from "@prisma/client";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { exigeArea, exigePermissao, getUsuario } from "../middleware/permissao.js";
import { FinanceiroError } from "../services/financeiro/regras.js";
import { registrarArremate } from "../services/leiloes/arremates.js";
import { ajustarComposicao, detalheCondominio, listarArremates, listarCondominios } from "../services/leiloes/condominios.js";
import { criarParceiroLeilao, opcoesLeiloes } from "../services/leiloes/opcoes.js";
import { temPermissao } from "../services/auth/papeis.js";
import { RateioError } from "../services/leiloes/rateio.calc.js";
import { ajustarComposicaoSchema, criarParceiroLeilaoSchema, LeiloesError, registrarArremateSchema } from "../services/leiloes/schemas.js";
import { RebanhoError } from "../services/pecuaria/rebanho/regras.js";
import { conflitoTransacaoPecuaria } from "../services/pecuaria/transacao.js";
import { resolverEscopoEscrita, resolverEscopoLeitura } from "../services/propriedade.js";

const status = (code: string) => (code === "NAO_ENCONTRADO" ? 404 : code === "VALIDACAO" ? 422 : 409);

export function falhaLeiloes(c: Context, erro: unknown) {
  if (erro instanceof SyntaxError) return c.json({ error: "JSON inválido", code: "VALIDACAO" }, 422);
  if (erro instanceof z.ZodError) {
    const issue = erro.issues[0];
    return c.json({ error: issue.message, code: "VALIDACAO", campo: issue.path.join(".") }, 422);
  }
  if (erro instanceof RateioError) return c.json({ error: erro.message, code: "VALIDACAO", campo: erro.campo }, 422);
  if (erro instanceof LeiloesError || erro instanceof FinanceiroError || erro instanceof RebanhoError) {
    return c.json({ error: erro.message, code: erro.code, ...(erro.campo ? { campo: erro.campo } : {}) }, status(erro.code) as 404 | 422 | 409);
  }
  if (conflitoTransacaoPecuaria(erro) || (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002")) {
    return c.json({ error: "Os dados mudaram durante a gravação. Confira e tente de novo.", code: "CONFLITO" }, 409);
  }
  console.error("[leiloes]", erro);
  return c.json({ error: "Erro inesperado ao processar a solicitação" }, 500);
}

const autor = (c: Context) => getUsuario(c)?.id ?? null;
/** Em Leilões a área já é o portão: basta a flag verValores (não exige a área Financeiro). */
const veValores = (c: Context) => { const u = getUsuario(c); return !!u && temPermissao(u, "verValores"); };
const situacaoSchema = z.enum(["ativos", "encerrados", "todos"]).catch("ativos");

export const leiloesRouter = new Hono()
  .use("/leiloes/*", exigeArea("leiloes"))
  .get("/leiloes/opcoes", async (c) => {
    try { return c.json(await opcoesLeiloes()); } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/parceiros", exigePermissao("lancar"), async (c) => {
    try {
      const input = criarParceiroLeilaoSchema.parse(await c.req.json());
      return c.json(await criarParceiroLeilao(input, autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/arremates", exigePermissao("lancar"), async (c) => {
    try {
      const input = registrarArremateSchema.parse(await c.req.json());
      const propriedadeId = await resolverEscopoEscrita(c, input.propriedadeId);
      return c.json(await registrarArremate({ ...input, propriedadeId }, autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/arremates", async (c) => {
    try { return c.json(await listarArremates(await resolverEscopoLeitura(c), veValores(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/condominios", async (c) => {
    try {
      return c.json(await listarCondominios(await resolverEscopoLeitura(c), situacaoSchema.parse(c.req.query("situacao")), veValores(c)));
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/condominios/:id", async (c) => {
    try { return c.json(await detalheCondominio(c.req.param("id"), await resolverEscopoLeitura(c), veValores(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/condominios/:id/composicoes", exigePermissao("lancar"), async (c) => {
    try {
      const { propriedadeId: explicito, ...input } = ajustarComposicaoSchema.parse(await c.req.json());
      // Escrita sempre num sítio concreto: o escopo de leitura pode ser o consolidado (null).
      const propriedadeId = await resolverEscopoEscrita(c, explicito);
      const detalhe = await ajustarComposicao(c.req.param("id"), input, autor(c), propriedadeId);
      return c.json(veValores(c) ? detalhe : await detalheCondominio(c.req.param("id"), propriedadeId, false), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  });

import { FinanceiroError } from "../../services/financeiro/regras.js";
import { nutricaoMensalRouter } from "./nutricao-mensal.js";
import { ValorizacaoError } from "../../services/estoque/valorizacao.calc.js";
import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { getUsuario } from "../../middleware/permissao.js";
import { podeConsultarCustosPecuaria, podeVerValoresFinanceiros } from "../../services/pecuaria/custos/permissoes.js";
import { resolverEscopoEscrita, resolverEscopoLeitura } from "../../services/propriedade.js";
import { RebanhoError } from "../../services/pecuaria/rebanho/regras.js";
import { EstoqueError } from "../../services/estoque/estoque.js";
import * as dietas from "../../services/pecuaria/nutricao/dietas.js";
import { listarReferenciasDisponiveis, revisarReferenciaLeite } from "../../services/pecuaria/leite/referencias.js";
import * as consumo from "../../services/pecuaria/nutricao/consumo.js";
import { consultarCustoMedio } from "../../services/pecuaria/nutricao/custo-medio.js";
import { consultarEstoqueLeiteNutricao } from "../../services/pecuaria/leite/estoque-nutricao.js";
import { consultarResumo } from "../../services/pecuaria/nutricao/resumo.js";
import { consultaFechamentosSchema, listaNutricaoSchema, paginaNutricaoSchema } from "../../services/pecuaria/nutricao/schemas.js";

const uuid = z.string().uuid();
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const validar = <T extends z.ZodTypeAny>(s: T) => zValidator("json", s, (r, c) => !r.success ? c.json({ error: r.error.issues[0].message, code: "VALIDACAO" }, 422) : undefined);
const validarQuery = <T extends z.ZodTypeAny>(s: T) => zValidator("query", s, (r, c) => !r.success ? c.json({ error: r.error.issues[0].message, code: "VALIDACAO" }, 422) : undefined);
const verReferencias = (c: Context) => podeVerValoresFinanceiros(getUsuario(c));
const verValores = (c: Context) => podeConsultarCustosPecuaria(getUsuario(c));
function falha(c: Context, e: unknown) {
  if (e instanceof ValorizacaoError) return c.json({ error: e.message, code: e.code }, e.code === "VALIDACAO" ? 422 : 409);
  if (e instanceof RebanhoError || e instanceof EstoqueError || e instanceof FinanceiroError) return c.json({ error: e.message, code: e.code }, e.code === "NAO_ENCONTRADO" ? 404 : e.code === "VALIDACAO" ? 422 : 409);
  if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(e.code)) return c.json({ error: "Conflito de atualização; recarregue e tente novamente", code: "CONFLITO" }, 409);
  console.error("[pecuaria/nutricao]", e);
  return c.json({ error: "Erro inesperado ao processar nutrição" }, 500);
}
const contexto = z.object({ loteId: uuid, propriedadeId: z.number().int().positive(), inicio: data, fim: data, centroCustoId: uuid.nullish() });
const itemConsumo = z.object({ origensLeite: z.array(uuid).min(1).max(500).optional(), produtoId: uuid, quantidadeConfirmada: z.number().nonnegative().optional(), motivoAjuste: z.string().trim().max(500).nullish(), modoEstoque: z.enum(["BAIXA_ESTOQUE", "SEM_BAIXA_JUSTIFICADA"]), justificativaSemBaixa: z.string().trim().max(500).nullish(), partidas: z.array(z.object({ partidaId: uuid, quantidade: z.number().positive(), cienciaValidadeDesconhecida: z.boolean().optional() })).optional() }).strict();

export const nutricaoRouter = new Hono()
  .route("/mensal", nutricaoMensalRouter)
  .get("/custo-medio", async c => {
    try { return c.json(await consultarCustoMedio(await resolverEscopoLeitura(c), verValores(c), c.req.query("mes") === "atual" ? "atual" : "anterior")); }
    catch (e) { return falha(c, e); }
  })
  .get("/resumo", validarQuery(z.object({ loteId: uuid.optional() })), async c => {
    try { return c.json(await consultarResumo(c.req.valid("query").loteId, await resolverEscopoLeitura(c), verValores(c), verReferencias(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/estoque-leite", async c => {
    try { return c.json(await consultarEstoqueLeiteNutricao(await resolverEscopoLeitura(c), verValores(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/consumo/leite/:id/referencias", async c => {
    try { if (!verReferencias(c)) return c.json({ error: "Permissão financeira para consultar valores necessária", code: "PROIBIDO" }, 403);
      if (!uuid.safeParse(c.req.param("id")).success) return c.json({ error: "Fornecimento inválido", code: "VALIDACAO" }, 422);
      const propriedadeId = await resolverEscopoEscrita(c); return c.json(await listarReferenciasDisponiveis(c.req.param("id"), propriedadeId)); } catch(e) { return falha(c,e); }
  })
  .post("/consumo/leite/:id/referencia", validar(z.object({ chave: uuid, propriedadeId: z.number().int().positive(), fechamentoId: uuid, versaoEsperada: z.number().int().nonnegative(), motivo: z.string().trim().min(5).max(500) }).strict()), async c => {
    try { if (!verReferencias(c)) return c.json({ error: "Permissão financeira para consultar valores necessária", code: "PROIBIDO" }, 403);
      if (!uuid.safeParse(c.req.param("id")).success) return c.json({ error: "Fornecimento inválido", code: "VALIDACAO" }, 422);
      const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c,body.propriedadeId);
      return c.json(await revisarReferenciaLeite(c.req.param("id"), { ...body, propriedadeId }, getUsuario(c)?.id ?? null)); } catch(e) { return falha(c,e); }
  })
  .post("/vigencias/:id/correcao", validar(z.object({ propriedadeId: z.number().int().positive(), desde: data, motivo: z.string().trim().min(5).max(500) }).strict()), async (c) => {
    try { const { propriedadeId: solicitado, ...input } = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, solicitado);
      return c.json(await dietas.corrigirVigencia(c.req.param("id"), propriedadeId, input, getUsuario(c)?.id ?? null)); } catch (e) { return falha(c, e); }
  })
  .post("/consumo/periodos/previa", validar(contexto), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId); const previa = await consumo.previaPeriodos({ ...body, propriedadeId });
      const valores = verValores(c);
      return c.json({ ...previa, periodos: previa.periodos.map((p) => ({ ...p, verValores: valores, itens: p.itens.map((i) => ({ ...i, custoPrevisto: valores ? i.custoPrevisto : null, leite: i.leite ? { ...i.leite, custoPrevisto: valores ? i.leite.custoPrevisto : null } : null })) })) }); } catch (e) { return falha(c, e); }
  })
  .post("/consumo/periodos/confirmacao", validar(contexto.extend({ chave: uuid, revisao: z.string().regex(/^[a-f0-9]{64}$/), periodos: z.array(z.object({ inicio: data, fim: data, itens: z.array(itemConsumo).min(1) }).strict()).min(1).max(100) }).strict()), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId); return c.json(await consumo.confirmarPeriodos({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), 201); } catch (e) { return falha(c, e); }
  })
  .patch("/dietas/:id", validar(z.object({ nome: z.string().trim().min(2).max(160), observacao: z.string().trim().max(500).nullish(), itens: z.array(z.object({ produtoId: uuid, quantidadeCabecaDia: z.number().positive() })).min(1) })), async (c) => {
    try { return c.json(await dietas.criarDieta(c.req.valid("json"), getUsuario(c)?.id ?? null, c.req.param("id"))); } catch (e) { return falha(c, e); }
  })
  .get("/dietas", async (c) => { try { return c.json(await dietas.listarDietas(await resolverEscopoLeitura(c))); } catch (e) { return falha(c, e); } })
  .post("/dietas", validar(z.object({ nome: z.string().trim().min(2).max(160), observacao: z.string().trim().max(500).nullish(),
    itens: z.array(z.object({ produtoId: uuid, quantidadeCabecaDia: z.number().positive() })).min(1) })), async (c) => {
    try { return c.json(await dietas.criarDieta(c.req.valid("json"), getUsuario(c)?.id ?? null), 201); }
    catch (e) { return falha(c, e); }
  })
  .post("/dietas/:id/publicacao", async (c) => {
    try { return c.json(await dietas.publicarDieta(c.req.param("id"), getUsuario(c)?.id ?? null)); }
    catch (e) { return falha(c, e); }
  })
  .get("/vigencias", validarQuery(listaNutricaoSchema), async (c) => {
    try { const { loteId, ...pagina } = c.req.valid("query");
      return c.json(await dietas.listarVigencias(loteId, await resolverEscopoLeitura(c), pagina)); }
    catch (e) { return falha(c, e); }
  })
  .post("/vigencias", validar(z.object({ loteId: uuid, propriedadeId: z.number().int().positive(), dietaId: uuid, desde: data })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await dietas.atribuirDieta({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), 201); }
    catch (e) { return falha(c, e); }
  })
  .post("/consumo/previa", validar(contexto), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      const previa = await consumo.previaConsumo({ ...body, propriedadeId }); const valores = verValores(c);
      return c.json({ ...previa, verValores: valores, itens: previa.itens.map((i) => ({ ...i, custoPrevisto: valores ? i.custoPrevisto : null, leite: i.leite ? { ...i.leite, custoPrevisto: valores ? i.leite.custoPrevisto : null } : null })) }); }
    catch (e) { return falha(c, e); }
  })
  .post("/consumo/confirmacao", validar(contexto.extend({ chave: uuid.optional(), itens: z.array(z.object({ origensLeite: z.array(uuid).min(1).max(500).optional(), produtoId: uuid,
    quantidadeConfirmada: z.number().nonnegative().optional(), motivoAjuste: z.string().trim().max(500).nullish(),
    modoEstoque: z.enum(["BAIXA_ESTOQUE", "SEM_BAIXA_JUSTIFICADA"]), justificativaSemBaixa: z.string().trim().max(500).nullish(),
    partidas: z.array(z.object({ partidaId: uuid.optional(), codigo: z.string().trim().min(1).max(100).optional(),
      validade: data.nullish(), quantidade: z.number().positive(), cienciaValidadeDesconhecida: z.boolean().optional() })).optional() })).min(1) })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await consumo.confirmarConsumo({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), 201); }
    catch (e) { return falha(c, e); }
  })
  .get("/consumo/fechamentos", validarQuery(consultaFechamentosSchema), async (c) => {
    try {
      const consulta = c.req.valid("query");
      const propriedadeId = await resolverEscopoLeitura(c);
      if (consulta.formato === "alertas") return c.json(await consumo.listarFechamentosParaAlertas(propriedadeId, verValores(c), consulta));
      const { loteId, status, de, ate, pagina, limite } = consulta;
      return c.json(await consumo.listarFechamentos(loteId, propriedadeId, {pagina, limite}, verValores(c), undefined, status, {de,ate}, verReferencias(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/consumo/ultimos", async (c) => {
    try { return c.json(await consumo.ultimosFechamentos(await resolverEscopoLeitura(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/consumo/fechamentos/:id", async (c) => {
    try { if (!uuid.safeParse(c.req.param("id")).success) return c.json({ error: "Fechamento inválido", code: "VALIDACAO" }, 422);
      return c.json(await consumo.detalheFechamento(c.req.param("id"), await resolverEscopoLeitura(c), verValores(c), verReferencias(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/consumo/animais/:id", validarQuery(paginaNutricaoSchema), async (c) => {
    try { if (!uuid.safeParse(c.req.param("id")).success) return c.json({ error: "Animal inválido", code: "VALIDACAO" }, 422);
      return c.json(await consumo.consumoAnimal(c.req.param("id"), await resolverEscopoLeitura(c), c.req.valid("query"), verValores(c), verReferencias(c))); }
    catch (e) { return falha(c, e); }
  })
  .post("/consumo/fechamentos/:id/estorno", validar(z.object({ propriedadeId: z.number().int().positive(), motivo: z.string().trim().min(5).max(500) })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await consumo.estornarFechamento(c.req.param("id"), propriedadeId, body.motivo, getUsuario(c)?.id ?? null)); }
    catch (e) { return falha(c, e); }
  });

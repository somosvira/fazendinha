import { Hono, type Context, type MiddlewareHandler } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { ZodTypeAny } from "zod";
import { conflitoTransacaoValidada } from "../lib/transacao-validada.js";
import { exigeAba, exigeArea, exigePermissao, getUsuario } from "../middleware/permissao.js";
import { PropriedadeError, resolverEscopoEscrita, resolverEscopoLeitura } from "../services/propriedade.js";
import { FinanceiroError } from "../services/financeiro/regras.js";
import { SaldoFolhaAlteradoError } from "../services/financeiro/folha.regras.js";
import * as folha from "../services/financeiro/folha.js";
import * as pagamentos from "../services/financeiro/folha-pagamento.js";
import { alterarVencimentosFolhaSchema, complementarFolhaSchema, consultaFolhaSchema, corrigirItemFolhaSchema, debitosConsultaFolhaSchema, obrigacoesConsultaFolhaSchema, operacoesConsultaFolhaSchema, paginaFolhaSchema, pagarFolhaSchema, prepararFolhaSchema, previaFolhaSchema, retirarItemFolhaSchema } from "../services/financeiro/folha.schemas.js";

function validar<T extends "json" | "query", S extends ZodTypeAny>(alvo: T, schema: S) {
  return zValidator(alvo, schema, (resultado, c) => {
    if (!resultado.success) return c.json({ error: resultado.error.issues[0]?.message ?? "Confira os dados da folha", code: "VALIDACAO" }, 422);
  });
}

const lancar = exigePermissao("lancar");
const escopoAtivo = (c: Context) => resolverEscopoEscrita(c, undefined, "ATIVO");
async function escopoLeitura(c: Context) {
  const id = await resolverEscopoLeitura(c);
  if (id == null) throw new PropriedadeError("ESCOPO_INVALIDO", "Selecione um sítio para consultar a folha");
  return id;
}
async function autoria(c: Context) {
  const usuario = getUsuario(c);
  if (!usuario || usuario.id <= 0) throw new FinanceiroError("VALIDACAO", "Entre com um usuário para confirmar a folha");
  return { propriedadeId: await escopoAtivo(c), usuarioId: usuario.id };
}

function falha(c: Context, erro: unknown) {
  if (erro instanceof SaldoFolhaAlteradoError) return c.json({ error: erro.message, code: "SALDO_ALTERADO", saldos: erro.saldos }, 409);
  if (erro instanceof FinanceiroError) return c.json({ error: erro.message, code: erro.code },
    erro.code === "NAO_ENCONTRADO" ? 404 : erro.code === "VALIDACAO" ? 422 : 409);
  if (conflitoTransacaoValidada(erro)) return c.json({ error: "A folha mudou. Confira os dados e confirme novamente.", code: "CONFLITO" }, 409);
  if (erro instanceof Error && "code" in erro && erro.code === "ESCOPO_INVALIDO") return c.json({ error: erro.message, code: erro.code }, 422);
  console.error("[folha]", erro);
  return c.json({ error: "Erro ao processar a folha salarial" }, 500);
}

const exigeSessaoReal: MiddlewareHandler = async (c, next) => {
  const usuario = getUsuario(c);
  if (!usuario || usuario.id <= 0) return c.json({ error: "Entre com seu usuário para acessar a folha" }, 401);
  c.header("Cache-Control", "private, no-store");
  return next();
};

const verFolha = [exigeSessaoReal, exigeArea("financeiro"), exigeAba("gastos"), exigePermissao("verValores"), exigePermissao("verSalarios")] as const;

export const folhaRoutes = new Hono()
  .use("/financeiro/folha", ...verFolha)
  .use("/financeiro/folha/*", ...verFolha)
  .get("/financeiro/folha", validar("query", consultaFolhaSchema), async c => {
    try {
      const { competencia, pagina } = c.req.valid("query");
      return c.json(await folha.consultarFolha(await escopoLeitura(c), competencia, pagina));
    } catch (erro) { return falha(c, erro); }
  })
  .get("/financeiro/folha/vinculos/:vinculoId/historico", validar("query", paginaFolhaSchema), async c => {
    try { return c.json(await folha.consultarHistoricoVinculo(await escopoLeitura(c), c.req.param("vinculoId"), c.req.valid("query").pagina)); }
    catch (erro) { return falha(c, erro); }
  })
  .get("/financeiro/folha/obrigacoes", lancar, validar("query", obrigacoesConsultaFolhaSchema), async c => {
    try { return c.json(await folha.consultarObrigacoesFolha(await escopoAtivo(c), c.req.valid("query").vinculoId)); }
    catch (erro) { return falha(c, erro); }
  })
  .get("/financeiro/folha/debitos", lancar, validar("query", debitosConsultaFolhaSchema), async c => {
    try {
      const { inicio, fim } = c.req.valid("query");
      return c.json(await pagamentos.consultarDebitosFolha(await escopoAtivo(c), inicio, fim));
    } catch (erro) { return falha(c, erro); }
  })
  .get("/financeiro/folha/:folhaId/compromissos/:compromissoId", async c => {
    try { return c.json(await folha.consultarParcelaFolha(await escopoLeitura(c), c.req.param("folhaId"), c.req.param("compromissoId"))); }
    catch (erro) { return falha(c, erro); }
  })
  .get("/financeiro/folha/:folhaId/operacoes", validar("query", operacoesConsultaFolhaSchema), async c => {
    const { pagina, compromissoId } = c.req.valid("query");
    try { return c.json(await pagamentos.consultarOperacoesFolha(await escopoLeitura(c), c.req.param("folhaId"), pagina, compromissoId)); }
    catch (erro) { return falha(c, erro); }
  })
  .post("/financeiro/folha/preparacao", lancar, validar("json", prepararFolhaSchema), async c => {
    try { return c.json(await folha.prepararFolha(await autoria(c), c.req.valid("json")), 201); }
    catch (erro) { return falha(c, erro); }
  })
  .post("/financeiro/folha/:folhaId/itens", lancar, validar("json", complementarFolhaSchema), async c => {
    try { return c.json(await folha.complementarFolha(await autoria(c), c.req.param("folhaId"), c.req.valid("json")), 201); }
    catch (erro) { return falha(c, erro); }
  })
  .patch("/financeiro/folha/:folhaId/vencimentos", lancar, validar("json", alterarVencimentosFolhaSchema), async c => {
    try { return c.json(await folha.alterarVencimentosFolha(await autoria(c), c.req.param("folhaId"), c.req.valid("json"))); }
    catch (erro) { return falha(c, erro); }
  })
  .patch("/financeiro/folha/:folhaId/itens/:itemId", lancar, validar("json", corrigirItemFolhaSchema), async c => {
    try { return c.json(await folha.corrigirItemFolha(await autoria(c), c.req.param("folhaId"), c.req.param("itemId"), c.req.valid("json"))); }
    catch (erro) { return falha(c, erro); }
  })
  .post("/financeiro/folha/:folhaId/itens/:itemId/retirada", lancar, validar("json", retirarItemFolhaSchema), async c => {
    try { return c.json(await folha.retirarItemFolha(await autoria(c), c.req.param("folhaId"), c.req.param("itemId"), c.req.valid("json"))); }
    catch (erro) { return falha(c, erro); }
  })
  .post("/financeiro/folha/:folhaId/previa", lancar, validar("json", previaFolhaSchema), async c => {
    try { return c.json(await pagamentos.previaPagamentoFolha(await escopoAtivo(c), c.req.param("folhaId"), c.req.valid("json"))); }
    catch (erro) { return falha(c, erro); }
  })
  .post("/financeiro/folha/:folhaId/pagamentos", lancar, validar("json", pagarFolhaSchema), async c => {
    try { return c.json(await pagamentos.pagarFolha(await autoria(c), c.req.param("folhaId"), c.req.valid("json")), 201); }
    catch (erro) { return falha(c, erro); }
  });

import { programacoesSanitariasRouter } from "./routes/pecuaria/programacoes-sanitarias.js";
import { atendimentoAlertasRouter } from "./routes/pecuaria/atendimento-alertas.js";
import { alertasRouter } from "./routes/pecuaria/alertas.js";
import { gerencialRouter } from "./routes/gerencial.js";
// Construção do app Hono — roteamento, CORS e os gates de auth/área. Runtime-
// agnóstico de propósito: tanto index.ts (entrypoint Node, `@hono/node-server`)
// quanto worker.ts (entrypoint Cloudflare Worker) importam o mesmo `app` daqui.
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { env } from "./env.js";
import { comPrismaPorRequisicao } from "./db.js";
import { authMiddleware } from "./middleware/auth.js";
import { exigeArea, exigeQualquerArea, exigeAcessoRebanho } from "./middleware/permissao.js";
import { pessoasRouter } from "./routes/pessoas.js";
import { folhaRoutes } from "./routes/folha.js";
import { folhaRecorrenciaRouter } from "./routes/folha-recorrencia.js";
import { financeiroRouter } from "./routes/financeiro.js";
import { healthRouter } from "./routes/health.js";
import { authPublicoRouter, authPrivadoRouter } from "./routes/auth.js";
import { usuariosRouter } from "./routes/usuarios.js";
import { colunasRouter } from "./routes/colunas.js";
import { canalRecuperacaoConfigurado } from "./services/auth/email.js";
import { propriedadeRouter } from "./routes/propriedade.js";
import { PropriedadeError } from "./services/propriedade.js";
import { configuracaoInicialRouter } from "./routes/configuracao-inicial.js";
import { rebanhoRouter as pecuariaRebanhoRouter } from "./routes/pecuaria/rebanho.js";
import { leiloesRouter } from "./routes/leiloes.js";
import { estoqueRouter } from "./routes/estoque.js";
import { notificacoesRouter } from "./routes/notificacoes.js";
import { relatoriosFinanceirosRouter } from "./routes/relatorios-financeiros.js";
import { relatoriosRouter } from "./routes/relatorios.js";
import { buscaRouter } from "./routes/busca.js";
import { assistenteRouter } from "./routes/assistente.js";
import { whatsappRouter } from "./routes/whatsapp.js";
import { ACESSO_IA_METAS_ATIVO, ASSISTENTE_ATIVO, rotaDoAssistente } from "./featureFlags.js";

export const app = new Hono();

// Rede de segurança: uma rota que não trata o erro de sítio (ex.: gravação sem sítio com
// vários sítios ativos) devolve a mensagem ao usuário em vez de um 500 genérico.
app.onError((erro, c) => {
  if (erro instanceof PropriedadeError) {
    const status = erro.code === "NAO_ENCONTRADO" ? 404 : erro.code === "NOME_DUPLICADO" ? 409 : 422;
    return c.json({ error: erro.message, code: erro.code }, status);
  }
  if (erro instanceof HTTPException) return erro.getResponse();
  console.error(erro);
  return c.text("Internal Server Error", 500);
});

// Precisa ser o PRIMEIRO middleware, antes até das rotas isentas de auth
// (health, whatsapp): isola o cliente e o I/O do banco por contexto assíncrono
// e encerra a conexão após as rotas. Node conserva o cliente compartilhado.
app.use("*", (_c, next) => comPrismaPorRequisicao(next));

app.use("*", logger());

const corsOrigins = env.CORS_ORIGIN?.split(",").map((s) => s.trim()).filter(Boolean);
if (env.NODE_ENV === "production" && (!corsOrigins || corsOrigins.length === 0)) {
  console.warn("[cors] CORS_ORIGIN vazio em produção — API está permissiva a qualquer origem. Setar antes do teste com dono.");
}
if (env.NODE_ENV === "production" && !env.SHARED_ACCESS_TOKEN) {
  console.warn("[auth] SHARED_ACCESS_TOKEN vazio em produção — API está aberta a qualquer requisição. Setar antes do teste com dono.");
}
if (env.NODE_ENV === "production" && !canalRecuperacaoConfigurado()) {
  console.warn("[auth] recuperação de senha sem canal configurado — defina APP_BASE_URL, AUTH_EMAIL_PROVIDER, AUTH_EMAIL_FROM e RESEND_API_KEY.");
}
app.use(
  "/api/*",
  cors({
    origin: corsOrigins && corsOrigins.length > 0 ? corsOrigins : "*",
  })
);
// Suspensão temporária e reversível por canal.
app.use("/api/*", async (c, next) => {
  if (!ACESSO_IA_METAS_ATIVO && /^\/api\/(?:assistente|metas)(?:\/|$)/.test(c.req.path)) {
    return c.json({ error: "Recurso temporariamente indisponível", code: "FEATURE_DISABLED" }, 503);
  }
  if (!ASSISTENTE_ATIVO && rotaDoAssistente(new URL(c.req.url).pathname)) {
    return c.json({ error: "Assistente temporariamente indisponível", code: "FEATURE_DISABLED" }, 503);
  }
  await next();
});
// Isentos de sessão (montados ANTES do gate): health, whatsapp (valida por HMAC
// próprio) e as rotas públicas de auth (login/convite/reset).
app.route("/api", healthRouter);
app.route("/api", whatsappRouter);
app.route("/api", authPublicoRouter);

app.use("/api/*", authMiddleware);

// Autorização por domínio: o frontend também esconde os módulos, mas este gate
app.use("/api/pecuaria/rebanho/*", exigeAcessoRebanho);
for (const path of [
  "/api/financeiro", "/api/financeiro/*",
]) app.use(path, exigeArea("financeiro"));
app.use("/api/estoque/*", exigeQualquerArea(["pecuaria", "financeiro"]));

// Protegidos (exigem sessão resolvida pelo authMiddleware):
app.route("/api", authPrivadoRouter);
app.route("/api", usuariosRouter);
app.route("/api", colunasRouter);
app.route("/api", propriedadeRouter);
app.route("/api", pessoasRouter);
app.route("/api", folhaRecorrenciaRouter);
app.route("/api", folhaRoutes);
app.route("/api", configuracaoInicialRouter);
app.route("/api", financeiroRouter);
app.route("/api", gerencialRouter);
app.route("/api/pecuaria/rebanho/sanidade/programacoes", programacoesSanitariasRouter);
app.route("/api/pecuaria/rebanho", atendimentoAlertasRouter);
app.route("/api/pecuaria/rebanho/alertas", alertasRouter);
app.route("/api/pecuaria/rebanho", pecuariaRebanhoRouter);
app.route("/api", estoqueRouter);
app.route("/api", leiloesRouter);
app.route("/api", relatoriosFinanceirosRouter);
app.route("/api/relatorios", relatoriosRouter);
app.route("/api", buscaRouter);
if (ACESSO_IA_METAS_ATIVO) app.route("/api", assistenteRouter);
app.route("/api", notificacoesRouter);

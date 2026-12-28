import { Hono } from "hono";
import { ZodError } from "zod";
import { getUsuario } from "../middleware/permissao.js";
import * as svc from "../services/configuracao-inicial.js";

function falha(e: unknown) {
  if (e instanceof svc.ConfiguracaoInicialError) {
    const status = ({ VALIDACAO: 400, SEM_PERMISSAO: 403, NAO_ENCONTRADO: 404 } as const)[e.code];
    return { status, body: { error: e.message } };
  }
  if (e instanceof ZodError) return { status: 400 as const, body: { error: "Dados inválidos" } };
  console.error("[configuracao-inicial]", e);
  return { status: 500 as const, body: { error: "Erro inesperado ao processar. Tente novamente." } };
}

// Configuração inicial (#412). Ler é de quem está logado (o status já recorta os eixos pelo perfil);
// marcar conferência e dispensar o assistente exigem poder configurar.
export const configuracaoInicialRouter = new Hono()
  .get("/configuracao-inicial", async (c) => {
    const u = getUsuario(c);
    if (!u) return c.json({ error: "não autenticado" }, 401);
    try { return c.json(await svc.consultarStatus(u)); } catch (e) { const { status, body } = falha(e); return c.json(body, status); }
  })
  .post("/configuracao-inicial/marcacoes", async (c) => {
    const u = getUsuario(c);
    if (!u) return c.json({ error: "não autenticado" }, 401);
    try { return c.json(await svc.marcar(u, svc.marcacaoSchema.parse(await c.req.json()))); } catch (e) { const { status, body } = falha(e); return c.json(body, status); }
  })
  .post("/configuracao-inicial/dispensar", async (c) => {
    const u = getUsuario(c);
    if (!u) return c.json({ error: "não autenticado" }, 401);
    if (!svc.podeConfigurar(u)) return c.json({ error: "sem permissão" }, 403);
    await svc.dispensar(u);
    return c.body(null, 204);
  });

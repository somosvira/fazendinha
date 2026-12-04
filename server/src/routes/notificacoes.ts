// Notificações no celular: o app inscreve o aparelho e escolhe os avisos.
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { getUsuario } from "../middleware/permissao.js";
import * as svc from "../services/notificacoes/inscricoes.js";

export const notificacoesRouter = new Hono()
  .use("/notificacoes", async (c, next) => (getUsuario(c) ? next() : c.json({ error: "não autenticado" }, 401)))
  .use("/notificacoes/*", async (c, next) => (getUsuario(c) ? next() : c.json({ error: "não autenticado" }, 401)))
  .get("/notificacoes", async (c) => c.json(await svc.situacao(getUsuario(c)!.id)))
  .post("/notificacoes/inscricoes", zValidator("json", svc.inscricaoSchema), async (c) =>
    c.json(await svc.inscrever(getUsuario(c)!.id, c.req.valid("json"), c.req.header("user-agent"))))
  .delete("/notificacoes/inscricoes", zValidator("json", svc.remocaoInscricaoSchema), async (c) =>
    c.json(await svc.desinscrever(getUsuario(c)!.id, c.req.valid("json").endpoint)))
  .put("/notificacoes/preferencias", zValidator("json", svc.preferenciasSchema), async (c) =>
    c.json(await svc.salvarPreferencias(getUsuario(c)!.id, c.req.valid("json").desligadas)))
  .post("/notificacoes/teste", async (c) => {
    const enviados = await svc.enviarTeste(getUsuario(c)!.id);
    if (enviados == null) return c.json({ error: "Notificações desligadas neste ambiente" }, 503);
    return c.json({ enviados });
  });

// Entrypoint Node (`@hono/node-server`) — desenvolvimento local.
// O app Hono (rotas/middlewares) vive em app.ts, compartilhado com worker.ts
// (entrypoint Cloudflare Worker), pra não duplicar o roteamento entre os dois.
//
// Os bootstraps de dono/propriedade são scripts manuais em server/src/scripts/.
// O deploy usa worker.ts; iniciar este servidor local não executa bootstraps.
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { env } from "./env.js";
import { processarNotificacoes } from "./services/notificacoes/vigia.js";

serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  console.log(`API Rio Novo rodando em http://localhost:${port}`);
});

// Em produção o vigia das notificações roda no cron do Worker; aqui, a cada minuto.
if (env.NOTIFICACOES_PUSH_ENABLED && env.NODE_ENV !== "test") {
  setInterval(() => {
    processarNotificacoes()
      .then((r) => { if (r.avisos > 0) console.info("[notificacoes]", r); })
      .catch((erro) => console.error("[notificacoes] falha no vigia", erro instanceof Error ? erro.message : erro));
  }, 60_000);
}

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
import { processarRecorrenciaFolha } from "./services/financeiro/folha-recorrencia.js";

serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  console.log(`API Rio Novo rodando em http://localhost:${port}`);
});

if (env.NODE_ENV !== "test") {
  let emExecucao = false;
  const processarFolha = async () => {
    if (emExecucao) return;
    emExecucao = true;
    try {
      const resumo = await processarRecorrenciaFolha();
      if (resumo.competencias || resumo.falhas) console.info("[folha/recorrencia]", resumo);
    } catch (erro) {
      console.error("[folha/recorrencia] falha na rodada", erro instanceof Error ? erro.name : "Erro");
    } finally {
      emExecucao = false;
    }
  };
  void processarFolha();
  setInterval(() => { void processarFolha(); }, 60_000).unref();
}

// Em produção o vigia das notificações roda no cron do Worker; aqui, a cada minuto.
if (env.NOTIFICACOES_PUSH_ENABLED && env.NODE_ENV !== "test") {
  setInterval(() => {
    processarNotificacoes()
      .then((r) => { if (r.avisos > 0) console.info("[notificacoes]", r); })
      .catch((erro) => console.error("[notificacoes] falha no vigia", erro instanceof Error ? erro.message : erro));
  }, 60_000);
}

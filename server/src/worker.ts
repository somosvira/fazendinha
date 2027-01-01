import "./lib/decimal-polyfill.js";
import { avaliarAlertasReprodutivos } from "./services/pecuaria/reproducao/alertas/avaliador.js";
import "./lib/dom-parser-polyfill.js";
import { app } from "./app.js";
import { criarPrismaClient, comPrismaPorRequisicao } from "./db.js";
import { processarNotificacoes } from "./services/notificacoes/vigia.js";
import { env } from "./env.js";
import { isCloudflareWorkers } from "./lib/runtime.js";
import { avaliarAlertasTemporais } from "./services/pecuaria/sanidade/alertas/avaliador.js";
import { processarPendentes } from "./services/pecuaria/nutricao/mensal.js";
import { processarRecorrenciaFolha } from "./services/financeiro/folha-recorrencia.js";

import { processarRadarDiario } from "./services/assistente/radar/servico.js";
import { apurarMetasAutomaticas } from "./services/assistente/metas/servico.js";
import { processarAutomacoes } from "./services/pecuaria/protocolos/automacao.js";

import { sincronizarPrograma } from "./services/pecuaria/leiloes/sincronizacao.js";

import { sincronizarAmostraErural } from "./services/pecuaria/leiloes/erural.js";


// O Prisma guarda a promessa de carga do compilador WASM por isolate. Se a
// primeira requisição for cancelada durante o import, as próximas podem
// herdar a rejeição antes mesmo de ler a sessão. Inicialize fora de fetch.
// No adapter Neon, $connect monta o pool local sem realizar consulta nem I/O.
// Apenas o compilador é reutilizado. Cada requisição continua com seu cliente.
if (isCloudflareWorkers()) {
  const inicial = criarPrismaClient();
  try {
    await inicial.$connect();
  } finally {
    await inicial.$disconnect();
  }
}

export default {
  fetch: app.fetch.bind(app),
  async scheduled(controller: { scheduledTime: number; cron?: string }) {
    if (env.REPRODUCAO_AUTOMACAO_ENABLED) {
      try { await comPrismaPorRequisicao(() => processarAutomacoes(new Date(controller.scheduledTime))); }
      catch (erro) { console.error("[reproducao/automacao] Falha ao processar fila", erro instanceof Error ? erro.name : "Erro"); }
    }
    if (env.NOTIFICACOES_PUSH_ENABLED) {
      try {
        const r = await comPrismaPorRequisicao(() => processarNotificacoes(new Date(controller.scheduledTime)));
        if (r.avisos > 0) console.info("[notificacoes]", r);
      } catch (erro) { console.error("[notificacoes] falha no vigia", erro instanceof Error ? erro.name : "Erro"); }
    }
    // Manter rotinas existentes a cada 15 minutos.
    if (controller.cron && Math.floor(controller.scheduledTime / 60_000) % 15 !== 0) return;
    const agora = new Date(controller.scheduledTime);
    const [hora, minuto] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(agora).split(":").map(Number);
    // Folha e Radar mudam uma vez por dia: rodam às 7h e repetem às 7h15 para cobrir uma falha.
    // Cada consulta mantém o banco do Neon ligado (e cobrado) por mais 5 minutos.
    const rodadaDaManha = !controller.cron || (hora === 7 && minuto < 30);
    if (rodadaDaManha) {
      try {
        const resumo = await comPrismaPorRequisicao(() => processarRecorrenciaFolha(agora));
        if (resumo.competencias || resumo.falhas) console.info("[folha/recorrencia]", resumo);
      } catch (erro) {
        console.error("[folha/recorrencia] falha na rodada", erro instanceof Error ? erro.name : "Erro");
      }
    }
    if (env.LEILOES_ERURAL_ENABLED && new Date(controller.scheduledTime).getUTCMinutes() === 0) {
      try { await comPrismaPorRequisicao(() => sincronizarAmostraErural(new Date(controller.scheduledTime))); }
      catch (erro) { console.error("[leiloes/erural]", erro instanceof Error ? erro.message : "Erro"); }
    }
    if (env.LEILOES_PROGRAMA_ENABLED) {
      try {
        console.info("[leiloes/programa]", await comPrismaPorRequisicao(() => sincronizarPrograma(new Date(controller.scheduledTime))));
      } catch (erro) {
        console.error("[leiloes/programa] falha de sincronização", erro instanceof Error ? erro.name : "Erro");
      }
    }
    if (env.ALERTAS_CRON_ENABLED) {
      const db = criarPrismaClient();
      try { await avaliarAlertasTemporais(db, new Date(controller.scheduledTime)); await avaliarAlertasReprodutivos(db, new Date(controller.scheduledTime)); }
      finally { await db.$disconnect(); }
    }
    if (rodadaDaManha && env.ASSISTENTE_CONSULTA_ENABLED) {
      try { await comPrismaPorRequisicao(() => processarRadarDiario(agora)); }
      catch { console.error("[assistente/radar] processamento diário indisponível"); }
    }
    // Uma rodada por dia, às 6h de Brasília: o cron de 15 minutos só entra no primeiro quarto de hora.
    if (hora === 6 && minuto < 15) {
      try { console.info("[metas/apuracao]", await comPrismaPorRequisicao(() => apurarMetasAutomaticas(null, agora))); }
      catch { console.error("[metas/apuracao] apuração automática indisponível"); }
    }
    if (env.NUTRICAO_MENSAL_ENABLED && env.NUTRICAO_AUTOMACAO_ENABLED) {
      const resultado = await comPrismaPorRequisicao(() => processarPendentes());
      console.info("[nutricao/processamento]", resultado);
    }
  },
};

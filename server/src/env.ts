import { z } from "zod";

const appBaseUrlSchema = z.string().trim().transform((valor, ctx) => {
  if (!valor) return "";
  const candidato = /^https?:\/\//i.test(valor) ? valor : `https://${valor}`;
  try {
    const url = new URL(candidato);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("protocolo inválido");
    return url.toString().replace(/\/$/, "");
  } catch {
    ctx.addIssue({ code: "custom", message: "APP_BASE_URL deve ser uma URL ou host válido" });
    return z.NEVER;
  }
});

const envSchema = z
  .object({
    DATABASE_URL: z.string().url("DATABASE_URL ausente ou inválida — copie de server/.env.example"),
    REPRODUCAO_AUTOMACAO_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
    ALERTAS_CRON_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
    PORT: z.coerce.number().int().positive().default(41873),
    JWT_SECRET: z.string().min(8).default("dev-secret-trocar-em-producao"),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    // Lista separada por vírgula de origens permitidas (domínio público do app).
    // Vazio = libera tudo (útil em dev). Em prod sempre setar.
    CORS_ORIGIN: z.string().optional(),

    // Auth mínima para a fase de teste com o dono. Se setado, todas as rotas
    // (exceto /api/health e /api/whatsapp/*) exigem `Authorization: Bearer <token>`.
    // Se vazio (dev local), o middleware libera acesso. Não é sistema de usuários —
    // é uma senha compartilhada de porta de entrada. Trocar por auth real (JWT/OAuth)
    // quando escalar além do piloto. Mínimo 16 chars para evitar brute force trivial.
    SHARED_ACCESS_TOKEN: z.string().min(16).optional(),

    NUTRICAO_MENSAL_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
    LEILOES_PROGRAMA_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
    LEILOES_ERURAL_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
    NUTRICAO_AUTOMACAO_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),

    // --- OpenAI (provider único do app) ---
    // Interpretação das perguntas do assistente de consulta. Sem a chave,
    // consultas rápidas e guias seguem reais; pergunta livre fica indisponível.
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().trim().min(1).default("gpt-5-nano"),
    /** Assistente do app do celular: busca os dados, faz contas e escreve a resposta. */
    OPENAI_APP_MODEL: z.string().trim().min(1).default("gpt-5-mini"),
    /** Busca na internet da IA do app (ferramenta web_search da OpenAI, cobrada por busca). */
    // Conexão só-leitura da consulta livre da IA (papel terrano_ia). Ausente = sem consulta livre.
    DATABASE_IA_URL: z.string().url().optional(),
    OPENAI_APP_BUSCA_WEB: z.enum(["true", "false"]).default("true").transform(v => v === "true"),
    OPENAI_TRANSCRIBE_MODEL: z.string().trim().min(1).default("gpt-4o-mini-transcribe"),
    OPENAI_SPEECH_MODEL: z.literal("gpt-4o-mini-tts").default("gpt-4o-mini-tts"),
    // Novo chat de leitura. Não reativa o bot/WhatsApp suspensos.
    ASSISTENTE_CONSULTA_ENABLED: z.enum(["true", "false"]).default("true").transform(v => v === "true"),

    // Canal WhatsApp via Meta Cloud API. Todos necessários para o webhook funcionar.
    WHATSAPP_VERIFY_TOKEN: z.string().optional(), // string arbitrária p/ GET de verificação
    WHATSAPP_ACCESS_TOKEN: z.string().optional(), // token permanente da Meta
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional(), // ID do número que envia
    WHATSAPP_APP_SECRET: z.string().optional(), // p/ validar X-Hub-Signature-256

    // Dashboard — quantos meses COMPLETOS entram na média da "queima mensal"
    // (fôlego/ruptura de caixa). Default 6.
    DASHBOARD_MESES_QUEIMA: z.coerce.number().int().positive().default(6),

    // Storage único de documentos: Cloudflare R2 em dev, CI e produção.
    R2_ACCOUNT_ID: z.string().min(1, "R2_ACCOUNT_ID ausente"),
    R2_ACCESS_KEY_ID: z.string().min(1, "R2_ACCESS_KEY_ID ausente"),
    R2_SECRET_ACCESS_KEY: z.string().min(1, "R2_SECRET_ACCESS_KEY ausente"),
    R2_BUCKET_NOTAS: z.string().min(1, "R2_BUCKET_NOTAS ausente"),
    // Prefixo lógico para separar os ambientes no mesmo bucket.
    // Deve ser declarado explicitamente: não há namespace padrão.
    STORAGE_NAMESPACE: z.enum(["dev", "staging", "prod", "test"], {
      message: "STORAGE_NAMESPACE deve ser dev, staging, prod ou test",
    }),

    // --- Contas / login (Fatia auth) ---
    // Se setado e a tabela Usuario estiver vazia, o boot cria o dono com este
    // e-mail (status PENDENTE) e loga um link de definir-senha uma vez.
    AUTH_BOOTSTRAP_EMAIL: z.string().email().optional(),
    AUTH_BOOTSTRAP_NOME: z.string().default("Proprietário"),
    // Base para links de convite/reset. Host sem esquema recebe https://.
    // Vazio → link relativo "/invite/<token>" (o dono prefixa o domínio).
    APP_BASE_URL: appBaseUrlSchema.default(""),
    // Validade da sessão em dias (sliding).
    AUTH_SESSAO_DIAS: z.coerce.number().int().positive().default(30),
    // Recuperação pública: Resend em produção; log é restrito a dev/teste.
    AUTH_EMAIL_PROVIDER: z.enum(["resend", "log"]).optional(),
    AUTH_EMAIL_FROM: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    AUTH_RESET_RATE_WINDOW_MINUTES: z.coerce.number().int().positive().default(15),
    AUTH_RESET_MAX_PER_EMAIL: z.coerce.number().int().positive().default(3),
    AUTH_RESET_MAX_PER_IP: z.coerce.number().int().positive().default(10),

    // --- Notificações no celular (Web Push do app instalado) ---
    // O vigia roda no cron de cada minuto. Gere o par com `pnpm notificacoes:chaves`.
    NOTIFICACOES_PUSH_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
    VAPID_PUBLIC_KEY: z.string().trim().optional(),
    VAPID_PRIVATE_KEY: z.string().trim().optional(),
    // Contato do remetente (mailto: ou https:). Vazio usa APP_BASE_URL quando for https.
    VAPID_SUBJECT: z.string().trim().regex(/^(mailto:|https:\/\/)/, "VAPID_SUBJECT deve começar com mailto: ou https://").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.AUTH_EMAIL_PROVIDER === "resend") {
      if (!v.RESEND_API_KEY)
        ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "obrigatório quando AUTH_EMAIL_PROVIDER=resend" });
      if (!v.AUTH_EMAIL_FROM)
        ctx.addIssue({ code: "custom", path: ["AUTH_EMAIL_FROM"], message: "obrigatório quando AUTH_EMAIL_PROVIDER=resend" });
      if (!v.APP_BASE_URL)
        ctx.addIssue({ code: "custom", path: ["APP_BASE_URL"], message: "obrigatório quando AUTH_EMAIL_PROVIDER=resend" });
    }
    if (v.NOTIFICACOES_PUSH_ENABLED && (!v.VAPID_PUBLIC_KEY || !v.VAPID_PRIVATE_KEY))
      ctx.addIssue({ code: "custom", path: ["VAPID_PRIVATE_KEY"], message: "VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY são obrigatórias quando NOTIFICACOES_PUSH_ENABLED=true" });
    if (v.NODE_ENV === "production" && v.AUTH_EMAIL_PROVIDER === "log") {
      ctx.addIssue({ code: "custom", path: ["AUTH_EMAIL_PROVIDER"], message: "log não pode ser usado em produção" });
    }
  });

// Exportado pra /api/health revalidar sem duplicar o schema (server/src/routes/health.ts).
export { envSchema };

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("[env] configuração inválida:");
  console.error(parsed.error.flatten().fieldErrors);
  // `throw`, não `process.exit(1)`: dentro de um Cloudflare Worker essa API
  // não existe/não faz sentido (não há processo de SO pra terminar) — um throw
  // no module-load falha o boot igual, em Node e em Worker, sem depender de
  // uma API específica de runtime.
  throw new Error("[env] configuração inválida — ver console.error acima");
}

export const env = parsed.data;

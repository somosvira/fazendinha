/**
 * Suspende bot/WhatsApp legados. O canal novo /api/assistente tem configuração
 * e autorização próprias; esta chave não deve liberá-lo nem reativar o legado.
 */
export const ASSISTENTE_ATIVO = false;

export function rotaDoAssistente(pathname: string) {
  return /^\/api\/(?:bot(?:\/|$)|whatsapp(?:\/|$))/.test(pathname);
}

// Suspensão temporária do acesso à IA Terrano, Radar e Metas em todos os perfis.
// Manter em sincronia com a mesma chave no outro pacote.
export const ACESSO_IA_METAS_ATIVO = false;

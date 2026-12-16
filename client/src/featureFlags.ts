/**
 * Mantém a tela de IA legada suspensa. O novo AssistenteConsulta tem canal
 * próprio e não depende desta chave. Não reativar os fluxos legados por aqui.
 */
export const ASSISTENTE_ATIVO = false;

// Suspensão temporária do acesso à IA Terrano, Radar e Metas em todos os perfis.
// Manter em sincronia com a mesma chave no outro pacote.
export const ACESSO_IA_METAS_ATIVO = false;

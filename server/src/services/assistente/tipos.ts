import type { FunctionTool } from "openai/resources/responses/responses";
import type { UsuarioContexto } from "../auth/sessao.js";

export type ModoResposta =
  | "dados"
  | "ajuda"
  | "fora_escopo"
  | "esclarecimento"
  | "acesso_negado"
  | "proposta";
export interface FonteAssistente {
  titulo: string;
  url: string;
  periodo?: { inicio: string; fim: string };
}
/** Leitura estruturada de uma consulta; `resposta` continua como texto para voz, cópia e modelo. */
export interface DadosResposta {
  titulo: string;
  contexto: string;
  numeros: { rotulo: string; valor: string; detalhe?: string; destaque?: boolean }[];
  leitura?: string;
  tabela?: {
    colunas: { titulo: string; valor?: boolean }[];
    linhas: { celulas: string[]; atraso?: boolean }[];
    nota?: string;
  };
}
export interface RespostaAssistente {
  dados?: DadosResposta;
  proposta?: PropostaPesagem;
  modo: ModoResposta;
  resposta: string;
  fontes: FonteAssistente[];
  consultadoEm: string;
  escopo: { propriedadeId: number | null; nome: string };
}
// Identidade e sítio são resolvidos pelo servidor, nunca por argumentos da IA.
/** "app": o app do celular, que só responde sobre Financeiro e Estoque. */
export type CanalAssistente = "completo" | "app";
export const canalDe = (ctx: Pick<ContextoAssistente, "canal">): CanalAssistente => ctx.canal ?? "completo";
export interface ContextoAssistente {
  /** Recorte do canal: só restringe, nunca concede acesso. */
  canal?: "app";
  modo?: "consultar" | "editar";
  usuario: UsuarioContexto;
  propriedadeId: number | null;
  nomeEscopo: string;
  agora: Date;
}
export interface PropostaPesagem {
  token: string;
  animal: string;
  data: string;
  pesoKg: number;
  tipo: string;
  origem: string;
  precisao: string;
  anterior?: { data: string; pesoKg: number };
}
export interface ConteudoAssistente {
  sitiosSaldoBancario?: number[];
  dados?: DadosResposta;
  proposta?: PropostaPesagem;
  modo: ModoResposta;
  resposta: string;
  fontes: FonteAssistente[];
}
export interface FerramentaAssistente {
  dominio: "financeiro" | "ajuda" | "sistema" | "estoque" | "rebanho";
  spec: FunctionTool;
  permitida: (ctx: ContextoAssistente) => boolean;
  /** Canais em que a ferramenta existe. Ausente = só o assistente completo. */
  canais?: readonly CanalAssistente[];
  executar: (
    args: unknown,
    ctx: ContextoAssistente,
  ) => Promise<ConteudoAssistente>;
}
export class AssistenteError extends Error {
  constructor(
    public code:
      | "CONFLITO"
      | "DESABILITADO"
      | "NAO_CONFIGURADO"
      | "VALIDACAO"
      | "INDISPONIVEL",
    mensagem: string,
  ) {
    super(mensagem);
  }
}
export function apresentar(
  conteudo: ConteudoAssistente,
  ctx: ContextoAssistente,
): RespostaAssistente {
  return {
    ...conteudo,
    consultadoEm: ctx.agora.toISOString(),
    escopo: { propriedadeId: ctx.propriedadeId, nome: ctx.nomeEscopo },
  };
}

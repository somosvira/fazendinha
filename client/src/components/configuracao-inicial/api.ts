// Configuração inicial (#412): status por eixo, marcações e dispensa do assistente.
import { getUsuario } from "../../lib/auth";
import { comPropriedade } from "../../propriedadeScope";

export type EixoId = "sitios" | "financeiro" | "rebanho" | "genetica" | "leite" | "reproducao" | "sanidade" | "nutricao";
export type SituacaoItem = "configurado" | "conferido" | "conferir" | "pendente" | "nao_se_aplica" | "opcional";
export type ItemStatus = { id: string; essencial: boolean; situacao: SituacaoItem; detalhe?: string; conferidoEm?: string; conferidoPor?: string | null };
export type EscopoStatus = { sitio: { id: number; nome: string } | null; naoSeAplica: boolean; itens: ItemStatus[]; concluido: boolean };
export type EixoStatus = { id: EixoId; porSitio: boolean; podeNaoSeAplicar: boolean; escopos: EscopoStatus[]; concluido: boolean };
export type StatusConfiguracaoInicial = { podeConfigurar: boolean; dispensado: boolean; eixos: EixoStatus[]; concluidos: number; total: number; pendente: boolean };
export type Marcacao = { tipo: "CONFERIDO" | "NAO_SE_APLICA"; item: string; propriedadeId: number | null; marcado: boolean };

async function pedir<T>(url: string, init: RequestInit = {}): Promise<T> {
  const resposta = await fetch(url, { ...init, headers: comPropriedade({ ...(init.body ? { "Content-Type": "application/json" } : {}) }) });
  if (resposta.status === 204) return undefined as T;
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(corpo.error ?? `Erro HTTP ${resposta.status}`);
  return corpo as T;
}

export const consultarConfiguracaoInicial = () => pedir<StatusConfiguracaoInicial>("/api/configuracao-inicial");
export const marcarConfiguracaoInicial = (m: Marcacao) => pedir<StatusConfiguracaoInicial>("/api/configuracao-inicial/marcacoes", { method: "POST", body: JSON.stringify(m) });
export const dispensarConfiguracaoInicial = () => pedir<void>("/api/configuracao-inicial/dispensar", { method: "POST" });

/** Status compartilhado entre a página, o banner e as tags da Central: uma consulta por carregamento, renovada ao voltar ao assistente. */
let usuarioCache: number | undefined;
let cache: Promise<StatusConfiguracaoInicial> | null = null;
const ouvintes = new Set<(s: StatusConfiguracaoInicial) => void>();
export function statusConfiguracaoInicial(recarregar = false) {
  const atual = getUsuario()?.id;
  if (recarregar || !cache || atual !== usuarioCache) {
    usuarioCache = atual;
    const consulta = consultarConfiguracaoInicial().then((s) => {
      if (cache === consulta && atual === getUsuario()?.id) ouvintes.forEach((f) => f(s));
      return s;
    }).catch((e) => { if (cache === consulta) cache = null; throw e; });
    cache = consulta;
  }
  return cache;
}
export function publicarStatus(s: StatusConfiguracaoInicial) { usuarioCache = getUsuario()?.id; cache = Promise.resolve(s); ouvintes.forEach((f) => f(s)); }
export function ouvirStatus(f: (s: StatusConfiguracaoInicial) => void) { ouvintes.add(f); return () => { ouvintes.delete(f); }; }
/** Só para testes. */
export function esquecerStatusConfiguracaoInicial() { cache = null; ouvintes.clear(); }

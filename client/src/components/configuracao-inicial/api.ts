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

// O recorte depende do perfil, inclusive quando o mesmo usuário perde acesso
// a um eixo. O último acesso é atualizado a cada requisição e não muda o recorte.
function perfilAtual() {
  const u = getUsuario();
  return u && JSON.stringify([u.id, u.dono, u.areas, u.abas, u.flags]);
}

async function pedir<T>(url: string, init: RequestInit = {}): Promise<T> {
  const perfil = perfilAtual();
  const resposta = await fetch(url, { ...init, headers: comPropriedade({ ...(init.body ? { "Content-Type": "application/json" } : {}) }) });
  const corpo = resposta.status === 204 ? undefined : await resposta.json().catch(() => null);
  if (perfil !== perfilAtual()) throw new Error("O perfil mudou. Reabra a configuração inicial.");
  if (!resposta.ok) throw new Error(corpo?.error ?? `Erro HTTP ${resposta.status}`);
  if (corpo === null || (corpo === undefined && url !== "/api/configuracao-inicial/dispensar"))
    throw new Error("A resposta do servidor está incompleta. Tente novamente.");
  return corpo as T;
}

export const consultarConfiguracaoInicial = () => pedir<StatusConfiguracaoInicial>("/api/configuracao-inicial");
export const marcarConfiguracaoInicial = (m: Marcacao) => pedir<StatusConfiguracaoInicial>("/api/configuracao-inicial/marcacoes", { method: "POST", body: JSON.stringify(m) });
export const dispensarConfiguracaoInicial = () => pedir<void>("/api/configuracao-inicial/dispensar", { method: "POST" });

/** Status compartilhado entre a página, o banner e as tags da Central: uma consulta por carregamento, renovada ao voltar ao assistente. */
let perfilCache: string | null = null;
let cache: Promise<StatusConfiguracaoInicial> | null = null;
let carregando = false;
const ouvintes = new Set<(s: StatusConfiguracaoInicial) => void>();
export function statusConfiguracaoInicial(recarregar = false) {
  const atual = perfilAtual();
  if (!cache || atual !== perfilCache || (recarregar && !carregando)) {
    perfilCache = atual;
    carregando = true;
    const consulta: Promise<StatusConfiguracaoInicial> = consultarConfiguracaoInicial().then((s) => {
      // Uma marcação pode terminar antes da leitura que já estava em voo.
      if (cache !== consulta && cache && atual === perfilCache) return cache;
      if (cache === consulta && atual === perfilAtual()) ouvintes.forEach((f) => f(s));
      return s;
    }).catch((e) => {
      if (cache === consulta) {
        cache = null;
        carregando = false;
      }
      throw e;
    }).finally(() => { if (cache === consulta) carregando = false; });
    cache = consulta;
  }
  return cache;
}
export function publicarStatus(s: StatusConfiguracaoInicial) {
  perfilCache = perfilAtual();
  carregando = false;
  cache = Promise.resolve(s);
  ouvintes.forEach((f) => f(s));
}
export function ouvirStatus(f: (s: StatusConfiguracaoInicial) => void) { ouvintes.add(f); return () => { ouvintes.delete(f); }; }
/** Só para testes. */
export function esquecerStatusConfiguracaoInicial() { cache = null; carregando = false; ouvintes.clear(); }

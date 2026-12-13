/* Sítio ativo (multi-propriedade) — fonte ÚNICA de verdade, compartilhada por
 * todas as camadas de fetch do app (rebanho, financeiro/dashboard, gastos).
 *
 * Vai como header `X-Propriedade-Id` em toda request; `null` = consolidado (sem
 * filtro) / fazenda de 1 sítio (o backend resolve a principal invisivelmente).
 * O seletor do shell (App) grava aqui via setPropriedadeAtiva; cada `req`/`fetch`
 * lê no momento da chamada. Módulo-global proposital: o valor precisa atravessar
 * módulos que não compartilham árvore React.
 *
 * `comPropriedade` também compõe o header `Authorization` do lib/auth (piloto):
 * um único helper cuida do envelope padrão de toda request pra API. */

import { comAuth, getUsuario } from "./lib/auth";

let _propriedadeAtiva: number | null = null;
let _usuarioAtivo: number | null | undefined;
const chaveEscopo = (usuarioId: number) => `terrano:sitio-ativo:${usuarioId}`;

// Preferência por usuário: a aba guarda a própria escolha (sessionStorage) e a última
// escolha vale para abas novas e para o app reaberto (localStorage). O servidor continua
// validando o escopo. Não guarda credenciais nem compartilha a escolha com outras contas.
function idValido(raw: string | null): number | null {
  if (raw == null || raw === "") return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}
function ler(armazenamento: () => Storage, chave: string): string | null | undefined {
  try { return armazenamento().getItem(chave); } catch { return undefined; }
}
function restaurarEscopo(): void {
  const usuarioId = getUsuario()?.id ?? null;
  if (_usuarioAtivo === usuarioId) return;
  _usuarioAtivo = usuarioId;
  _propriedadeAtiva = null;
  if (usuarioId == null) return;
  const daAba = ler(() => sessionStorage, chaveEscopo(usuarioId));
  // "0" na aba registra uma escolha explícita de Todos os sítios nesta aba.
  if (daAba === "0") return;
  _propriedadeAtiva = idValido(daAba ?? null) ?? idValido(ler(() => localStorage, chaveEscopo(usuarioId)) ?? null);
}

export const setPropriedadeAtiva = (id: number | null) => {
  restaurarEscopo();
  _propriedadeAtiva = id;
  if (_usuarioAtivo == null) return;
  const chave = chaveEscopo(_usuarioAtivo);
  for (const armazenamento of [() => sessionStorage, () => localStorage]) {
    try {
      const destino = armazenamento();
      if (id != null) destino.setItem(chave, String(id));
      else if (destino === sessionStorage) destino.setItem(chave, "0");
      else destino.removeItem(chave);
    } catch {
      // Conserva a seleção em memória nesta navegação.
    }
  }
};
export const getPropriedadeAtiva = (): number | null => {
  restaurarEscopo();
  return _propriedadeAtiva;
};

// Injeta o header de escopo num objeto de headers, sem mutar o original. Com
// escopo consolidado (null) devolve os headers como estão — fazenda de 1 sítio
// nunca envia o header, mantendo retrocompat total das rotas.
export function comPropriedade(
  headers: Record<string, string> = {},
): Record<string, string> {
  const base = comAuth(headers);
  const propriedadeAtiva = getPropriedadeAtiva();
  return propriedadeAtiva != null
    ? { ...base, "X-Propriedade-Id": String(propriedadeAtiva) }
    : base;
}

/** Pedido de troca vindo de qualquer tela (ex.: aviso "Escolha um sítio"); o shell aplica. */
export const EVENTO_PEDIR_SITIO = "terrano:pedir-sitio";
export function pedirTrocaSitio(id: number | null): void {
  window.dispatchEvent(new CustomEvent<number | null>(EVENTO_PEDIR_SITIO, { detail: id }));
}
/** Avisado pelo shell depois que o sítio ativo mudou (detail = novo sítio ou null). */
export const EVENTO_SITIO_TROCADO = "terrano:sitio-trocado";

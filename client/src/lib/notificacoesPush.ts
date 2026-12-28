/* Notificações no celular (Web Push). O app instalado inscreve o aparelho; o
 * servidor avisa lançamentos, movimentações e produtos acabando.
 * No iPhone só funciona no app instalado pela Tela de Início (iOS 16.4+). */

import { comAuth } from "./auth";
import { mensagemErroHttp } from "./erroHttp";
import { navegarPara } from "../router";

export type TipoNotificacao = "financeiro" | "estoque" | "estoqueMinimo";
export type SituacaoNotificacoes = {
  disponivel: boolean;
  chavePublica: string | null;
  aparelhos: number;
  tipos: { id: TipoNotificacao; rotulo: string; ligado: boolean }[];
};
/** O que o aparelho permite: `instalar` = iPhone no Safari, fora do app instalado. */
export type SuportePush = "ok" | "instalar" | "sem-suporte";

const SW = "/sw.js";

async function api<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const resposta = await fetch(`/api${caminho}`, {
    ...init,
    headers: comAuth(init.body ? { "content-type": "application/json" } : {}),
  });
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new Error((corpo && typeof corpo.error === "string" && corpo.error) || mensagemErroHttp(resposta.status));
  }
  return resposta.json() as Promise<T>;
}

function emAppInstalado(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function suportePush(): SuportePush {
  const temApis = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (temApis) return "ok";
  return /iPhone|iPad|iPod/.test(navigator.userAgent) && !emAppInstalado() ? "instalar" : "sem-suporte";
}

export function permissaoAtual(): NotificationPermission | null {
  return "Notification" in window ? Notification.permission : null;
}

function chaveAplicacao(base64url: string): Uint8Array {
  const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

let registroPronto: ServiceWorkerRegistration | null = null;

async function registro(): Promise<ServiceWorkerRegistration> {
  const reg = (await navigator.serviceWorker.getRegistration(SW)) ?? await navigator.serviceWorker.register(SW);
  registroPronto = reg;
  return reg;
}

/** Deixa o service worker registrado antes do toque em "Ligar": o iPhone só aceita a inscrição dentro do toque. */
export async function prepararAparelho(): Promise<void> {
  if (suportePush() === "ok") await registro();
}

async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (suportePush() !== "ok") return null;
  const reg = await navigator.serviceWorker.getRegistration(SW);
  return reg ? reg.pushManager.getSubscription() : null;
}

async function enviarInscricao(inscricao: PushSubscription): Promise<SituacaoNotificacoes> {
  return api("/notificacoes/inscricoes", { method: "POST", body: JSON.stringify(inscricao.toJSON()) });
}

export const obterSituacao = () => api<SituacaoNotificacoes>("/notificacoes");
export const salvarPreferencias = (desligadas: TipoNotificacao[]) =>
  api<SituacaoNotificacoes>("/notificacoes/preferencias", { method: "PUT", body: JSON.stringify({ desligadas }) });
export const enviarTeste = () => api<{ enviados: number }>("/notificacoes/teste", { method: "POST" });

/* Caixa do sininho: os avisos dos últimos dias e quantos ainda não foram vistos. */
export type ItemCaixaNotificacoes = { id: string; titulo: string; corpo: string; url: string | null; createdAt: string; lida: boolean };
export type CaixaNotificacoes = { novas: number; itens: ItemCaixaNotificacoes[] };
/** Disparado quando chega um aviso com o app aberto: o sininho recarrega o número. */
export const EVENTO_CAIXA = "terrano:caixa-notificacoes";
export const obterNumeroNovas = () => api<{ novas: number }>("/notificacoes/caixa?resumo=1", { cache: "no-store" });
export const obterCaixa = () => api<CaixaNotificacoes>("/notificacoes/caixa", { cache: "no-store" });
export const marcarCaixaLida = (ate: string) =>
  api<{ marcadas: number }>(`/notificacoes/caixa/lidas?ate=${encodeURIComponent(ate)}`, { method: "POST" });

export async function aparelhoInscrito(): Promise<boolean> {
  return (await inscricaoAtual()) != null && permissaoAtual() === "granted";
}

/** Precisa vir de um toque do usuário: o iPhone só pede a permissão assim. */
export async function ativarNesteAparelho(chavePublica: string): Promise<SituacaoNotificacoes> {
  // `subscribe` precisa ser a primeira espera do toque: ele mesmo pede a permissão.
  // Antes dele, qualquer outra espera faz o iPhone tratar o pedido como fora do toque e negar.
  const reg = registroPronto ?? await registro();
  let inscricao: PushSubscription;
  try {
    inscricao = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveAplicacao(chavePublica) as BufferSource });
  } catch (erro) {
    throw new Error(permissaoAtual() === "denied"
      ? "As notificações estão bloqueadas nos Ajustes do aparelho."
      : "Não foi possível ligar as notificações. Toque de novo em Ligar.", { cause: erro });
  }
  return enviarInscricao(inscricao);
}

export async function desativarNesteAparelho(): Promise<SituacaoNotificacoes> {
  const inscricao = await inscricaoAtual();
  if (inscricao) {
    await api("/notificacoes/inscricoes", { method: "DELETE", body: JSON.stringify({ endpoint: inscricao.endpoint }) }).catch(() => undefined);
    await inscricao.unsubscribe();
  }
  return obterSituacao();
}

/** Ao sair da conta, o aparelho deixa de receber os avisos dela (a inscrição do navegador fica para o próximo login). */
export async function desvincularAoSair(): Promise<void> {
  const inscricao = await inscricaoAtual().catch(() => null);
  if (inscricao) await api("/notificacoes/inscricoes", { method: "DELETE", body: JSON.stringify({ endpoint: inscricao.endpoint }) }).catch(() => undefined);
}

/**
 * No início da sessão do app: registra o service worker, reenvia a inscrição
 * já aceita (ela pode ter sido trocada pelo aparelho ou desvinculada no logout)
 * e abre a tela do aviso tocado com o app já aberto.
 */
export function iniciarNotificacoes(): () => void {
  if (suportePush() !== "ok") return () => undefined;
  const aoMensagem = (evento: MessageEvent) => {
    const dados = evento.data as { tipo?: string; url?: string } | null;
    if (dados?.tipo === "terrano:abrir" && typeof dados.url === "string" && dados.url.startsWith("/")) navegarPara(dados.url);
    if (dados?.tipo === "terrano:nova-notificacao") window.dispatchEvent(new Event(EVENTO_CAIXA));
  };
  navigator.serviceWorker.addEventListener("message", aoMensagem);
  void (async () => {
    try {
      await registro();
      const inscricao = await inscricaoAtual();
      if (inscricao && permissaoAtual() === "granted") await enviarInscricao(inscricao);
    } catch {
      /* sem notificações neste aparelho: o app segue normal */
    }
  })();
  return () => navigator.serviceWorker.removeEventListener("message", aoMensagem);
}

/* Modo app — o mesmo sistema instalado no celular (PWA), recortado para
 * Financeiro e Estoque.
 *
 * O app instalado abre em `/app` (start_url do manifesto). Essa entrada liga o
 * modo na aba e segue para o Financeiro. Depois disso o modo vale enquanto a
 * janela estiver aberta como app (display-mode standalone) ou enquanto durar a
 * sessão da aba que entrou por `/app` (instalação e teste no navegador).
 *
 * O recorte é da navegação: o servidor continua aplicando as permissões do
 * usuário em cada chamada.
 */

import type { Tab } from "../components/Shell";

export const ROTA_ENTRADA_APP = "/app";
export const DESTINO_INICIAL_APP = "/financeiro";
const CHAVE_SESSAO = "terrano:modo-app";
const MANIFESTO = "/pwa/manifest.webmanifest";
/** O tablet da sanidade é um segundo app instalável, com manifesto próprio. */
export const ROTA_TABLET = "/pecuaria/sanidade/tablet";
const MANIFESTO_TABLET = "/pwa/tablet.webmanifest";
const CHAVE_SESSAO_TABLET = "terrano:janela-tablet";

/** Abas que o app mostra: as do Financeiro, o Estoque e o assistente (recortado para os dois).
 * A consulta de avisos segue o mesmo recorte, inclusive na visão geral. */
export const TABS_APP: ReadonlySet<Tab> = new Set<Tab>([
  "avisos", "financeiro-avisos", "estoque-avisos",
  "dashboard", "gastos", "pessoas", "recorrentes", "lancar", "caixinha", "balanco", "relatorio", "estoque", "assistente",
]);

let ativo: boolean | null = null;

function janelaInstalada(): boolean {
  try {
    if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
  } catch { /* matchMedia indisponível */ }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function sessaoMarcada(chave = CHAVE_SESSAO): boolean {
  try { return sessionStorage.getItem(chave) === "1"; } catch { return false; }
}

export function caminhoDoTablet(caminho: string): boolean {
  return caminho === ROTA_TABLET || caminho.startsWith(`${ROTA_TABLET}/`);
}

/** Uma janela instalada só é o app do celular se não for a do tablet. */
export function modoAppAtivo(): boolean {
  if (typeof window === "undefined") return false;
  if (ativo == null) ativo = sessaoMarcada() || (janelaInstalada() && !sessaoMarcada(CHAVE_SESSAO_TABLET));
  return ativo;
}

/** O app do celular é só de consulta: nenhuma tela oferece lançar, editar,
 * cadastrar ou transferir, nem para o dono. Quem lança usa o sistema. */
export function somenteConsulta(): boolean {
  return modoAppAtivo();
}

export function tabPermitidaNoApp(tab: Tab): boolean {
  return TABS_APP.has(tab);
}

/** Permite testes trocarem o modo sem depender do navegador. */
export function definirModoAppParaTeste(valor: boolean | null): void {
  ativo = valor;
}

/**
 * Chamado antes do primeiro render. Na entrada `/app`, liga o modo e troca a
 * URL pelo Financeiro sem criar histórico. Em modo app, publica o manifesto e
 * os ícones para o navegador oferecer "Instalar app".
 */
export function prepararModoApp(): void {
  if (typeof window === "undefined") return;
  const caminho = window.location.pathname.replace(/\/$/, "") || "/";
  if (caminho === ROTA_ENTRADA_APP) {
    try { sessionStorage.setItem(CHAVE_SESSAO, "1"); } catch { /* storage indisponível */ }
    ativo = true;
    window.history.replaceState(null, "", DESTINO_INICIAL_APP);
  }
  // O app do tablet sempre abre na rota do tablet: a janela fica marcada para
  // não virar o app do celular, que só mostra Financeiro e Estoque.
  if (caminhoDoTablet(caminho) && janelaInstalada()) {
    try { sessionStorage.setItem(CHAVE_SESSAO_TABLET, "1"); } catch { /* storage indisponível */ }
  }
  if (!modoAppAtivo()) return;
  document.documentElement.dataset.modoApp = "";
  adicionarNoHead("link", { rel: "manifest", href: MANIFESTO });
  adicionarNoHead("link", { rel: "apple-touch-icon", href: "/pwa/apple-touch-icon.png" });
  adicionarNoHead("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
  adicionarNoHead("meta", { name: "mobile-web-app-capable", content: "yes" });
  adicionarNoHead("meta", { name: "apple-mobile-web-app-title", content: "Terrano" });
  adicionarNoHead("meta", { name: "apple-mobile-web-app-status-bar-style", content: "default" });
  // Tela cheia no iPhone: o conteúdo vai até a borda e o CSS do app desconta as
  // áreas seguras (entalhe e barra de início) com env(safe-area-inset-*).
  const viewport = document.head.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport && !viewport.content.includes("viewport-fit")) viewport.content += ", viewport-fit=cover";
}

function adicionarNoHead(tag: "link" | "meta", atributos: Record<string, string>): void {
  const seletor = tag === "link" ? `link[rel="${atributos.rel}"]` : `meta[name="${atributos.name}"]`;
  if (document.head.querySelector(seletor)) return;
  const el = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos)) el.setAttribute(nome, valor);
  document.head.appendChild(el);
}

/**
 * Publica o manifesto do tablet enquanto a página do tablet está aberta, para o
 * navegador oferecer "Instalar app" nela. Não substitui o manifesto do celular.
 * Devolve a limpeza, para retirar o link ao sair da página.
 */
export function publicarManifestoTablet(): () => void {
  if (typeof document === "undefined" || modoAppAtivo() || document.head.querySelector('link[rel="manifest"]')) return () => {};
  const link = document.createElement("link");
  link.setAttribute("rel", "manifest");
  link.setAttribute("href", MANIFESTO_TABLET);
  document.head.appendChild(link);
  return () => link.remove();
}

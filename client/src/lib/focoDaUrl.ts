/* Foco vindo de um aviso: a notificação abre a tela com `?foco=<âncora>` e o
 * item marcado com `data-ancora="<âncora>"` ganha o anel de foco e rola para
 * o meio da tela. O parâmetro sai da URL depois do uso, para recarregar ou
 * voltar não repetir o destaque. */

import { useEffect } from "react";

export const PARAMETRO_FOCO = "foco";
const ANCORA_VALIDA = /^[\w-]+$/;

/** Aplica o foco pedido na URL, se o item já estiver na tela. Devolve se aplicou. */
export function focarItemDaUrl(): boolean {
  const url = new URL(window.location.href);
  const ancora = url.searchParams.get(PARAMETRO_FOCO);
  if (!ancora || !ANCORA_VALIDA.test(ancora)) return false;
  const alvo = Array.from(document.querySelectorAll<HTMLElement>(`[data-ancora="${ancora}"]`))
    .find((el) => el.getClientRects().length > 0);
  if (!alvo) return false;
  url.searchParams.delete(PARAMETRO_FOCO);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  const reduzido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  alvo.scrollIntoView?.({ block: "center", behavior: reduzido ? "auto" : "smooth" });
  if (alvo.tabIndex < 0 && !alvo.hasAttribute("tabindex")) alvo.tabIndex = -1;
  alvo.dataset.focoAviso = "";
  alvo.addEventListener("blur", () => { delete alvo.dataset.focoAviso; }, { once: true });
  alvo.focus({ preventScroll: true });
  return true;
}

/** Tenta o foco quando a tela fica pronta (dados carregados). */
export function useFocoDaUrl(pronto: boolean): void {
  useEffect(() => {
    if (pronto) focarItemDaUrl();
  }, [pronto]);
}

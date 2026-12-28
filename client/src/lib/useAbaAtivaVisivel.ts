import { useEffect, useRef } from "react";

/** Revela a seleção dentro da navegação horizontal, sem deslocar a página. */
export function useAbaAtivaVisivel<T extends HTMLElement>(ativa: string) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const lista = ref.current;
    if (!lista || !document.querySelector("[data-design-operacional]")) return;
    let quadro = 0;
    const revelar = () => {
      const aba = lista.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!aba) return;
      const area = lista.getBoundingClientRect();
      const item = aba.getBoundingClientRect();
      // Nas abas roláveis o degradê ocupa o mesmo espaço do recuo final.
      // A aba ativa deve ficar antes dele, inclusive no meio da lista.
      const estilo = getComputedStyle(lista);
      const recuo = estilo.maskImage && estilo.maskImage !== "none" ? parseFloat(estilo.paddingRight) || 0 : 0;
      const direita = area.right - Math.min(recuo, Math.max(0, area.width - item.width));
      const deslocamento = item.width > area.width || item.left < area.left ? item.left - area.left : Math.max(0, item.right - direita);
      if (deslocamento) lista.scrollBy?.({ left: deslocamento, behavior: "instant" });
    };
    const agendar = () => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(revelar);
    };
    const observador = new MutationObserver(agendar);
    observador.observe(lista, { subtree: true, attributes: true, attributeFilter: ["aria-selected"], childList: true });
    window.addEventListener("resize", agendar);
    agendar();
    return () => {
      cancelAnimationFrame(quadro);
      observador.disconnect();
      window.removeEventListener("resize", agendar);
    };
  }, [ativa]);
  return ref;
}

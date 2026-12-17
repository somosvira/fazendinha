import { useRef } from "react";

/** Também cobre diálogos controlados que não usam o Trigger do Radix. */
export function useRetornoFocoDialogo(onOpenAutoFocus?: (evento: Event) => void, onCloseAutoFocus?: (evento: Event) => void) {
  const origem = useRef<{ alvo: HTMLElement; janela: HTMLElement | null } | null>(null);
  return {
    onOpenAutoFocus(evento: Event) {
      const ativo = document.activeElement;
      origem.current = ativo instanceof HTMLElement && ativo !== document.body
        ? { alvo: ativo, janela: ativo.closest<HTMLElement>('[role="dialog"][data-ficha]') }
        : null;
      onOpenAutoFocus?.(evento);
    },
    onCloseAutoFocus(evento: Event) {
      onCloseAutoFocus?.(evento);
      if (evento.defaultPrevented || !origem.current) return;
      const { alvo, janela } = origem.current;
      const disponivel = () => alvo.isConnected && !alvo.matches(":disabled") && !alvo.closest("[inert]");
      if (disponivel()) {
        evento.preventDefault();
        alvo.focus({ preventScroll: true });
      }
      // A confirmação pode fechar junto com o formulário ou trocar o rodapé
      // de edição pelo de consulta. Respeite o foco que outro diálogo recebeu.
      if (janela) requestAnimationFrame(() => {
        if (document.activeElement !== document.body || !janela.isConnected ||
            janela.closest('[inert], [aria-hidden="true"]') || janela.dataset.state !== "open") return;
        const retorno = disponivel() ? alvo : janela.querySelector<HTMLElement>('[data-slot="dialog-title"]');
        retorno?.focus({ preventScroll: true });
      });
    },
  };
}

import { useLayoutEffectNoNavegador } from "@/lib/useLayoutEffectNoNavegador";
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import { useRetornoFocoDialogo } from "@/lib/useRetornoFocoDialogo";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-slot="dialog-overlay"
    className={cn(
      "fixed inset-0 z-50 bg-[rgba(20,25,26,0.45)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = "DialogOverlay";

/**
 * Diálogo mais alto que a tela rola por inteiro. Para manter o padrão dos modais (título, X e ações sempre à vista),
 * marca `data-rolagem="conteudo"` e expõe o respiro real do diálogo; o CSS global (base.css) prende cabeçalho, X e rodapé.
 * Diálogos que cabem na tela, ou que já rolam só o próprio corpo, não mudam.
 */
function useRolagemDialogo() {
  const [no, setNo] = React.useState<HTMLElement | null>(null);
  useLayoutEffectNoNavegador(() => {
    if (!no || typeof ResizeObserver === "undefined") return;
    const medir = () => {
      const estilo = getComputedStyle(no);
      const rola = /(auto|scroll)/.test(estilo.overflowY) && no.scrollHeight > no.clientHeight + 1;
      if (rola) no.setAttribute("data-rolagem", "conteudo"); else no.removeAttribute("data-rolagem");
      const fechar = no.querySelector<HTMLElement>(':scope > [data-slot="dialog-close"]');
      no.style.setProperty("--dialogo-pt", estilo.paddingTop);
      no.style.setProperty("--dialogo-pr", estilo.paddingRight);
      no.style.setProperty("--dialogo-pb", estilo.paddingBottom);
      no.style.setProperty("--dialogo-gap", estilo.rowGap === "normal" ? "0px" : estilo.rowGap);
      no.style.setProperty("--dialogo-x", `${fechar?.offsetHeight ?? 36}px`);
    };
    const observador = new ResizeObserver(medir);
    const observarFilhos = () => { observador.disconnect(); observador.observe(no); for (const filho of Array.from(no.children)) observador.observe(filho); };
    const mutacoes = new MutationObserver(() => { observarFilhos(); medir(); });
    observarFilhos();
    mutacoes.observe(no, { childList: true });
    medir();
    return () => { observador.disconnect(); mutacoes.disconnect(); };
  }, [no]);
  return setNo as (no: HTMLElement | null) => void;
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    showCloseButton?: boolean;
    overlayClassName?: string;
  }
>(({ className, children, showCloseButton = true, overlayClassName, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
  const retornoFoco = useRetornoFocoDialogo(evento => {
    if (onOpenAutoFocus) { onOpenAutoFocus(evento); return; }
    // A abertura operacional começa no título, sem disparar dicas por foco automático.
    // Fluxos financeiros e solicitações explícitas de foco mantêm seu comportamento.
    if (!document.querySelector("[data-design-operacional]")) return;
    const conteudo = evento.target instanceof HTMLElement ? evento.target : null;
    const titulo = conteudo?.querySelector<HTMLElement>('[data-slot="dialog-title"]');
    if (titulo) { evento.preventDefault(); titulo.tabIndex = -1; titulo.focus({preventScroll:true}); }
  }, onCloseAutoFocus);
  const rolagem = useRolagemDialogo();
  const refs = React.useCallback((no: HTMLDivElement | null) => {
    rolagem(no);
    if (typeof ref === "function") ref(no); else if (ref) ref.current = no;
  }, [ref, rolagem]);
  return (
  <DialogPortal>
    <DialogOverlay className={overlayClassName} />
    <DialogPrimitive.Content
      ref={refs}
      data-slot="dialog-content"
      className={cn(
        "fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-1.5rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 gap-0 border border-border bg-card shadow-[0_24px_56px_rgba(20,25,26,0.28)] duration-150 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
        className,
      )}
      {...props}
      {...retornoFoco}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close
          data-slot="dialog-close"
          className="absolute right-3 top-3 grid size-9 cursor-pointer place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none [&_svg]:size-[18px]"
        >
          <X />
          <span className="sr-only">Fechar</span>
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
  );
});
DialogContent.displayName = "DialogContent";

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-left", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    data-slot="dialog-title"
    className={cn("font-sans text-xl font-semibold leading-snug text-foreground", className)}
    {...props}
  />
));
DialogTitle.displayName = "DialogTitle";

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    data-slot="dialog-description"
    className={cn("text-[15px] leading-relaxed text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = "DialogDescription";

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TomFinanceiro } from "./financeiro-ui";
import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

const origensDialogo = new WeakMap<HTMLElement, HTMLElement[]>();

export function registrarOrigemDialogo(elemento: HTMLElement | null, acionador: HTMLElement | null) {
  if (elemento && acionador) origensDialogo.set(elemento, [acionador]);
}

export function DialogFinanceiro({ titulo, eyebrow, iconeCabecalho, onClose, children, className = "", tom = "info", rodape, elevado = false, retornoFoco, focoAoAbrir }: { titulo: string; eyebrow?: string; iconeCabecalho?: ReactNode; onClose: () => void; children: ReactNode; className?: string; tom?: TomFinanceiro; rodape?: ReactNode; elevado?: boolean; retornoFoco?: HTMLElement | null; focoAoAbrir?: (evento: Event) => void; /** Ignorado: o título do diálogo não leva ícone. */ icon?: LucideIcon }) {
  const [acionadores] = useState(() => {
    const atual = document.activeElement;
    if (!(atual instanceof HTMLElement)) return [];
    const pai = atual.closest<HTMLElement>('[role="dialog"]');
    const origemBusca = atual.closest(".busca-global") ? document.querySelector<HTMLElement>(".app-header-busca") : null;
    return [atual, ...(pai ? origensDialogo.get(pai) ?? [] : []), ...(origemBusca ? [origemBusca] : [])];
  });
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent onOpenAutoFocus={focoAoAbrir} ref={elemento => { if (elemento) origensDialogo.set(elemento, acionadores); }} onCloseAutoFocus={event => {
      event.preventDefault();
      requestAnimationFrame(() => {
        // Uma liquidação pode abrir imediatamente depois do detalhe. Nesse caso,
        // o novo diálogo conserva o foco; ao fechar um filho, restauramos no pai.
        const acionador = retornoFoco?.isConnected ? retornoFoco : acionadores.find(elemento => elemento.isConnected && elemento !== document.body);
        const atual = document.activeElement;
        const dialogoAtual = atual instanceof HTMLElement ? atual.closest('[role="dialog"]') : null;
        const dialogoDestino = acionador?.closest('[role="dialog"]') ?? null;
        if (dialogoAtual && dialogoAtual !== dialogoDestino) return;
        acionador?.focus();
      });
    }} data-fin-tom={tom} className={cn("financeiro-colorido z-[1200] max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl grid-cols-1 overflow-y-auto", rodape && "flex flex-col overflow-hidden", className)} overlayClassName={elevado ? "z-[1210]" : "z-[1190]"}>
      <DialogHeader className="fin-cabecalho fin-dialogo-cabecalho shrink-0 border-b border-border p-5 pr-12">{iconeCabecalho}<div className="min-w-0"><DialogTitle>{titulo}</DialogTitle>{eyebrow ? <DialogDescription className="mt-1 text-sm">{eyebrow}</DialogDescription> : <DialogDescription className="sr-only">{titulo}</DialogDescription>}</div></DialogHeader>
      {rodape ? <div className="min-h-0 overflow-y-auto">{children}</div> : children}
      {rodape && <div className="fin-dialogo-rodape shrink-0 border-t border-border bg-card p-4">{rodape}</div>}
    </DialogContent>
  </Dialog>;
}

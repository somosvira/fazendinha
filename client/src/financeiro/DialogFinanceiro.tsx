import { ClipboardList, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ModalTerrano, type LarguraModal, type TomModal } from "@/components/ModalTerrano";
import type { TomFinanceiro } from "./financeiro-ui";

const origensDialogo = new WeakMap<HTMLElement, HTMLElement[]>();

export function registrarOrigemDialogo(elemento: HTMLElement | null, acionador: HTMLElement | null) {
  if (elemento && acionador) origensDialogo.set(elemento, [acionador]);
}

const TONS: Partial<Record<TomFinanceiro, TomModal>> = { alerta: "perigo", pendente: "ambar" };

export function DialogFinanceiro({ titulo, eyebrow, onClose, children, className = "", overlayClassName, tom = "info", tomIcone, rodape, largura, elevado = false, bloqueado = false, retornoFoco, focoAoAbrir, icon = ClipboardList }: {
  titulo: string;
  /** Contexto do registro, abaixo do título. */
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  overlayClassName?: string;
  tom?: TomFinanceiro;
  /** Cor do ícone quando ela não vem da natureza financeira. */
  tomIcone?: TomModal;
  rodape?: ReactNode;
  largura?: LarguraModal;
  elevado?: boolean;
  bloqueado?: boolean;
  retornoFoco?: HTMLElement | null;
  focoAoAbrir?: (evento: Event) => void;
  icon?: LucideIcon;
}) {
  const [acionadores] = useState(() => {
    const atual = document.activeElement;
    if (!(atual instanceof HTMLElement)) return [];
    const pai = atual.closest<HTMLElement>('[role="dialog"]');
    const origemBusca = atual.closest(".busca-global") ? document.querySelector<HTMLElement>(".app-header-busca") : null;
    return [atual, ...(pai ? origensDialogo.get(pai) ?? [] : []), ...(origemBusca ? [origemBusca] : [])];
  });
  return <ModalTerrano bloqueado={bloqueado} titulo={titulo} contexto={eyebrow} icone={icon} tom={tomIcone ?? TONS[tom]} largura={largura} onFechar={onClose} rodape={rodape}
    onOpenAutoFocus={focoAoAbrir} refConteudo={elemento => { if (elemento) origensDialogo.set(elemento, acionadores); }} onCloseAutoFocus={event => {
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
    }} data-fin-tom={tom} className={`financeiro-colorido z-[1200] ${className}`} overlayClassName={overlayClassName ?? (elevado ? "z-[1210]" : "z-[1190]")}>
    {children}
  </ModalTerrano>;
}

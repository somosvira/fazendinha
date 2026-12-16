/* Rio Novo — diálogo de confirmação para ações destrutivas/irreversíveis.
 * ModalTerrano (Radix) trata Escape / clique-fora / foco-trap; Enter confirma
 * via botão de confirmação autofocado. API pública inalterada. */

import { useRef } from "react";
import { CircleHelp, TriangleAlert } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";

export type ConfirmTone = "neutral" | "danger";

export function ConfirmDialog({
  open,
  camada = "padrao",
  title,
  message,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  cancelTone = "neutral",
  focoInicial = "confirmar",
  tone = "neutral",
  processando = false,
  onConfirm,
  onCancel,
  onDismiss,
  dismissLabel,
}: {
  camada?: "padrao" | "sobreDetalhe";
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  cancelTone?: "neutral" | "safe";
  focoInicial?: "confirmar" | "cancelar";
  tone?: ConfirmTone;
  processando?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onDismiss?: () => void;
  dismissLabel?: string;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalTerrano
      aberto={open}
      titulo={title}
      icone={tone === "danger" ? TriangleAlert : CircleHelp}
      tom={tone === "danger" ? "perigo" : "primario"}
      largura="compacta"
      mostrarFechar={false}
      bloqueado={processando}
      onFechar={onDismiss ?? onCancel}
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        (focoInicial === "cancelar" ? cancelRef : confirmRef).current?.focus();
      }}
      overlayClassName={camada === "sobreDetalhe" ? "z-[1390]" : "z-[1200]"}
      className={camada === "sobreDetalhe" ? "z-[1400]" : "z-[1200]"}
      rodape={<>
          {dismissLabel && onDismiss && <Button variant="ghost" disabled={processando} onClick={onDismiss}>{dismissLabel}</Button>}
          <Button
            ref={cancelRef}
            variant="outline"
            className={cancelTone === "safe" ? "border-primary text-primary hover:bg-[color:var(--fin-positive-bg)]" : undefined}
            onClick={onCancel}
            disabled={processando}
          >
            {cancelLabel}
          </Button>
          <Button
            ref={confirmRef}
            variant={tone === "danger" ? "destructive" : "default"}
            onClick={onConfirm}
            disabled={processando}
          >
            {confirmLabel}
          </Button>
      </>}
    >
      <div className="text-muted-foreground">{message}</div>
    </ModalTerrano>
  );
}

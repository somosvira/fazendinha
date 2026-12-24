/* Rio Novo — diálogo de confirmação para ações destrutivas/irreversíveis.
 * Na ficha, ações destrutivas iniciam com foco na saída segura. */

import { useContext, useId, useRef } from "react";
import { CircleHelp, TriangleAlert } from "lucide-react";
import { ContextoModaisFicha, ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";

export type ConfirmTone = "neutral" | "danger";

export function ConfirmDialog({
  open,
  camada = "padrao",
  title,
  contexto,
  message,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  cancelTone = "neutral",
  focoInicial,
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
  contexto?: string;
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
  const ficha = useContext(ContextoModaisFicha);
  const foco = focoInicial ?? (ficha && tone === "danger" ? "cancelar" : "confirmar");
  const mensagemId = useId();
  const descreverMensagem = !(contexto === undefined ? ficha : contexto) && typeof message === "string";
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalTerrano
      aberto={open}
      titulo={title}
      contexto={contexto}
      {...(descreverMensagem ? { "aria-describedby": mensagemId } : {})}
      icone={tone === "danger" ? TriangleAlert : CircleHelp}
      tom={tone === "danger" ? "perigo" : "primario"}
      largura="compacta"
      mostrarFechar={false}
      bloqueado={processando}
      onFechar={onDismiss ?? onCancel}
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        (foco === "cancelar" ? cancelRef : confirmRef).current?.focus();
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
      <div id={mensagemId} className="text-muted-foreground">{message}</div>
    </ModalTerrano>
  );
}

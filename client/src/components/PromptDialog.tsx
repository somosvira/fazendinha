/* Rio Novo — diálogo de entrada de texto (substitui window.prompt()).
 * Irmão do ConfirmDialog: mesmo shadcn Dialog (Radix) — trata Escape / clique-fora /
 * foco-trap. O input recebe autofocus; Enter confirma quando o valor não está vazio.
 * onConfirm recebe o texto já trimado. */

import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PromptDialog({
  open,
  title,
  label,
  placeholder,
  initialValue = "",
  confirmLabel = "Salvar",
  cancelLabel = "Cancelar",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  label?: React.ReactNode;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialValue);

  // Reseta o campo sempre que o diálogo reabre (evita vazar o texto anterior).
  useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  const trimmed = value.trim();

  function confirmar() {
    if (!trimmed) return;
    onConfirm(trimmed);
  }

  return (
    <ModalTerrano
      aberto={open}
      titulo={title}
      icone={Pencil}
      largura="compacta"
      mostrarFechar={false}
      onFechar={onCancel}
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }}
      rodape={<>
        <Button variant="outline" onClick={onCancel}>{cancelLabel}</Button>
        <Button disabled={!trimmed} onClick={confirmar}>{confirmLabel}</Button>
      </>}
    >
      <div className="grid gap-1">
        {label && <label>{label}</label>}
        <Input
          ref={inputRef}
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              confirmar();
            }
          }}
        />
      </div>
    </ModalTerrano>
  );
}

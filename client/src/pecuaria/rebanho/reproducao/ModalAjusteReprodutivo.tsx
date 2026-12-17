import { useState, type ComponentProps, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ModalRegistroReprodutivo } from "./ModalRegistroReprodutivo";

type Props = Omit<ComponentProps<typeof ModalRegistroReprodutivo>, "rodape" | "elevado" | "retornoFoco"> & {
  alterado: boolean;
  rodape: ReactNode | ((fechar: () => void) => ReactNode);
};

export function ModalAjusteReprodutivo({ onFechar, alterado, rodape, bloqueado, ...props }: Props) {
  const [descartar, setDescartar] = useState(false);
  const [origem] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null);
  function fechar() {
    if (bloqueado) return;
    if (alterado) setDescartar(true);
    else onFechar();
  }

  return <>
    <ModalRegistroReprodutivo {...props} elevado retornoFoco={origem}
      bloqueado={bloqueado} onFechar={fechar} rodape={typeof rodape === "function" ? rodape(fechar) : rodape} />
    <ConfirmDialog open={descartar} camada="sobreDetalhe" title="Descartar alterações?"
      message="Os dados preenchidos não serão salvos." confirmLabel="Descartar alterações"
      cancelLabel="Continuar editando" focoInicial="cancelar" tone="danger"
      onConfirm={onFechar} onCancel={() => setDescartar(false)} />
  </>;
}

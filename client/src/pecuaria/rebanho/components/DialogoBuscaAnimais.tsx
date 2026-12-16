import { type ComponentProps, type ReactNode, type RefObject } from "react";
import { Search } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import "./busca-animais.css";

export function DialogoBuscaAnimais({ aberto, titulo, contexto, campo, onFechar, children }: {
  aberto: boolean;
  titulo: string;
  contexto: string;
  campo: RefObject<HTMLInputElement>;
  onFechar: () => void;
  children: ReactNode;
}) {
  return <ModalTerrano aberto={aberto} titulo={titulo} contexto={contexto} icone={Search} largura="maxima" corpoLivre
    className="busca-animais" rotuloFechar="Fechar busca" onFechar={onFechar} onOpenAutoFocus={evento => {
      if (campo.current) {
        evento.preventDefault();
        campo.current.focus();
      }
    }}>{children}</ModalTerrano>;
}

export function CampoBuscaAnimais({ campo, ...props }: ComponentProps<"input"> & { campo: RefObject<HTMLInputElement> }) {
  return <label>Animal<span className="busca-animais-entrada">
    <Search size={20} aria-hidden />
    <input ref={campo} type="search" maxLength={60} placeholder="Buscar por brinco ou nome" {...props} />
  </span></label>;
}

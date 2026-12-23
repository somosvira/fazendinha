import { type ComponentProps, type ReactNode, type RefObject } from "react";
import { Search } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import "./busca-animais.css";

export function DialogoBuscaAnimais({
  aberto,
  titulo,
  contexto,
  campo,
  onFechar,
  bloqueado,
  sobreFormulario,
  onEscapeKeyDown,
  onCloseAutoFocus,
  children,
}: {
  aberto: boolean;
  titulo: string;
  contexto: string;
  campo: RefObject<HTMLInputElement>;
  onFechar: () => void;
  bloqueado?: boolean;
  sobreFormulario?: boolean;
  onEscapeKeyDown?: (evento: KeyboardEvent) => void;
  onCloseAutoFocus?: (evento: Event) => void;
  children: ReactNode;
}) {
  return (
    <ModalTerrano
      aberto={aberto}
      titulo={titulo}
      contexto={contexto}
      icone={Search}
      largura="maxima"
      corpoLivre
      bloqueado={bloqueado}
      onEscapeKeyDown={onEscapeKeyDown}
      onCloseAutoFocus={onCloseAutoFocus}
      className={sobreFormulario ? "busca-animais z-[1420]" : "busca-animais"}
      overlayClassName={sobreFormulario ? "z-[1410]" : undefined}
      rotuloFechar="Fechar busca"
      onFechar={onFechar}
      onOpenAutoFocus={(evento) => {
        if (campo.current) {
          evento.preventDefault();
          campo.current.focus();
        }
      }}
    >
      {children}
    </ModalTerrano>
  );
}

export function CampoBuscaAnimais({
  campo,
  ...props
}: ComponentProps<"input"> & { campo: RefObject<HTMLInputElement> }) {
  return (
    <label>
      <span className="busca-rotulo-animal">Animal</span>
      <span className="busca-animais-entrada">
        <Search size={20} aria-hidden />
        <input ref={campo} type="search" maxLength={128} placeholder="Brinco, nome, RFID ou registro" {...props} />
      </span>
    </label>
  );
}

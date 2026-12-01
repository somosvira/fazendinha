import { type ComponentProps, type ReactNode, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import "./busca-animais.css";

export function DialogoBuscaAnimais({ aberto, titulo, contexto, campo, onFechar, children }: {
  aberto: boolean;
  titulo: string;
  contexto: string;
  campo: RefObject<HTMLInputElement>;
  onFechar: () => void;
  children: ReactNode;
}) {
  return <Dialog open={aberto} onOpenChange={valor => { if (!valor) onFechar(); }}>
    <DialogContent className="busca-animais" showCloseButton={false} onOpenAutoFocus={evento => {
      if (campo.current) {
        evento.preventDefault();
        campo.current.focus();
      }
    }}>
      <header className="busca-animais-cabecalho">
        <div><DialogTitle>{titulo}</DialogTitle><DialogDescription>{contexto}</DialogDescription></div>
        <Button type="button" variant="ghost" size="icon" onClick={onFechar} aria-label="Fechar busca"><X aria-hidden /></Button>
      </header>
      {children}
    </DialogContent>
  </Dialog>;
}

export function CampoBuscaAnimais({ campo, ...props }: ComponentProps<"input"> & { campo: RefObject<HTMLInputElement> }) {
  return <label>Animal<span className="busca-animais-entrada">
    <Search size={20} aria-hidden />
    <input ref={campo} type="search" maxLength={60} placeholder="Buscar por brinco ou nome" {...props} />
  </span></label>;
}

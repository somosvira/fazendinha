import { ClipboardList, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";
import "./consultas-leite.css";

export function DialogConsultaLeite({ titulo, children, icon = ClipboardList }: { titulo: ReactNode; children: ReactNode; icon?: LucideIcon }) {
  const [aberto, setAberto] = useState(false);
  return <>
    <Button type="button" variant="outline" className="leite-consulta-abrir" onClick={() => setAberto(true)}>{titulo}</Button>
    <ModalTerrano aberto={aberto} titulo={titulo} icone={icon} className="leite-consulta-dialog" onFechar={() => setAberto(false)}>{children}</ModalTerrano>
  </>;
}

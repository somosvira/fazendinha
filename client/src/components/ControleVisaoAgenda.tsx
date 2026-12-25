import { SeletorOpcoes } from "./SeletorOpcoes";
import { CalendarDays, List } from "lucide-react";

export type VisaoAgenda = "lista" | "calendario";

/** Alterna uma agenda entre a lista e o calendário do mês. */
export function ControleVisaoAgenda({ visao, onChange, rotulo = "Visualização da agenda" }: {
  visao: VisaoAgenda;
  onChange: (visao: VisaoAgenda) => void;
  rotulo?: string;
}) {
  return <SeletorOpcoes rotulo={rotulo} valor={visao} onChange={onChange} opcoes={[
    { valor: "lista", texto: "Lista", icone: List },
    { valor: "calendario", texto: "Calendário", icone: CalendarDays },
  ]} />;
}

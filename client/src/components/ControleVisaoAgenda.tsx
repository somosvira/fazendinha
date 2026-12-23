import { Button } from "@/components/ui/button";
import { CalendarDays, List } from "lucide-react";

export type VisaoAgenda = "lista" | "calendario";

/** Alterna uma agenda entre a lista e o calendário do mês. */
export function ControleVisaoAgenda({ visao, onChange, rotulo = "Visualização da agenda" }: {
  visao: VisaoAgenda;
  onChange: (visao: VisaoAgenda) => void;
  rotulo?: string;
}) {
  return <div role="group" aria-label={rotulo} className="inline-flex shrink-0 gap-1 rounded-lg border border-border bg-card p-1">
    {([["lista", "Lista", List], ["calendario", "Calendário", CalendarDays]] as const).map(([valor, titulo, Icone]) => <Button variant={visao === valor ? "default" : "ghost"} key={valor} type="button" aria-pressed={visao === valor} onClick={() => onChange(valor)} className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold ${visao === valor ? "bg-primary text-primary-foreground" : "text-ink-3 hover:bg-muted"}`}><Icone aria-hidden="true" size={16} strokeWidth={1.8} /><span>{titulo}</span></Button>)}
  </div>;
}

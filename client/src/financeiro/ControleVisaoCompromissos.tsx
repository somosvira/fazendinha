import { ControleVisaoAgenda, type VisaoAgenda } from "@/components/ControleVisaoAgenda";

export type VisaoCompromissos = VisaoAgenda;

export function ControleVisaoCompromissos({ visao, onChange }: { visao: VisaoCompromissos; onChange: (visao: VisaoCompromissos) => void }) {
  return <ControleVisaoAgenda visao={visao} onChange={onChange} rotulo="Visualização dos compromissos" />;
}

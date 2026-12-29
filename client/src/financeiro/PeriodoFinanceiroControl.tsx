import { DateRangePicker, dateFromIso, isoDate } from "../components/DateRangePicker";

export function PeriodoFinanceiroControl({ inicio, fim, rascunho, onChange, label = "Período", allowAll = false, iconOnly = false, showIcon = false, futuro = false }: {
  inicio: string;
  fim: string;
  /** Na BarraConsulta, inicio/fim permanecem no resumo aplicado enquanto o painel edita estas datas. */
  rascunho?: { inicio: string; fim: string };
  onChange: (periodo: { inicio: string; fim: string }) => void;
  label?: string;
  allowAll?: boolean;
  iconOnly?: boolean;
  showIcon?: boolean;
  futuro?: boolean;
}) {
  return <DateRangePicker value={{ start: dateFromIso(rascunho?.inicio ?? inicio), end: dateFromIso(rascunho?.fim ?? fim) }} allowAll={allowAll} iconOnly={iconOnly} showIcon={showIcon} futuro={futuro} triggerAriaLabel={label} onChange={({ start, end }) => onChange({ inicio: start ? isoDate(start) : "", fim: end ? isoDate(end) : "" })} />;
}

import { lazy } from "react";
import { FluxoComLista, type ChartType, type DesenhoFluxoProps, type OpcoesFluxo } from "./serieFluxo";
import { GraficoSobDemanda } from "./GraficoSobDemanda";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

export type { ChartType };

const DesenhoFluxo = lazy(() => import("./charts").then(m => ({ default: m.DesenhoFluxo })));

function DesenhoSobDemanda(props: DesenhoFluxoProps) {
  return (
    <GraficoSobDemanda altura={props.compacto ? 210 : 300}>
      <DesenhoFluxo {...props} />
    </GraficoSobDemanda>
  );
}

export function GraficoFluxo(props: OpcoesFluxo) {
  return <FluxoComLista {...props} Desenho={DesenhoSobDemanda} />;
}

export function ChartTypeControl({ value, onChange, label = "Tipo do gráfico" }: {
  value: ChartType;
  onChange: (value: ChartType) => void;
  label?: string;
}) {
  return <ToggleGroup type="single" value={value} onValueChange={next => { if (next === "line" || next === "bar") onChange(next); }} aria-label={label} className="rounded-md border border-border bg-card p-0.5">
    <ToggleGroupItem value="line" className="h-8 px-3 text-sm data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">Linhas</ToggleGroupItem>
    <ToggleGroupItem value="bar" className="h-8 px-3 text-sm data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">Barras</ToggleGroupItem>
  </ToggleGroup>;
}

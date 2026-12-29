import { eixoHorizontal, eixoVertical, gradeHorizontal } from "@/components/rotulosEixo";
/* Gráficos compartilhados do Terrano, renderizados com Recharts. */

import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "./ui/button";
import { ChartContainer, ChartLegend, ChartTooltip, type ChartConfig } from "./ui/chart";

import { fmtMoneyExact } from "../lib/moeda";
import { FluxoComLista, type DesenhoFluxoProps, type OpcoesFluxo } from "./serieFluxo";

export { pontosEntradaSaida, serieEhMensal, serieEntradaSaida, type ChartType, type EntradaSaidaPoint } from "./serieFluxo";

/** Rótulos da escala em reais, com abreviações para milhares e milhões. */
export function fmtBRL(n: number, opts: { compact?: boolean; decimals?: number } = {}): string {
  const { compact = true, decimals } = opts;
  if (n === 0) return "R$ 0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (compact && abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`;
  }
  if (compact && abs >= 10_000) {
    return `${sign}R$ ${(abs / 1_000).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} mil`;
  }
  // As divisões do eixo podem ser menores que um centavo, mesmo com valores monetários exatos.
  const casas = decimals ?? (Number.isInteger(abs) ? 0 : 2);
  return `${sign}R$ ${abs.toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: decimals ?? (abs < 1 ? 4 : casas),
  })}`;
}

const tooltipMoney = (value: number | string | readonly (number | string)[] | undefined, name: string | number | undefined): [string, string] => [fmtMoneyExact(Number(value ?? 0)), String(name ?? "Valor")];
const axisProps = { tickLine: false, axisLine: false } as const;
const fluxoConfig = {
  receitas: { label: "Receitas", color: "var(--fin-chart-entrada, var(--pos))" },
  despesas: { label: "Despesas", color: "var(--fin-chart-saida, var(--neg))" },
} satisfies ChartConfig;
/** Versão síncrona para renderização com a biblioteca já carregada. */
export function EntradaSaidaChart(props: OpcoesFluxo) {
  return <FluxoComLista {...props} Desenho={DesenhoFluxo} />;
}

export function DesenhoFluxo({ pontos, tipo, compacto, vocabulario, entradas, saidas }: DesenhoFluxoProps) {
  const config = { receitas: { ...fluxoConfig.receitas, label: entradas }, despesas: { ...fluxoConfig.despesas, label: saidas } };
  return (
    <ChartContainer config={config} className={`${compacto ? "h-[210px]" : "h-[300px]"} w-full aspect-auto overflow-hidden`} role="img" aria-label={vocabulario === "entradas-saidas" ? (tipo === "line" ? "Totais acumulados de entradas e saídas por dia ou mês" : "Entradas e saídas por dia ou mês em reais") : (tipo === "line" ? "Totais acumulados de receitas e despesas por dia ou mês" : "Entradas e saídas por dia ou mês, apresentadas como receitas e despesas em reais")}>
      <ComposedChart data={pontos} margin={{ top: 18, right: 18, bottom: 8, left: 24 }} accessibilityLayer>
        <CartesianGrid {...gradeHorizontal} stroke="var(--rule-soft)" />
        <XAxis dataKey="rotuloEixo" {...axisProps} {...eixoHorizontal(64, 12, "var(--ink-2)")} />
        <YAxis width={88} tickFormatter={(value) => fmtBRL(Number(value))} {...axisProps} {...eixoVertical(12, "var(--ink-2)")} />
        <ChartTooltip labelFormatter={(_label, payload) => payload?.[0]?.payload?.rotuloTooltip ?? ""} formatter={tooltipMoney} />
        <ChartLegend />
        {tipo === "line" ? <>
          <Line type="linear" dataKey="entradas" name={entradas} stroke="var(--color-receitas)" strokeWidth={2.5} dot={pontos.length <= 31 ? { r: 2.5 } : false} activeDot={{ r: 5 }} isAnimationActive={false} />
          <Line type="linear" dataKey="saidas" name={saidas} stroke="var(--color-despesas)" strokeDasharray="5 4" strokeWidth={2.5} dot={pontos.length <= 31 ? { r: 2.5 } : false} activeDot={{ r: 5 }} isAnimationActive={false} />
        </> : <>
          <Bar dataKey="entradas" name={entradas} fill="var(--color-receitas)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="saidas" name={saidas} fill="var(--color-despesas)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </>}
      </ComposedChart>
    </ChartContainer>
  );
}

/** Distribuição monetária com legenda textual acessível e sem fatias zeradas. */
export type MonetaryChartItem = { id?: string; label: string; value: number };

export function MonetaryDonutChart({ data, label, emptyLabel, compacto = false, onSelect }: {
  data: MonetaryChartItem[];
  onSelect?: (items: MonetaryChartItem[]) => void;
  label: string;
  emptyLabel: string;
  compacto?: boolean;
}) {
  // Só tokens neutros (sem --pos/--neg, que significam ganho/perda) e sem repetir cor:
  // passando de 6 fatias, as menores viram "Outras (N)" para gráfico e legenda casarem.
  const colors = ["var(--leite)", "var(--cafe)", "var(--outros)", "var(--cafe-2)", "var(--outros-2)", "var(--ink-3)"];
  const positivos = data.filter(item => item.value > 0).sort((a, b) => b.value - a.value);
  const visiveis = positivos.length > colors.length ? positivos.slice(0, colors.length - 1) : positivos;
  const agrupados = positivos.slice(visiveis.length);
  const individuais = visiveis.map(item => ({ ...item, items: [item] }));
  const consolidados = agrupados.length ? [...individuais, { label: `Outras (${agrupados.length})`, value: agrupados.reduce((sum, item) => sum + Math.round(item.value * 100), 0) / 100, items: agrupados }] : individuais;
  const points = consolidados.map((item, index) => ({ ...item, key: `segmento${index}`, color: colors[index] }));
  const adjustments = data.filter(item => item.value < 0);
  const total = data.reduce((sum, point) => sum + Math.round(point.value * 100), 0) / 100;
  const positiveTotal = points.reduce((sum, point) => sum + Math.round(point.value * 100), 0) / 100;
  const config: ChartConfig = Object.fromEntries(points.map(point => [point.key, { label: point.label, color: point.color }]));
  return <div className={compacto ? "p-4 pt-2" : "p-5"}>
    <p className="text-xs text-ink-3">Total do período</p><strong className="mt-1 block font-sans text-2xl">{fmtMoneyExact(total)}</strong>
    {points.length ? <div className={`grid min-w-0 items-center gap-3 ${compacto ? "@min-[440px]:grid-cols-[140px_minmax(0,1fr)]" : "md:grid-cols-[minmax(200px,.8fr)_minmax(0,1fr)]"}`}>
      <ChartContainer config={config} className={`${compacto ? "h-[170px]" : "h-[260px]"} w-full aspect-auto overflow-hidden`} role="img" aria-label={label}>
        <PieChart accessibilityLayer><Pie data={points} dataKey="value" nameKey="label" innerRadius="58%" outerRadius="85%" stroke="none" paddingAngle={points.length > 1 ? 2 : 0} isAnimationActive={false}>
          {points.map(point => <Cell key={point.key} fill={`var(--color-${point.key})`} onClick={onSelect ? () => onSelect(point.items) : undefined} cursor={onSelect ? "pointer" : undefined} />)}
        </Pie><ChartTooltip formatter={tooltipMoney} /></PieChart>
      </ChartContainer>
      <ul aria-label={`Legenda: ${label}`} className={`${compacto ? "space-y-2" : "space-y-3"} text-sm`}>{points.map(point => <li key={point.key} className="flex flex-wrap items-start justify-between gap-2">
        {onSelect ? <Button variant="ghost" className="h-auto w-full flex-wrap justify-between gap-2 whitespace-normal px-0 py-1 text-left font-normal" onClick={() => onSelect(point.items)} aria-label={`Detalhar ${point.label}`}><span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: point.color }} />{point.label}</span><span className="tabular-nums">{fmtMoneyExact(point.value)} · {(point.value / positiveTotal * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span></Button> : <>
        <span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: point.color }} /><span className="break-words">{point.label}</span></span>
        <span className="tabular-nums">{fmtMoneyExact(point.value)} · {(point.value / positiveTotal * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span></> }
      </li>)}</ul>
    </div> : <p role="status" className="py-6 text-sm text-ink-3">{emptyLabel}</p>}
    {adjustments.length > 0 && <div className="mt-3 space-y-2 text-sm text-ink-3"><ul aria-label="Estornos por categoria">{adjustments.map((item, index) => <li key={index}>{onSelect ? <Button variant="ghost" className="h-auto whitespace-normal px-0 py-1" onClick={() => onSelect([item])} aria-label={`Detalhar ${item.label}`}>{item.label}: {fmtMoneyExact(item.value)}</Button> : <>{item.label}: {fmtMoneyExact(item.value)}</>}</li>)}</ul></div>}
  </div>;
}

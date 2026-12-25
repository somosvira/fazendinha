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
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import { ChartContainer, ChartLegend, ChartTooltip, type ChartConfig } from "./ui/chart";

export const fmtMoneyExact = (val: number): string => {
  const abs = Math.abs(val);
  const sign = val < 0 ? "−" : "";
  return `${sign}R$ ${abs.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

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

export type ChartType = "line" | "bar";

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

const tooltipMoney = (value: number | string | readonly (number | string)[] | undefined, name: string | number | undefined): [string, string] => [fmtMoneyExact(Number(value ?? 0)), String(name ?? "Valor")];
const axisProps = { tick: { fill: "var(--ink-2)", fontSize: 12 }, tickLine: false, axisLine: false } as const;
const fluxoConfig = {
  receitas: { label: "Receitas", color: "var(--fin-chart-entrada, var(--pos))" },
  despesas: { label: "Despesas", color: "var(--fin-chart-saida, var(--neg))" },
} satisfies ChartConfig;
export type EntradaSaidaPoint = { data: string; rotulo?: string; entradas: number; saidas: number };

/** Linhas mostram a evolução do total; barras preservam o movimento de cada período. */
export function serieEntradaSaida(data: EntradaSaidaPoint[], tipo: ChartType): EntradaSaidaPoint[] {
  if (tipo === "bar") return data;
  let entradas = 0;
  let saidas = 0;
  return data.map((ponto) => {
    entradas += ponto.entradas;
    saidas += ponto.saidas;
    return { ...ponto, entradas, saidas };
  });
}

/** A API devolve um ponto por mês (sempre no dia 1) quando o período cruza meses, e um por dia dentro de um mês. */
export function serieEhMensal(data: EntradaSaidaPoint[]) {
  return data.length > 1 && data.every((ponto) => ponto.data.endsWith("-01")) && new Set(data.map((ponto) => ponto.data.slice(0, 7))).size === data.length;
}

/** Rótulos únicos por ponto: o Recharts localiza o ponto ativo pelo rótulo do eixo, então repetidos travam o tooltip no primeiro. */
export function pontosEntradaSaida(data: EntradaSaidaPoint[], tipo: ChartType) {
  const mensal = data.length > 31 || serieEhMensal(data);
  const mes = (ponto: EntradaSaidaPoint) => new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${ponto.data.slice(0, 7)}-01T00:00:00Z`)).replace(" de ", "/");
  return serieEntradaSaida(data, tipo).map((ponto) => ({
    ...ponto,
    rotuloEixo: ponto.rotulo ?? (mensal ? mes(ponto) : String(Number(ponto.data.slice(8, 10)))),
    rotuloTooltip: ponto.rotulo ?? (mensal ? mes(ponto) : ponto.data.slice(0, 10).split("-").reverse().join("/")),
  }));
}

/** Receitas e despesas em reais, com valores exatos no tooltip. */
export function EntradaSaidaChart({ data, tipo = "line", compacto = false, vocabulario = "receitas-despesas" }: { data: EntradaSaidaPoint[]; tipo?: ChartType; compacto?: boolean; vocabulario?: "receitas-despesas" | "entradas-saidas" }) {
  const entradas = vocabulario === "entradas-saidas" ? "Entradas" : "Receitas";
  const saidas = vocabulario === "entradas-saidas" ? "Saídas" : "Despesas";
  const config = { receitas: { ...fluxoConfig.receitas, label: entradas }, despesas: { ...fluxoConfig.despesas, label: saidas } };
  const pontos = pontosEntradaSaida(data, tipo);
  return <>
    <ChartContainer config={config} className={`${compacto ? "h-[210px]" : "h-[300px]"} w-full aspect-auto overflow-hidden`} role="img" aria-label={vocabulario === "entradas-saidas" ? (tipo === "line" ? "Totais acumulados de entradas e saídas por dia ou mês" : "Entradas e saídas por dia ou mês em reais") : (tipo === "line" ? "Totais acumulados de receitas e despesas por dia ou mês" : "Entradas e saídas por dia ou mês, apresentadas como receitas e despesas em reais")}>
      <ComposedChart data={pontos} margin={{ top: 18, right: 18, bottom: 8, left: 24 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--rule-soft)" />
        <XAxis dataKey="rotuloEixo" minTickGap={18} interval="preserveStartEnd" {...axisProps} />
        <YAxis width={88} tickFormatter={(value) => fmtBRL(Number(value))} {...axisProps} />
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
    <ul className="sr-only" aria-label={tipo === "line" ? "Totais acumulados do gráfico" : "Valores do gráfico"}>{pontos.map((ponto) => <li key={ponto.data}>{ponto.rotuloTooltip} — {entradas}: {fmtMoneyExact(ponto.entradas)}; {saidas}: {fmtMoneyExact(ponto.saidas)}</li>)}</ul>
  </>;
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

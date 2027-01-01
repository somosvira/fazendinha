/* Seletor compartilhado: atalhos no dropdown, calendário somente para personalizar. */

import { type ReactNode, useRef, useState } from "react";
import { getHoje } from "../lib/hoje";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CalendarDays, Check, ChevronLeft, ChevronRight } from "lucide-react";

export const PT_MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const PT_MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const PT_WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const sameDay = (a: Date | null | undefined, b: Date | null | undefined) =>
  !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const isBefore = (a: Date, b: Date) => startOfDay(a).getTime() < startOfDay(b).getTime();
const isAfter = (a: Date, b: Date) => startOfDay(a).getTime() > startOfDay(b).getTime();
const isBetween = (d: Date, a: Date, b: Date) => {
  const t = startOfDay(d).getTime();
  return t >= startOfDay(a).getTime() && t <= startOfDay(b).getTime();
};
const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const endOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0);

const formatBR = (d: Date | null) => {
  if (!d) return "";
  return `${String(d.getDate()).padStart(2, "0")}/${PT_MONTHS_SHORT[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`;
};

export type DateRange = { start: Date | null; end: Date | null };

export const formatRangeLabel = (range: DateRange | null | undefined): string => {
  if (!range || !range.start || !range.end) return "Personalizado";
  if (sameDay(range.start, range.end)) return formatBR(range.start);
  if (
    range.start.getFullYear() === range.end.getFullYear() &&
    range.start.getMonth() === range.end.getMonth()
  ) {
    return `${String(range.start.getDate()).padStart(2, "0")}–${String(range.end.getDate()).padStart(2, "0")} ${PT_MONTHS_SHORT[range.start.getMonth()]}/${String(range.start.getFullYear()).slice(-2)}`;
  }
  return `${formatBR(range.start)} – ${formatBR(range.end)}`;
};

/** Grade de um mês. Exportada para o seletor de data única (DatePicker.tsx), que passa
 *  `range = { start: dia, end: dia }` e esconde o título (ele tem seus próprios selects de mês/ano). */
export function CalendarMonth({
  year,
  month,
  range,
  hoverEnd,
  onPickDay,
  onHoverDay,
  minDate,
  maxDate,
  onNavigate,
  hideTitle = false,
}: {
  year: number;
  month: number;
  range: DateRange;
  hoverEnd: Date | null;
  onPickDay: (d: Date) => void;
  onHoverDay: (d: Date) => void;
  minDate?: Date;
  maxDate?: Date;
  onNavigate: (date: Date) => void;
  hideTitle?: boolean;
}) {
  const first = new Date(year, month, 1);
  const startDow = first.getDay();
  const start = new Date(year, month, 1 - startDow);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }

  const today = startOfDay(getHoje());

  const rangeStart = range.start;
  const rangeEnd = range.end || hoverEnd;
  const hasFullRange = rangeStart && rangeEnd;
  const lo = hasFullRange ? (isBefore(rangeStart, rangeEnd) ? rangeStart : rangeEnd) : null;
  const hi = hasFullRange ? (isBefore(rangeStart, rangeEnd) ? rangeEnd : rangeStart) : null;

  return (
    <div className="flex flex-col">
      {!hideTitle && <div className="pb-3.5 pt-1 text-center">
        <span className="font-sans text-[17px] tracking-[-0.005em] text-foreground">
          {PT_MONTHS[month]} <span className="tabular-nums text-ink-3">{year}</span>
        </span>
      </div>}
      <div className="grid grid-cols-7 gap-y-0.5">
        {PT_WEEKDAYS.map((w, i) => (
          <div key={i} className="pb-2 pt-1 text-center font-sans text-[10px] uppercase tracking-[0.18em] text-ink-3">
            {w}
          </div>
        ))}
        {days.map((d, i) => {
          const inMonth = d.getMonth() === month;
          if (!inMonth) return <span key={i} aria-hidden="true" className="h-9" />;
          const isStart = !!rangeStart && sameDay(d, rangeStart);
          const isEnd = !!range.end && sameDay(d, range.end);
          const inRange = !!(lo && hi) && isBetween(d, lo, hi);
          const isToday = sameDay(d, today);
          const disabled = (minDate && isBefore(d, minDate)) || (maxDate && isAfter(d, maxDate));
          const isPonta = isStart || isEnd;

          return (
            <button
              key={i}
              type="button"
              className={cn(
                "group/day relative grid h-9 cursor-pointer place-items-center border-0 bg-transparent p-0 font-sans text-[15px] tabular-nums text-foreground",
                (!inMonth || disabled) && "text-[color:var(--ink-mute)]",
                disabled && "cursor-not-allowed",
                // banda do range (pseudo-elemento); nas pontas cobre só meia célula
                (inRange || isPonta) && !(isStart && isEnd) &&
                  "before:absolute before:inset-x-0 before:inset-y-1 before:z-[1] before:bg-card before:content-['']",
                isStart && !isEnd && "before:left-1/2",
                isEnd && !isStart && "before:right-1/2",
              )}
              aria-label={d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
              aria-pressed={isStart || isEnd}
              data-date={isoDate(d)}
              onKeyDown={(event) => {
                const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -d.getDay(), End: 6 - d.getDay() }[event.key];
                if (event.key === "PageUp" || event.key === "PageDown") { event.preventDefault(); onNavigate(new Date(d.getFullYear(), d.getMonth() + (event.key === "PageUp" ? -1 : 1), 1)); return; }
                if (offset == null) return;
                event.preventDefault();
                const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
                if (minDate && isBefore(next, minDate)) return;
                const target = event.currentTarget.closest("[data-calendars]")?.querySelector<HTMLButtonElement>(`button[data-date="${isoDate(next)}"]:not(:disabled)`);
                if (target) target.focus(); else onNavigate(next);
              }}
              disabled={!!disabled}
              onClick={() => onPickDay(d)}
              onMouseEnter={() => onHoverDay(d)}
            >
              <span
                className={cn(
                  "relative z-[2] grid h-7 w-7 place-items-center",
                  isToday && "font-medium underline underline-offset-4",
                  isPonta && "bg-mast text-mast-ink",
                  !isPonta && inMonth && !disabled && "group-hover/day:[outline:1px_solid_var(--ink-3)]",
                )}
              >
                {d.getDate()}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const isoDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const dateFromIso = (iso: string) => iso ? new Date(`${iso}T00:00:00`) : null;

export function buildPresets(today: Date) {
  const t = startOfDay(today);
  const year = t.getFullYear();
  const rolling = (months: number) => ({ start: addMonths(t, 1 - months), end: endOfMonth(t) });
  return [
    { id: "today", label: "Hoje", range: { start: t, end: t } },
    { id: "7d", label: "Últimos 7 dias", range: { start: new Date(year, t.getMonth(), t.getDate() - 6), end: t } },
    { id: "30d", label: "Últimos 30 dias", range: { start: new Date(year, t.getMonth(), t.getDate() - 29), end: t } },
    { id: "1", label: "Mês atual", range: { start: startOfMonth(t), end: endOfMonth(t) } },
    { id: "lastMonth", label: "Mês anterior", range: { start: startOfMonth(addMonths(t, -1)), end: endOfMonth(addMonths(t, -1)) } },
    { id: "3", label: "Últimos 3 meses", range: rolling(3) },
    { id: "6", label: "Últimos 6 meses", range: rolling(6) },
    { id: "12m", label: "Últimos 12 meses", range: rolling(12) },
    { id: "24", label: "Últimos 2 anos", range: rolling(24) },
    { id: "ano-atual", label: "Ano atual", range: { start: new Date(year, 0, 1), end: new Date(year, 11, 31) } },
    { id: "ytd", label: "Ano até hoje", range: { start: new Date(year, 0, 1), end: t } },
    { id: "ano-anterior", label: "Ano anterior", range: { start: new Date(year - 1, 0, 1), end: new Date(year - 1, 11, 31) } },
  ];
}

/** Períodos à frente, a partir de amanhã: para agendas e previsões. */
export function buildPresetsFuturos(today: Date) {
  const t = startOfDay(today);
  const dia = (n: number) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + n);
  const proximoMes = startOfMonth(addMonths(t, 1));
  return [
    { id: "prox-7d", label: "Próximos 7 dias", range: { start: dia(1), end: dia(7) } },
    { id: "prox-15d", label: "Próximos 15 dias", range: { start: dia(1), end: dia(15) } },
    { id: "prox-30d", label: "Próximos 30 dias", range: { start: dia(1), end: dia(30) } },
    { id: "prox-mes", label: "Próximo mês", range: { start: proximoMes, end: endOfMonth(proximoMes) } },
    { id: "prox-90d", label: "Próximos 3 meses", range: { start: dia(1), end: dia(90) } },
  ];
}

export function DateRangePicker({ value, onChange, somenteMes = false, anchor = "left", triggerLabel, triggerClassName, triggerAriaLabel = "Período", showPresets = true, allowAll = false, iconOnly = false, showIcon = false, futuro = false }: {
  value: DateRange;
  onChange: (range: DateRange) => void;
  anchor?: "left" | "right";
  somenteMes?: boolean;
  triggerLabel?: ReactNode;
  triggerClassName?: string;
  triggerAriaLabel?: string;
  showPresets?: boolean;
  allowAll?: boolean;
  iconOnly?: boolean;
  showIcon?: boolean;
  /** Só datas a partir de amanhã, com períodos à frente. */
  futuro?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  const [custom, setCustom] = useState(!showPresets);
  const [draft, setDraft] = useState<DateRange>(value);
  const [step, setStep] = useState<"start" | "end">("start");
  const [hoverEnd, setHoverEnd] = useState<Date | null>(null);
  const [leftView, setLeftView] = useState(() => startOfMonth(value.start ?? getHoje()));
  const presets = futuro ? buildPresetsFuturos(getHoje()) : buildPresets(getHoje());
  const amanha = startOfDay(new Date(getHoje().getFullYear(), getHoje().getMonth(), getHoje().getDate() + 1));
  const minimo = futuro ? amanha : undefined;
  const matched = presets.find(p => sameDay(p.range.start, value.start) && sameDay(p.range.end, value.end));
  const anteriorAoMinimo = minimo && draft.start && isBefore(draft.start, minimo);
  const valid = !!draft.start && !!draft.end && !anteriorAoMinimo && !isAfter(draft.start, draft.end);
  const definirInicio = (start: Date | null) => {
    setDraft({ start, end: start && draft.end && isBefore(draft.end, start) ? null : draft.end });
    if (start) setStep("end");
    setHoverEnd(null);
  };
  // O clique no calendário preenche o campo ativo (o último clicado ou o próximo passo).
  const pickDay = (day: Date) => {
    if (step === "start") {
      definirInicio(day);
    } else if (!draft.start) {
      setDraft({ start: null, end: day });
      setStep("start");
    } else if (!isBefore(day, draft.start)) {
      setDraft({ start: draft.start, end: day });
    }
    setHoverEnd(null);
  };
  const mostrarMes = (date: Date | null) => {
    if (date && (startOfDay(date).getTime() < leftView.getTime() || startOfDay(date).getTime() >= addMonths(leftView, 2).getTime())) setLeftView(startOfMonth(date));
  };
  const limpar = () => { setDraft({ start: null, end: null }); setStep("start"); setHoverEnd(null); };
  const changeOpen = (next: boolean) => {
    if (next) { setCustom(!showPresets); setDraft(value); setStep("start"); setHoverEnd(null); setLeftView(startOfMonth(value.start ?? getHoje())); }
    setOpen(next);
  };
  const navigate = (date: Date) => {
    if (step === "end" && draft.start && isBefore(date, draft.start)) return;
    if (minimo && isBefore(date, minimo)) return;
    setLeftView(startOfMonth(date));
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-calendars] button[data-date="${isoDate(date)}"]:not(:disabled)`)?.focus());
  };
  // O nome do preset sozinho não diz qual intervalo está de fato aplicado —
  // mostra as datas junto (ocultas em telas muito estreitas, onde só o nome
  // já preenche o gatilho) para que o período efetivo fique visível sem abrir.
  const todoPeriodo = !value.start && !value.end && allowAll;
  const personalizadoSelecionado = !todoPeriodo && !matched && !!(value.start || value.end);
  const classePeriodo = "justify-between gap-3 aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-primary";
  const rotulo = triggerLabel ?? (todoPeriodo ? "Todo o período"
    : matched ? <>{matched.label}<span className="hidden text-ink-3 sm:inline"> · {formatRangeLabel(value)}</span></>
    : formatRangeLabel(value));
  // O aria-label substitui o texto visível: sem o intervalo aplicado ele deixaria
  // o leitor de tela anunciar só "Período" (WCAG 2.5.3 — Label in Name).
  const textoAplicado = todoPeriodo ? "Todo o período" : matched ? `${matched.label} · ${formatRangeLabel(value)}` : formatRangeLabel(value);
  const nomeAcessivel = triggerLabel && !iconOnly ? triggerAriaLabel : `${triggerAriaLabel}: ${textoAplicado}`;
  const escolherMes = (data: Date) => {
    onChange({ start: startOfMonth(data), end: endOfMonth(data) });
    setOpen(false);
  };
  return <Popover open={open} onOpenChange={changeOpen}>
    <PopoverTrigger asChild><button ref={triggerRef} data-slot="date-range-trigger" type="button" aria-label={nomeAcessivel} title={iconOnly ? nomeAcessivel : undefined} className={cn("inline-flex min-h-10 max-w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-mast", iconOnly && "size-10 min-w-10 shrink-0 justify-center p-0 max-[900px]:size-11 max-[900px]:min-w-11", triggerClassName)}>
      {iconOnly ? <CalendarDays size={18} strokeWidth={1.8} aria-hidden="true" /> : <>{showIcon && <CalendarDays size={18} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />}<span className="truncate">{rotulo}</span><span aria-hidden="true">▾</span></>}
    </button></PopoverTrigger>
    <PopoverContent ref={painelRef} collisionPadding={12} align={anchor === "right" ? "end" : "start"}
      onCloseAutoFocus={event => { event.preventDefault(); triggerRef.current?.focus(); }}
      className={cn("max-h-[min(680px,85vh,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-contain bg-popover p-4", custom ? "w-[min(540px,calc(100vw-24px))]" : "w-[min(280px,calc(100vw-24px))]")}>
      {somenteMes ? <>
        <div className="mb-2 flex items-center justify-between">
          <Button type="button" variant="ghost" size="icon" aria-label="Ano anterior" disabled={leftView.getFullYear() <= 1900} onClick={() => setLeftView(addMonths(leftView, -12))}><ChevronLeft size={16} /></Button>
          <strong aria-live="polite">{leftView.getFullYear()}</strong>
          <Button type="button" variant="ghost" size="icon" aria-label="Próximo ano" disabled={leftView.getFullYear() >= 2099} onClick={() => setLeftView(addMonths(leftView, 12))}><ChevronRight size={16} /></Button>
        </div>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Meses">
          {PT_MONTHS.map((mes, i) => {
            const data = new Date(leftView.getFullYear(), i, 1);
            const ativo = sameDay(value.start, data);
            return <Button key={mes} type="button" variant={ativo ? "default" : "ghost"} aria-pressed={ativo}
              aria-label={`${mes} de ${leftView.getFullYear()}`} onClick={() => escolherMes(data)}>{mes.slice(0, 3)}</Button>;
          })}
        </div>
        <div className="mt-3 flex justify-end border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={() => escolherMes(getHoje())}>Mês atual</Button>
        </div>
      </> : !custom ? <div className="flex flex-col gap-1" role="group" aria-label="Períodos predefinidos">
        {allowAll && <Button type="button" variant="ghost" aria-pressed={todoPeriodo} className={classePeriodo} onClick={() => { onChange({ start: null, end: null }); setOpen(false); }}>Todo o período{todoPeriodo && <Check size={16} aria-hidden="true" />}</Button>}
        {presets.map(p => <Button type="button" variant="ghost" key={p.id} aria-pressed={matched?.id === p.id} className={classePeriodo} onClick={() => { onChange(p.range); setOpen(false); }}>{p.label}{matched?.id === p.id && <Check size={16} aria-hidden="true" />}</Button>)}
        <Button type="button" variant="outline" aria-pressed={personalizadoSelecionado} className={classePeriodo} onClick={() => {
          // A última opção pode exigir rolagem. O calendário começa pelos campos de data.
          if (painelRef.current) painelRef.current.scrollTop = 0;
          setCustom(true); setDraft(value); setStep("start");
        }}>Período personalizado{personalizadoSelecionado && <Check size={16} aria-hidden="true" />}</Button>
      </div> : <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-sans text-xl">Período personalizado</h3>
          <Button type="button" variant="ghost" disabled={!draft.start && !draft.end} onClick={limpar}>Limpar</Button>
        </div>
        {/* Só leitor de tela: o passo ativo e o intervalo em formação já aparecem nos campos e no calendário. */}
        <p role="status" className="sr-only">{step === "start" ? "Escolha a data inicial." : "Escolha a data final, igual ou posterior ao início."} {draft.start ? formatBR(draft.start) : "Início a escolher"} a {draft.end ? formatBR(draft.end) : "Fim a escolher"}.</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">1. Data inicial<input autoFocus type="date" aria-label="Data inicial" min={minimo ? isoDate(minimo) : undefined} value={draft.start ? isoDate(draft.start) : ""} onFocus={() => { setStep("start"); mostrarMes(draft.start); }} onClick={() => { setStep("start"); mostrarMes(draft.start); }} onChange={event => { const start = dateFromIso(event.target.value); definirInicio(start); if (start) setLeftView(startOfMonth(start)); }} className={cn("mt-1 block min-h-10 w-full rounded-lg border bg-card px-2 [&::-webkit-calendar-picker-indicator]:hidden", step === "start" ? "border-foreground ring-1 ring-foreground" : "border-border")} /></label>
          <label className="text-sm">2. Data final<input type="date" aria-label="Data final" min={draft.start ? isoDate(draft.start) : minimo ? isoDate(minimo) : undefined} value={draft.end ? isoDate(draft.end) : ""} onFocus={() => { setStep("end"); mostrarMes(draft.end); }} onClick={() => { setStep("end"); mostrarMes(draft.end); }} onChange={event => { const end = dateFromIso(event.target.value); setDraft({ ...draft, end }); mostrarMes(end); }} className={cn("mt-1 block min-h-10 w-full rounded-lg border bg-card px-2 [&::-webkit-calendar-picker-indicator]:hidden", step === "end" ? "border-foreground ring-1 ring-foreground" : "border-border")} /></label>
        </div>
        <div className="flex justify-between"><Button type="button" variant="outline" aria-label="Mês anterior" disabled={!!minimo && leftView.getTime() <= startOfMonth(minimo).getTime()} onClick={() => setLeftView(addMonths(leftView, -1))}>‹</Button><Button type="button" variant="outline" aria-label="Próximo mês" onClick={() => setLeftView(addMonths(leftView, 1))}>›</Button></div>
        <div data-calendars className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {[leftView, addMonths(leftView, 1)].map(view => <CalendarMonth key={isoDate(view)} year={view.getFullYear()} month={view.getMonth()} range={draft} hoverEnd={hoverEnd} minDate={step === "end" && draft.start ? draft.start : minimo} onNavigate={navigate} onPickDay={pickDay} onHoverDay={day => { if (step === "end" && draft.start && !isBefore(day, draft.start)) setHoverEnd(day); }} />)}
        </div>
        {anteriorAoMinimo ? <p role="alert" className="text-sm text-destructive">Escolha uma data inicial a partir de amanhã.</p>
          : draft.start && draft.end && !valid && <p role="alert" className="text-sm text-destructive">A data final deve ser igual ou posterior à data inicial.</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button type="button" disabled={!valid} onClick={() => { if (valid) { onChange(draft); setOpen(false); } }}>Aplicar período</Button></div>
      </div>}
    </PopoverContent>
  </Popover>;
}

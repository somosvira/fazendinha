import { ContextoModaisFicha } from "@/components/ModalTerrano";
import { SelectCampo } from "@/financeiro/SelectCampo";
/* Seletor de data única no visual do DateRangePicker: campo digitável (dd/mm/aaaa, com as
 * barras inseridas sozinhas) + botão que abre o mesmo calendário, com selects de mês e ano
 * para saltar longe (data de nascimento de anos atrás). Substitui o <input type="date">
 * nativo, que muda de cara a cada navegador. Valor sempre "aaaa-mm-dd" (ou "" vazio). */

import { useContext, useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { getHoje } from "../lib/hoje";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Input } from "./ui/input";
import { CalendarMonth, dateFromIso, isoDate, PT_MONTHS } from "./DateRangePicker";

/** "2026-05-01" → "01/05/2026"; "" → "". */
export function formatarDataDigitada(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : "";
}

/** Texto digitado → "aaaa-mm-dd", ou null se ainda não é uma data completa e válida.
 *  Aceita "dd/mm/aaaa" e também "aaaa-mm-dd" (colar de outro lugar). */
export function interpretarDataDigitada(texto: string): string | null {
  const t = texto.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  const partes = iso ? { a: iso[1], m: iso[2], d: iso[3] } : br ? { a: br[3], m: br[2], d: br[1] } : null;
  if (!partes) return null;
  const data = new Date(Number(partes.a), Number(partes.m) - 1, Number(partes.d));
  if (data.getFullYear() !== Number(partes.a) || data.getMonth() !== Number(partes.m) - 1 || data.getDate() !== Number(partes.d)) return null;
  return `${partes.a}-${partes.m}-${partes.d}`;
}

/** Máscara progressiva: só dígitos, barras depois do dia e do mês ("0105" → "01/05"). */
function mascarar(texto: string): string {
  if (/^\d{4}-/.test(texto)) return texto.slice(0, 10); // ISO colado: deixa como está
  const d = texto.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export function DatePicker({ id, value, onChange, min, max, disabled = false, required, className, popoverClassName, somenteIcone = false, abrirNoCampo = false, ...aria }: {
  id?: string;
  /** Só o botão do calendário, sem o campo digitável (cabeçalhos com pouco espaço).
   *  O dia escolhido vai no nome acessível e na dica do botão. */
  somenteIcone?: boolean;
  /** Nas planilhas o clique mantém a digitação e Enter leva o foco aos dias. */
  abrirNoCampo?: boolean;
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  popoverClassName?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const ficha = useContext(ContextoModaisFicha);
  const [texto, setTexto] = useState(() => formatarDataDigitada(value));
  const rascunho = useRef<{ iso: string | null; limpouNaGrade: boolean } | null>(null);
  const [aberto, setAberto] = useState<false | "icone" | "campo" | "teclado">(false);
  const diasRef = useRef<HTMLDivElement>(null);
  const selecionada = dateFromIso(value);
  const [vista, setVista] = useState(() => selecionada ?? getHoje());
  const inputRef = useRef<HTMLInputElement>(null);
  const erroId = useId();
  const [conferido, setConferido] = useState(false);
  const validar = (digitado: string) => {
    if (!digitado.trim()) return "";
    const iso = interpretarDataDigitada(digitado);
    if (!iso) return "Informe uma data válida no formato dd/mm/aaaa.";
    if (min && iso < min) return `Informe uma data a partir de ${formatarDataDigitada(min)}.`;
    if (max && iso > max) return `Informe uma data até ${formatarDataDigitada(max)}.`;
    return "";
  };
  const erro = validar(texto);
  useEffect(() => { inputRef.current?.setCustomValidity(erro); }, [erro]);
  useEffect(() => {
    const campo = inputRef.current;
    const formulario = campo?.form;
    if (!campo || !formulario || !erro || disabled) return;
    // Formulários com validação própria também precisam conferir a entrada digitada.
    const conferir = (evento: Event) => {
      evento.preventDefault();
      evento.stopPropagation();
      campo.reportValidity();
      campo.focus();
    };
    formulario.addEventListener("submit", conferir, true);
    return () => formulario.removeEventListener("submit", conferir, true);
  }, [erro, disabled]);
  const minDate = min ? dateFromIso(min) ?? undefined : undefined;
  const maxDate = max ? dateFromIso(max) ?? undefined : undefined;

  // Uma alteração externa substitui a edição. Só a limpeza emitida pela própria
  // grade mantém o texto incompleto ou fora dos limites para o usuário corrigir.
  useEffect(() => {
    if (!value && rascunho.current?.limpouNaGrade) {
      rascunho.current.limpouNaGrade = false;
      return;
    }
    rascunho.current = null;
    setTexto(formatarDataDigitada(value));
  }, [value]);

  // Corrigir a outra ponta do período pode liberar a data digitada antes.
  // O formulário precisa receber o mesmo dia que passou a exibir como válido.
  useEffect(() => {
    const iso = rascunho.current?.iso;
    if (!iso || erro || disabled || somenteIcone) return;
    rascunho.current = null;
    if (iso !== value) onChange(iso);
  }, [erro, disabled, somenteIcone, value, onChange]);

  const digitar = (bruto: string) => {
    if (abrirNoCampo) setAberto(false);
    const mascarado = mascarar(bruto);
    const iso = interpretarDataDigitada(mascarado);
    const invalido = !!validar(mascarado);
    rascunho.current = invalido ? { iso, limpouNaGrade: abrirNoCampo && !!value } : null;
    setTexto(iso && /^\d{4}-/.test(mascarado) ? formatarDataDigitada(iso) : mascarado);
    if (iso && !invalido) onChange(iso);
    // Na grade a linha precisa perder o estado de pronta já na primeira
    // alteração incompleta, mesmo ao sobrescrever a data sem apagá-la antes.
    else if (!mascarado || (abrirNoCampo && value)) onChange("");
  };

  const escolher = (dia: Date) => {
    const iso = isoDate(dia);
    rascunho.current = null;
    setTexto(formatarDataDigitada(iso));
    onChange(iso);
    setAberto(false);
    inputRef.current?.focus();
  };

  const abrir = (proximo: boolean, origem: "icone" | "campo" | "teclado" = "icone") => {
    if (proximo) {
      const referencia = selecionada ?? getHoje();
      setVista(minDate && referencia < minDate ? minDate : maxDate && referencia > maxDate ? maxDate : referencia);
    }
    setAberto(proximo && origem);
  };

  const focarDia = () => {
    const dia = diasRef.current?.querySelector<HTMLButtonElement>(`button[data-date="${isoDate(vista)}"]:enabled`)
      ?? diasRef.current?.querySelector<HTMLButtonElement>("button[data-date]:enabled");
    dia?.focus();
    return !!dia;
  };

  const anoAtual = getHoje().getFullYear();
  const anoFinal = maxDate ? maxDate.getFullYear() : anoAtual + 5;
  const anoInicial = minDate ? minDate.getFullYear() : anoAtual - 40;
  const anos: number[] = [];
  for (let a = anoFinal; a >= anoInicial; a--) anos.push(a);
  if (!anos.includes(vista.getFullYear())) anos.push(vista.getFullYear());
  const mudarVista = (ano: number, mes: number) => setVista(new Date(ano, mes, 1));
  const hoje = getHoje();
  const hojePermitido = !(minDate && isoDate(hoje) < isoDate(minDate)) && !(maxDate && isoDate(hoje) > isoDate(maxDate));

  const calendario = <PopoverContent
      onOpenAutoFocus={e => {
        if (!abrirNoCampo || somenteIcone) return;
        if (aberto === "campo" || focarDia()) e.preventDefault();
      }}
      onInteractOutside={e => {
        if (abrirNoCampo && e.target === inputRef.current) e.preventDefault();
      }}
      onEscapeKeyDown={() => { if (abrirNoCampo) inputRef.current?.focus(); }}
      onCloseAutoFocus={e => {
        // Ao digitar ou passar para outra célula, o ícone não deve roubar o foco.
        if (abrirNoCampo && !somenteIcone) e.preventDefault();
      }}
      align="end" collisionPadding={12} className={cn("max-h-[var(--radix-popover-content-available-height)] w-[min(300px,calc(100vw-24px))] overflow-y-auto bg-background p-4", ficha && "z-[1350]", popoverClassName)}>
        <div className="mb-3 flex items-center gap-1.5">
          <Button type="button" variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => mudarVista(vista.getFullYear(), vista.getMonth() - 1)}><ChevronLeft size={16} /></Button>
          <SelectCampo aria-label="Mês" value={vista.getMonth()} onValueChange={(valorSelecionado) => mudarVista(vista.getFullYear(), Number(valorSelecionado))} className="min-w-0 flex-1 rounded-md border border-border bg-card px-1.5 py-1 font-sans text-[15px]">
            {PT_MONTHS.map((nome, i) => <option key={nome} value={i}>{nome}</option>)}
          </SelectCampo>
          <SelectCampo aria-label="Ano" value={vista.getFullYear()} onValueChange={(valorSelecionado) => mudarVista(Number(valorSelecionado), vista.getMonth())} className="rounded-md border border-border bg-card px-1.5 py-1 font-sans text-[15px] tabular-nums">
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </SelectCampo>
          <Button type="button" variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => mudarVista(vista.getFullYear(), vista.getMonth() + 1)}><ChevronRight size={16} /></Button>
        </div>
        <div data-calendars ref={diasRef}>
          <CalendarMonth
            hideTitle
            year={vista.getFullYear()}
            month={vista.getMonth()}
            range={{ start: selecionada, end: selecionada }}
            hoverEnd={null}
            minDate={minDate}
            maxDate={maxDate}
            onPickDay={escolher}
            onHoverDay={() => undefined}
            onNavigate={(data) => setVista(new Date(data.getFullYear(), data.getMonth(), 1))}
          />
        </div>
        <div className="mt-3 flex justify-between gap-2 border-t border-border pt-3">
          <Button type="button" variant="ghost" disabled={!value || required} onClick={() => { digitar(""); setAberto(false); if (abrirNoCampo) inputRef.current?.focus(); }}>Limpar</Button>
          <Button type="button" variant="outline" disabled={!hojePermitido} onClick={() => escolher(hoje)}>Hoje</Button>
        </div>
      </PopoverContent>;

  if (somenteIcone) {
    const nome = [aria["aria-label"] ?? "Data", value ? formatarDataDigitada(value) : null].filter(Boolean).join(": ");
    return <Popover open={!!aberto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="icon" id={id} disabled={disabled} aria-label={nome} title={nome} className={cn("size-10 shrink-0 rounded-lg", className)}>
          <CalendarDays size={18} aria-hidden />
        </Button>
      </PopoverTrigger>
      {calendario}
    </Popover>;
  }

  return <div className={cn("relative", className)}>
    <div className="relative">
    <Input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="dd/mm/aaaa"
      required={required}
      disabled={disabled}
      value={texto}
      onChange={(e) => digitar(e.target.value)}
      aria-haspopup={abrirNoCampo ? "dialog" : undefined}
      onClick={e => {
        if (!abrirNoCampo || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.currentTarget.matches(":disabled")) return;
        e.currentTarget.focus();
        if (!aberto) abrir(true, "campo");
      }}
      onKeyDown={e => {
        if (!abrirNoCampo || e.key !== "Enter" || e.defaultPrevented || e.nativeEvent.isComposing ||
            e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.currentTarget.matches(":disabled")) return;
        e.preventDefault();
        if (aberto) focarDia();
        else abrir(true, "teclado");
      }}
      onPaste={() => { if (abrirNoCampo) setAberto(false); }}
      onBlur={() => setConferido(true)}
      onInvalid={() => setConferido(true)}
      className="block w-full rounded-lg border border-border bg-card p-2.5 pr-11 font-normal tabular-nums disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-3 aria-[invalid=true]:border-destructive"
      {...aria}
      aria-invalid={conferido && erro ? true : aria["aria-invalid"]}
      aria-describedby={[aria["aria-describedby"], conferido && erro ? erroId : null].filter(Boolean).join(" ") || undefined}
    />
    <Popover open={!!aberto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <button type="button" disabled={disabled} tabIndex={abrirNoCampo ? -1 : undefined} aria-label="Abrir calendário" className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-lg text-ink-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50">
          <CalendarDays size={17} />
        </button>
      </PopoverTrigger>
      {calendario}
    </Popover>
    </div>
    {conferido && erro && <p id={erroId} className="mt-1 text-xs text-destructive" role="status">{erro}</p>}
  </div>;
}

/* Filtro de MÊS ÚNICO para o Dashboard.
 *
 * O relatório é regime de caixa mensal — filtra um mês por vez (sem períodos
 * arbitrários). Devolve um DateRange encaixado no mês (start = 1º dia, end =
 * último dia), que é o que o servidor espera em ?from=&to=. Navega mês a mês
 * com as setas ‹ › ou pulando pelo dropdown.
 */

import type { DateRange } from "./DateRangePicker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const startOfMonth = (y: number, m: number) => new Date(y, m, 1);
const endOfMonth = (y: number, m: number) => new Date(y, m + 1, 0); // dia 0 do mês seguinte = último dia

type Mes = { y: number; m: number; label: string; key: string };

function mesesEntre(min: Date, max: Date): Mes[] {
  const out: Mes[] = [];
  let y = min.getFullYear();
  let m = min.getMonth();
  while (y < max.getFullYear() || (y === max.getFullYear() && m <= max.getMonth())) {
    out.push({ y, m, label: `${MES[m]}/${String(y).slice(-2)}`, key: `${y}-${m}` });
    m++;
    if (m > 11) { m = 0; y++; }
  }
  return out;
}

export function MonthRangePicker({ value, onChange, min, max, rotulo = "Mês", formatarMes }: {
  value: DateRange;
  onChange: (r: DateRange) => void;
  min: Date;
  max: Date;
  rotulo?: string;
  formatarMes?: (data: Date) => string;
}) {
  const meses = mesesEntre(min, max);
  const texto = (mo: Mes) => formatarMes?.(startOfMonth(mo.y, mo.m)) ?? mo.label;
  // Mês atual = o do início do range (o fim é sempre o mesmo mês agora).
  const curKey = value.start ? `${value.start.getFullYear()}-${value.start.getMonth()}` : meses[meses.length - 1].key;
  const idx = Math.max(0, meses.findIndex((mo) => mo.key === curKey));
  const cur = meses[idx] ?? meses[meses.length - 1];

  const irPara = (mo: Mes) => onChange({ start: startOfMonth(mo.y, mo.m), end: endOfMonth(mo.y, mo.m) });

  // Segmented control coeso: ícone · ‹ · mês · ›, tudo dentro de uma moldura só
  // com divisores internos (mesma linguagem dos cards do dashboard). Antes eram
  // peças soltas (ícone quadrado + setas arredondadas + trigger) desalinhadas.
  const navBtn =
    "grid h-10 w-10 flex-none place-items-center border-l border-border text-[17px] leading-none text-ink-2 transition-colors hover:bg-[color:var(--rule-soft)] disabled:pointer-events-none disabled:opacity-35";

  return (
    <div className="inline-flex items-stretch overflow-hidden rounded-lg border border-border bg-card" role="group" aria-label={`Selecionar ${rotulo.toLocaleLowerCase("pt-BR")}`}>
      <span
        className="grid h-10 w-10 flex-none place-items-center text-ink-2"
        title={rotulo}
        aria-hidden="true"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4.5" width="18" height="16" rx="2" />
          <path d="M3 9h18" />
          <path d="M8 2.5v4M16 2.5v4" />
        </svg>
      </span>
      <button
        type="button"
        className={navBtn}
        onClick={() => idx > 0 && irPara(meses[idx - 1])}
        disabled={idx <= 0}
        aria-label="Mês anterior"
      >
        ‹
      </button>
      {/* dropdown = primitivo Radix (popup estilizado); label como children →
          visível já no primeiro paint (Radix só resolve na hidratação) */}
      <Select
        value={cur.key}
        onValueChange={(key) => {
          const mo = meses.find((x) => x.key === key);
          if (mo) irPara(mo);
        }}
      >
        <SelectTrigger
          aria-label={rotulo}
          className="min-h-10 min-w-[104px] justify-center gap-2.5 rounded-none border-0 border-l border-border px-3.5 font-sans text-[15px] font-medium tabular-nums"
        >
          <SelectValue>{texto(cur)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {meses.map((mo) => <SelectItem key={mo.key} value={mo.key}>{texto(mo)}</SelectItem>)}
        </SelectContent>
      </Select>
      <button
        type="button"
        className={navBtn}
        onClick={() => idx < meses.length - 1 && irPara(meses[idx + 1])}
        disabled={idx >= meses.length - 1}
        aria-label="Próximo mês"
      >
        ›
      </button>
    </div>
  );
}

import { useRef, type ReactNode } from "react";
import { Milk } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { DateRangePicker, dateFromIso, isoDate } from "@/components/DateRangePicker";
import { hojeOperacional } from "./modelo";
import "./historico-produtivo.css";

export function VazioProducao({ children }: { children: ReactNode }) {
  return <div className="producao-ficha-vazio" role="status"><Milk size={28} aria-hidden="true"/><strong>{children}</strong></div>;
}
export function DetalheProducao({ titulo, children, fechar }: { titulo: string; children: ReactNode; fechar: () => void }) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  return <ModalTerrano titulo={titulo} icone={Milk} largura="ampla" className="producao-detalhe-dialog" refTitulo={tituloRef} onOpenAutoFocus={e => { e.preventDefault(); tituloRef.current?.focus(); }} onFechar={fechar}><div className="producao-detalhe-corpo">{children}</div></ModalTerrano>;
}
export function PeriodoProducao({ periodo, onChange, rotulo }: { periodo: { inicio: string; fim: string }; onChange: (p: { inicio: string; fim: string }) => void; rotulo: string }) {
  return <DateRangePicker anchor="right" triggerLabel="Período" triggerAriaLabel={`${rotulo}: ${periodo.inicio.split("-").reverse().join("/")} a ${periodo.fim.split("-").reverse().join("/")}`} value={{ start: dateFromIso(periodo.inicio), end: dateFromIso(periodo.fim) }} onChange={({ start, end }) => {
    if (!start || !end) return;
    const fim = isoDate(end) > hojeOperacional() ? hojeOperacional() : isoDate(end);
    onChange({ inicio: isoDate(start), fim });
  }}/>;
}

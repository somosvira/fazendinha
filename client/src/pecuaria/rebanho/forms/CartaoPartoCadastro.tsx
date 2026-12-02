import { CalendarDays, ClipboardList, Link2, Pencil, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { referenciaParto } from "../reproducao/IdentificarParto";

const mesAbreviado = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

export function CartaoPartoCadastro({ data, estimada, titulo, descricao, acompanhado, onRever, onRemover }: {
  data?: string | null;
  estimada?: boolean;
  titulo: string;
  descricao: string;
  acompanhado?: boolean;
  onRever?: (acionador: HTMLElement) => void;
  onRemover: () => void;
}) {
  const tipo = acompanhado ? "Parto acompanhado" : "Parto anterior";
  const Icone = acompanhado ? ClipboardList : Link2;
  const dataCompleta = data?.length === 10 ? new Date(`${data}T00:00:00Z`) : null;
  return <Card asChild className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-lg px-3 py-3 shadow-none sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-4">
    <article aria-label={`${tipo} · ${titulo}`}>
      <div aria-hidden="true" className="grid min-w-12 justify-items-center rounded-md bg-muted px-2 py-1.5 leading-tight text-mast">
        {dataCompleta ? <>
          <span className="text-xs font-semibold uppercase">{mesAbreviado.format(dataCompleta).replace(".", "")}</span>
          <strong className="text-xl">{dataCompleta.getUTCDate()}</strong>
          <span className="text-xs">{dataCompleta.getUTCFullYear()}</span>
        </> : <CalendarDays size={19} />}
      </div>
      <div className="grid min-w-0 gap-1">
        <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-mast">
          <Icone size={14} aria-hidden />{tipo}
          <span className={dataCompleta && !estimada ? "sr-only" : "font-normal text-ink-3"}>
            {referenciaParto(data)}{estimada && " · estimado"}
          </span>
        </p>
        <strong className="break-words">{titulo}</strong>
        <p className="text-sm text-ink-3">{descricao}</p>
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-1 sm:col-start-3">
        {onRever && <Button type="button" variant="outline" onClick={evento => onRever(evento.currentTarget)}><Pencil size={14} aria-hidden />Rever vínculo</Button>}
        <button type="button" aria-label={`Remover ${acompanhado ? tipo.toLowerCase() : titulo} do rascunho`} title="Remover do rascunho" className="grid min-h-11 min-w-11 place-items-center rounded-md text-ink-3 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={onRemover}><Trash2 size={16} aria-hidden /></button>
      </div>
    </article>
  </Card>;
}

import { useId } from "react";
import { Button } from "../../../financeiro/financeiro-ui";

export const ANIMAIS_POR_PAGINA = 6;

export type ItemSelecaoAnimal = {
  id: string;
  nome: string;
  detalhe: string;
  origem: string;
  impedimento?: string;
};

export function ListaSelecaoAnimal({ rotulo, colunas, itens, selecionado, onSelecionar }: {
  rotulo: string;
  colunas: [string, string, string];
  itens: ItemSelecaoAnimal[];
  selecionado?: string;
  onSelecionar: (id: string) => void;
}) {
  const grupo = useId();
  if (!itens.length) return <p>Nenhum resultado encontrado.</p>;
  return <div role="radiogroup" aria-label={rotulo}>
    <div aria-hidden="true" className="hidden grid-cols-[1.2fr_0.8fr_1fr] gap-3 px-12 py-2 text-sm font-semibold sm:grid">
      {colunas.map(coluna => <span key={coluna}>{coluna}</span>)}
    </div>
    {itens.map(item => <label key={item.id} className={`flex min-h-14 items-center gap-3 rounded-md border border-border px-3 py-2 text-sm ${item.impedimento ? "cursor-not-allowed text-ink-3" : selecionado === item.id ? "cursor-pointer bg-teal-50" : "cursor-pointer hover:bg-muted"}`}>
      <input type="radio" name={grupo} checked={selecionado === item.id} disabled={!!item.impedimento} onChange={() => onSelecionar(item.id)} />
      <span className="min-w-0 flex-1">
        <span className="grid gap-1 sm:grid-cols-[1.2fr_0.8fr_1fr] sm:gap-3">
          <strong className="break-words">{item.nome}</strong><span className="break-words">{item.detalhe}</span><span>{item.origem}</span>
        </span>
        {item.impedimento && <span className="mt-1 block text-xs">{item.impedimento}</span>}
      </span>
    </label>)}
  </div>;
}

export function PaginacaoSelecaoAnimal({ pagina, total, onMudar }: {
  pagina: number;
  total: number;
  onMudar: (pagina: number) => void;
}) {
  if (!total) return null;
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
    <span>{(pagina - 1) * ANIMAIS_POR_PAGINA + 1}–{Math.min(pagina * ANIMAIS_POR_PAGINA, total)} de {total}</span>
    <div className="flex gap-2">
      <Button type="button" secondary disabled={pagina === 1} onClick={() => onMudar(pagina - 1)}>Anterior</Button>
      <Button type="button" secondary disabled={pagina * ANIMAIS_POR_PAGINA >= total} onClick={() => onMudar(pagina + 1)}>Próxima</Button>
    </div>
  </div>;
}

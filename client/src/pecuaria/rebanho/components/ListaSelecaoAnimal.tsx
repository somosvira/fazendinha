import { useId } from "react";
import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";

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

export function PaginacaoSelecaoAnimal({ pagina, total, onMudar, rotulo = "Paginação de animais", substantivo }: {
  pagina: number;
  total: number;
  onMudar: (pagina: number) => void;
  rotulo?: string;
  substantivo?: string;
}) {
  if (!total) return null;
  return <PaginacaoTerrano pagina={pagina} total={total} totalPaginas={Math.ceil(total / ANIMAIS_POR_PAGINA)}
    porPagina={ANIMAIS_POR_PAGINA} rotulo={rotulo} substantivo={substantivo} onPagina={onMudar} />;
}

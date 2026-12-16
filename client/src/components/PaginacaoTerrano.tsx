import { useEffect, useId, useRef } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { cn } from "@/lib/utils";
import { modoAppAtivo } from "@/lib/modoApp";
import {
  Pagination, PaginationContent, PaginationEllipsis, PaginationItem,
  PaginationLink, PaginationNext, PaginationPrevious,
} from "./ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

export const TAMANHOS_PAGINACAO = [10, 15, 25, 50] as const;

export type PaginacaoTerranoProps = {
  pagina: number;
  totalPaginas: number;
  total: number;
  porPagina: number;
  rotulo: string;
  substantivo?: string;
  onPagina: (pagina: number) => void;
  onPorPagina?: (tamanho: number) => void;
  opcoesPorPagina?: readonly number[];
  idSelect?: string;
  limiteOpcoes?: number;
  className?: string;
  carregando?: boolean;
  compacta?: boolean;
  ocultarControlesPaginaUnica?: boolean;
  ocultarResumoPaginaUnica?: boolean;
  /** Só anterior/páginas/próxima, sem contagem nem seletor de tamanho. */
  somenteControles?: boolean;
};

function numerosVisiveis(pagina: number, total: number, compacta: boolean): (number | string)[] {
  if (compacta) {
    const inicio = Math.max(1, Math.min(pagina - 1, total - 2));
    return Array.from({ length: Math.min(3, total) }, (_, i) => inicio + i);
  }
  if (total <= 6) return Array.from({ length: total }, (_, indice) => indice + 1);
  const numeros = [1, ...[pagina - 1, pagina, pagina + 1].filter(n => n > 1 && n < total), total];
  return numeros.flatMap((numero, indice): (number | string)[] => {
    const anterior = numeros[indice - 1] ?? numero;
    if (numero - anterior === 2) return [anterior + 1, numero];
    if (numero - anterior > 2) return [`lacuna-${numero}`, numero];
    return [numero];
  });
}

/**
 * Quais partes da paginação aparecem — a regra única do sistema e do app:
 *
 * 1. Lista que cabe numa página do menor tamanho não mostra nada: nem contagem,
 *    nem seletor de itens por página.
 * 2. No app do celular, a paginação só existe quando há outra página, e nunca
 *    com o seletor de itens por página (o app não escolhe tamanho).
 * 3. Fora disso: as setas aparecem com mais de uma página (ou sempre, se a tela
 *    pedir `ocultarControlesPaginaUnica={false}`); a contagem também numa página
 *    só, salvo `ocultarResumoPaginaUnica`; o seletor quando a tela o oferece.
 *
 * `null` = não renderizar nada.
 */
export function partesPaginacao({ paginas, total, opcoesPorPagina, app, temSeletor, ocultarControlesPaginaUnica = true, ocultarResumoPaginaUnica = false }: {
  paginas: number; total: number; opcoesPorPagina: readonly number[]; app: boolean; temSeletor: boolean;
  ocultarControlesPaginaUnica?: boolean; ocultarResumoPaginaUnica?: boolean;
}): { resumo: boolean; controles: boolean; seletor: boolean } | null {
  const variasPaginas = paginas > 1;
  if (!variasPaginas && total <= Math.min(...opcoesPorPagina)) return null;
  if (app) return variasPaginas ? { resumo: total > 0, controles: true, seletor: false } : null;
  const resumo = total > 0 ? variasPaginas || !ocultarResumoPaginaUnica : !ocultarControlesPaginaUnica;
  const controles = variasPaginas || !ocultarControlesPaginaUnica;
  return resumo || controles || temSeletor ? { resumo, controles, seletor: temSeletor } : null;
}

export function PaginacaoTerrano({
  pagina, totalPaginas, total, porPagina, rotulo, substantivo, onPagina, onPorPagina,
  opcoesPorPagina = TAMANHOS_PAGINACAO, idSelect, limiteOpcoes = Infinity, className, carregando = false,
  compacta = false, ocultarControlesPaginaUnica = true, ocultarResumoPaginaUnica = false, somenteControles = false,
}: PaginacaoTerranoProps) {
  const idGerado = useId();
  const idTamanho = idSelect ?? idGerado;
  const idSalto = `${idTamanho}-salto`;
  const salto = useRef<HTMLInputElement>(null);
  const paginas = Math.max(1, totalPaginas);
  const atual = Math.max(1, Math.min(pagina, paginas));
  const primeira = (atual - 1) * porPagina + 1;
  const ultima = Math.min(atual * porPagina, total);
  const partes = partesPaginacao({ paginas, total, opcoesPorPagina, app: modoAppAtivo(), temSeletor: !!onPorPagina && !somenteControles, ocultarControlesPaginaUnica, ocultarResumoPaginaUnica });
  const mudarPorPagina = partes?.seletor ? onPorPagina : undefined;
  useEffect(() => {
    if (salto.current) salto.current.value = String(atual);
  }, [atual]);
  if (!partes) return null;
  const { resumo: mostrarResumo, controles: mostrarControles } = partes;

  const mover = (destino: number) => {
    if (!carregando && destino !== atual && destino >= 1 && destino <= paginas) onPagina(destino);
  };

  return (
    <Pagination aria-label={rotulo} className={cn("@container items-center justify-between gap-x-3 gap-y-2 text-sm tabular-nums", compacta ? "flex-nowrap gap-x-2" : "flex-wrap", className)}>
      {mostrarResumo && !somenteControles && <span className={cn("whitespace-nowrap text-ink-3", compacta && "text-xs")} aria-live={carregando ? "off" : "polite"}>
        {total ? `${primeira.toLocaleString("pt-BR")}–${ultima.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")}` : "0"}{substantivo && (compacta ? <span className="hidden @[640px]:inline">{` ${substantivo}`}</span> : ` ${substantivo}`)}
      </span>}
      {mudarPorPagina && <div className="flex shrink-0 items-center gap-2">
        <label htmlFor={idTamanho} className={cn("text-xs font-medium", compacta && "sr-only @[640px]:not-sr-only")}>Itens por página</label>
        <Select value={String(porPagina)} disabled={carregando} onValueChange={valor => {
          const tamanho = Number(valor);
          if (opcoesPorPagina.includes(tamanho) && tamanho !== porPagina) mudarPorPagina(tamanho);
        }}>
          <SelectTrigger id={idTamanho} aria-label="Itens por página" className="h-9 min-w-16 bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent pesquisavel={false} className="z-[1500] min-w-16">
            {[...new Set([...opcoesPorPagina, porPagina])].sort((a, b) => a - b).map(tamanho => (
              <SelectItem key={tamanho} value={String(tamanho)} data-value={String(tamanho)}>{tamanho}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>}
      {paginas > limiteOpcoes && <form className="flex items-center gap-2" onSubmit={evento => {
        evento.preventDefault();
        const destino = salto.current?.valueAsNumber;
        if (destino !== undefined && Number.isSafeInteger(destino)) mover(destino);
      }}>
        <label className="sr-only" htmlFor={idSalto}>Ir para a página</label>
        <Input id={idSalto} ref={salto} type="number" inputMode="numeric" min={1} max={paginas}
          step={1} required defaultValue={atual} disabled={carregando} className="h-9 w-20" />
        <Button variant="outline" type="submit" disabled={carregando}>Ir</Button>
      </form>}
      {mostrarControles && <PaginationContent className={cn("ml-auto shrink-0", compacta && "gap-0")}>
        <PaginationItem>
          <PaginationPrevious mostrarTexto={!compacta} className={compacta ? "max-sm:size-9" : undefined} aria-label="Anterior" aria-disabled={carregando || atual === 1} onClick={() => mover(atual - 1)} />
        </PaginationItem>
        {numerosVisiveis(atual, paginas, compacta).map(numero => (
          <PaginationItem key={numero} className={compacta ? "hidden @[480px]:block" : "hidden min-[541px]:block"}>
            {typeof numero === "number" ? (
              <PaginationLink isActive={atual === numero} aria-disabled={carregando} aria-label={`Página ${numero}`} onClick={() => mover(numero)}>
                {numero}
              </PaginationLink>
            ) : <PaginationEllipsis className="w-5" />}
          </PaginationItem>
        ))}
        <PaginationItem className={cn("whitespace-nowrap px-1 text-xs", compacta ? "@[480px]:hidden" : "min-[541px]:hidden")} aria-label={`Página ${atual} de ${paginas}`}>
          {atual} de {paginas}
        </PaginationItem>
        <PaginationItem>
          <PaginationNext mostrarTexto={!compacta} className={compacta ? "max-sm:size-9" : undefined} aria-label="Próxima" aria-disabled={carregando || atual === paginas} onClick={() => mover(atual + 1)} />
        </PaginationItem>
      </PaginationContent>}
    </Pagination>
  );
}

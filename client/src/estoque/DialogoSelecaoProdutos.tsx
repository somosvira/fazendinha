import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { BuscaLista } from "../components/BuscaLista";
import { SubTabs } from "../components/SubTabs";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import { PaginacaoTerrano } from "../components/PaginacaoTerrano";
import { Skeleton } from "../components/ui/skeleton";

type PaginacaoProdutos = { pagina: number; total: number; porPagina: number; onPagina: (v: number) => void; onPorPagina?: (v: number) => void; opcoesPorPagina?: number[] };

export function DialogoSelecaoProdutos({ aberto, onAberto, gatilho, titulo, contexto, busca, onBusca, aba, onAba, mostrarAbas, paginacao, carregando = false, children, resumo, mostrarResumo = false, acoes }: {
  aberto: boolean; onAberto: (v: boolean) => void; gatilho: RefObject<HTMLButtonElement>; titulo: string; contexto: string;
  busca: string; onBusca: (v: string) => void; aba: "meus" | "catalogo"; onAba: (v: "meus" | "catalogo") => void; mostrarAbas: boolean;
  paginacao?: PaginacaoProdutos; carregando?: boolean; children: ReactNode; resumo?: ReactNode; mostrarResumo?: boolean; acoes: ReactNode;
}) {
  const lista = useRef<HTMLDivElement>(null);
  const paginaAtual = paginacao?.pagina;
  useLayoutEffect(() => {
    if (lista.current) lista.current.scrollTop = 0;
  }, [aberto, aba, busca, carregando, paginaAtual]);

  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent overlayClassName="z-[1390]" aria-describedby={undefined} className="z-[1400] flex h-[min(760px,calc(100dvh-1rem))] w-[calc(100%-1rem)] max-w-3xl flex-col gap-2 overflow-hidden sm:h-[min(760px,calc(100dvh-2rem))] sm:w-[calc(100%-2rem)]" onCloseAutoFocus={e => { e.preventDefault(); gatilho.current?.focus(); }}>
        <div className="shrink-0 px-3 pt-3 pr-14 sm:px-5 sm:pt-5 sm:pr-14"><DialogTitle>{titulo}</DialogTitle><p className="mt-1 text-sm text-ink-3">{contexto}</p></div>
        <div className="shrink-0 px-3 sm:px-5"><BuscaLista rotulo="Buscar produto" placeholder="Buscar produto" valor={busca} onChange={onBusca}/></div>
        {mostrarAbas && <div className="shrink-0 px-3 sm:px-5"><SubTabs tabs={[{ id: "meus", label: "Meus produtos" }, { id: "catalogo", label: "Catálogo" }]} active={aba} onSelect={onAba} ariaLabel="Origem dos produtos" className="[&_button]:whitespace-nowrap" variant="financeiro"/></div>}
        <div role="status" className="sr-only">{carregando ? "Buscando produtos…" : paginacao && `Página ${paginacao.pagina} de ${Math.max(1, Math.ceil(paginacao.total / paginacao.porPagina))}. ${paginacao.total} produtos.`}</div>
        <div ref={lista} aria-busy={carregando} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 sm:px-5">
          {carregando ? (
            <div aria-hidden="true" className="divide-y divide-border rounded-lg border border-border">
              {Array.from({ length: paginacao?.porPagina ?? 10 }, (_, indice) => (
                <div key={indice} className="flex min-h-[52px] items-center gap-3 p-3 sm:min-h-[46px]">
                  <Skeleton className="size-4 shrink-0 rounded-full" />
                  <Skeleton className="h-3 w-3/4 max-w-xs" />
                </div>
              ))}
            </div>
          ) : children}
        </div>
        <div className="min-h-12 shrink-0">
          {paginacao && <PaginacaoTerrano compacta {...paginacao} totalPaginas={Math.max(1, Math.ceil(paginacao.total / paginacao.porPagina))} rotulo="Paginação de produtos" substantivo="produtos" carregando={carregando} className="px-3 sm:px-5" />}
        </div>
        {mostrarResumo && resumo && (
          <div className="mx-3 flex h-16 shrink-0 flex-col justify-center rounded-lg bg-muted px-3 py-2 text-sm sm:mx-5 sm:h-14 [@media(max-height:420px)]:h-11">
            {resumo}
          </div>
        )}
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border px-3 py-3 sm:px-5 [@media(max-height:420px)]:py-1">{acoes}</div>
      </DialogContent>
    </Dialog>
  );
}

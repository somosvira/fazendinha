import { Package } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { BuscaLista } from "../components/BuscaLista";
import { SubTabs } from "../components/SubTabs";
import { ModalTerrano } from "@/components/ModalTerrano";
import { PaginacaoTerrano } from "../components/PaginacaoTerrano";
import { Skeleton } from "../components/ui/skeleton";
import "./dialogo-selecao-produtos.css";

type PaginacaoProdutos = { pagina: number; total: number; porPagina: number; onPagina: (v: number) => void; onPorPagina?: (v: number) => void; opcoesPorPagina?: number[] };

export function DialogoSelecaoProdutos({ aberto, onAberto, gatilho, titulo, contexto, busca, onBusca, aba, onAba, mostrarAbas, paginacao, carregando = false, children, resumo, mostrarResumo = false, acoes }: {
  aberto: boolean; onAberto: (v: boolean) => void; gatilho: RefObject<HTMLButtonElement>; titulo: string; contexto?: string;
  busca: string; onBusca: (v: string) => void; aba: "meus" | "catalogo"; onAba: (v: "meus" | "catalogo") => void; mostrarAbas: boolean;
  paginacao?: PaginacaoProdutos; carregando?: boolean; children: ReactNode; resumo?: ReactNode; mostrarResumo?: boolean; acoes: ReactNode;
}) {
  const lista = useRef<HTMLDivElement>(null);
  const paginaAtual = paginacao?.pagina;
  useLayoutEffect(() => {
    if (lista.current) lista.current.scrollTop = 0;
  }, [aberto, aba, busca, carregando, paginaAtual]);

  return (
    <ModalTerrano aberto={aberto} titulo={titulo} contexto={contexto} icone={Package} corpoLivre onFechar={() => onAberto(false)}
      overlayClassName="z-[1390]" className="dialogo-selecao-produtos z-[1400]" onCloseAutoFocus={e => { e.preventDefault(); gatilho.current?.focus(); }} rodape={acoes}>
        <div className="shrink-0 px-[var(--modal-respiro)]"><BuscaLista rotulo="Buscar produto" placeholder="Buscar produto" valor={busca} onChange={onBusca}/></div>
        {mostrarAbas && <div className="shrink-0 px-[var(--modal-respiro)]"><SubTabs tabs={[{ id: "meus", label: "Meus produtos" }, { id: "catalogo", label: "Catálogo" }]} active={aba} onSelect={onAba} ariaLabel="Origem dos produtos" className="[&_button]:whitespace-nowrap" variant="financeiro"/></div>}
        <div role="status" className="sr-only">{carregando ? "Buscando produtos…" : paginacao && `Página ${paginacao.pagina} de ${Math.max(1, Math.ceil(paginacao.total / paginacao.porPagina))}. ${paginacao.total} produtos.`}</div>
        <div ref={lista} aria-busy={carregando} className="selecao-produtos-lista min-h-0 flex-1 overflow-y-auto overscroll-contain px-[var(--modal-respiro)]">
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
        <div className="selecao-produtos-paginacao min-h-12 shrink-0">
          {paginacao && <PaginacaoTerrano compacta {...paginacao} totalPaginas={Math.max(1, Math.ceil(paginacao.total / paginacao.porPagina))} rotulo="Paginação de produtos" substantivo="produtos" carregando={carregando} className="px-[var(--modal-respiro)]" />}
        </div>
        {mostrarResumo && resumo && (
          <div className="selecao-produtos-resumo mx-[var(--modal-respiro)] mb-3 flex h-16 shrink-0 flex-col justify-center rounded-lg bg-muted px-3 py-2 text-sm sm:h-14 [@media(max-height:420px)]:h-11">
            {resumo}
          </div>
        )}
    </ModalTerrano>
  );
}

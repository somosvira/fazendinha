import { cn } from "@/lib/utils";
import { Pagination, PaginationContent, PaginationItem, PaginationNext, PaginationPrevious } from "./ui/pagination";

export function PaginacaoSequencial({ pagina, temProxima, onPagina, rotulo, carregando = false, className }: {
  pagina: number;
  temProxima: boolean;
  onPagina: (pagina: number) => void;
  rotulo: string;
  carregando?: boolean;
  className?: string;
}) {
  if (pagina === 1 && !temProxima) return null;
  const temAnterior = pagina > 1;

  return (
    <Pagination aria-label={rotulo} className={cn("justify-end", className)}>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious mostrarTexto aria-disabled={carregando || !temAnterior}
            onClick={() => { if (temAnterior && !carregando) onPagina(pagina - 1); }} />
        </PaginationItem>
        <PaginationItem>
          <span aria-current="page" className="grid size-9 place-items-center rounded-[var(--radius-btn)] border border-input text-sm tabular-nums">
            <span className="sr-only">Página </span>{pagina}
          </span>
        </PaginationItem>
        <PaginationItem>
          <PaginationNext mostrarTexto aria-disabled={carregando || !temProxima}
            onClick={() => { if (temProxima && !carregando) onPagina(pagina + 1); }} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

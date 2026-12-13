import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";

export function PaginacaoNutricao({ pagina, total, limite, onPagina, nome, onLimite, opcoesPorPagina }: {
  pagina: number; total: number; limite: number; onPagina: (pagina: number) => void; nome: string;
  onLimite?: (limite: number) => void; opcoesPorPagina?: readonly number[];
}) {
  if (total <= limite && !onLimite) return null;
  return <PaginacaoTerrano pagina={pagina} total={total} totalPaginas={Math.ceil(total / limite)}
    porPagina={limite} onPagina={onPagina} onPorPagina={onLimite} opcoesPorPagina={opcoesPorPagina}
    rotulo={`Páginas de ${nome}`} substantivo={nome} className="nutricao-paginacao" />;
}

import { useEffect, useState } from "react";
import { PaginacaoTerrano, TAMANHOS_PAGINACAO } from "./PaginacaoTerrano";

/** Recorta somente a apresentação: a coleção completa segue disponível para agregados e regras. */
export function usePaginacaoLocal<T>(itens: readonly T[], chaveFiltros: string, tamanhoInicial = 15) {
  const [porPagina, setPorPagina] = useState(tamanhoInicial);
  const [estado, setEstado] = useState({ chave: chaveFiltros, pagina: 1 });
  const totalPaginas = Math.max(1, Math.ceil(itens.length / porPagina));
  const pagina = estado.chave === chaveFiltros ? Math.min(estado.pagina, totalPaginas) : 1;
  useEffect(() => {
    setEstado((anterior) => anterior.chave === chaveFiltros && anterior.pagina === pagina ? anterior : { chave: chaveFiltros, pagina });
  }, [chaveFiltros, pagina]);
  return {
    itens: itens.slice((pagina - 1) * porPagina, pagina * porPagina),
    controles: {
      pagina, totalPaginas, total: itens.length, porPagina,
      opcoesPorPagina: [...TAMANHOS_PAGINACAO, tamanhoInicial],
      onPagina: (proxima: number) => setEstado({ chave: chaveFiltros, pagina: Math.max(1, Math.min(proxima, totalPaginas)) }),
      onPorPagina: (tamanho: number) => {
        setPorPagina(tamanho);
        setEstado({ chave: chaveFiltros, pagina: 1 });
      },
    },
  };
}

export function PaginacaoLocal({ controles, substantivo, id }: {
  controles: ReturnType<typeof usePaginacaoLocal>["controles"];
  substantivo: string;
  id: string;
}) {
  return <PaginacaoTerrano className="fin-paginacao border-t border-border px-4 py-3" {...controles} rotulo={`Paginação de ${substantivo}`} substantivo={substantivo} idSelect={id} />;
}

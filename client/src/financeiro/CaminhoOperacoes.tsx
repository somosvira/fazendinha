import { ChevronRight } from "lucide-react";
import type { MouseEvent } from "react";
import { navegarPara } from "../router";

export function CaminhoOperacoes({ pagina, aoSair }: {
  pagina?: string;
  aoSair?: (destino: string) => void;
}) {
  const seguir = (evento: MouseEvent<HTMLAnchorElement>) => {
    if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    (aoSair ?? navegarPara)(evento.currentTarget.pathname);
  };

  return <nav aria-label="Navegação estrutural" className="fin-breadcrumb fin-caminho-operacoes">
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      <li><a href="/financeiro" onClick={seguir}>Financeiro</a></li>
      <li aria-hidden="true"><ChevronRight size={14} /></li>
      {pagina ? <>
        <li><a href="/financeiro/operacoes" onClick={seguir}>Operações</a></li>
        <li aria-hidden="true"><ChevronRight size={14} /></li>
        <li aria-current="page">{pagina}</li>
      </> : <li aria-current="page">Operações</li>}
    </ol>
  </nav>;
}

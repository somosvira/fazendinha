import { ChevronRight } from "lucide-react";
import { Fragment, type MouseEvent } from "react";
import { navegarPara } from "../router";

export type PassoCaminho = { rotulo: string; href: string };

/** Caminho da operação. Com `origem`, mostra de onde a pessoa veio (ex.: Estoque › produto) em vez de Financeiro › Operações. */
export function CaminhoOperacoes({ pagina, aoSair, origem }: {
  pagina?: string;
  aoSair?: (destino: string) => void;
  origem?: PassoCaminho[];
}) {
  const seguir = (evento: MouseEvent<HTMLAnchorElement>) => {
    if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    (aoSair ?? navegarPara)(evento.currentTarget.getAttribute("href")!);
  };
  const passos: PassoCaminho[] = origem?.length ? origem
    : pagina ? [{ rotulo: "Financeiro", href: "/financeiro" }, { rotulo: "Operações", href: "/financeiro/operacoes" }]
    : [{ rotulo: "Financeiro", href: "/financeiro" }];
  const atual = origem?.length ? pagina : pagina ?? "Operações";

  return <nav aria-label="Navegação estrutural" className="fin-breadcrumb fin-caminho-operacoes">
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      {passos.map((passo, indice) => <Fragment key={passo.href + passo.rotulo}>
        <li><a href={passo.href} onClick={seguir} className={aoSair ? "max-sm:inline-flex max-sm:min-h-11 max-sm:items-center" : undefined}>{passo.rotulo}</a></li>
        <li aria-hidden="true" className={aoSair && indice === passos.length - 1 ? "max-sm:hidden" : undefined}><ChevronRight size={14} /></li>
      </Fragment>)}
      {/* O título do formulário já identifica a página logo abaixo do caminho. */}
      {atual && <li aria-current="page" className={aoSair ? "max-sm:sr-only" : undefined}>{atual}</li>}
    </ol>
  </nav>;
}

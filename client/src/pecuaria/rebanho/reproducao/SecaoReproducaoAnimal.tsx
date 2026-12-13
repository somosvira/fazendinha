import { useId, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export function SecaoReproducaoAnimal({ titulo, icon: Icon, acao, children, id, principal = false }: {
  titulo: string; icon: LucideIcon; acao?: ReactNode; children: ReactNode; id?: string; principal?: boolean;
}) {
  const gerado = useId();
  const tituloId = `${id ?? gerado}-titulo`;
  if (!principal) return <section className="repro-subsecao" id={id} aria-labelledby={tituloId}>
    <Collapsible defaultOpen>
      <h3 id={tituloId}>
        <CollapsibleTrigger className="repro-expandir">
          <span className="pec-icone"><Icon aria-hidden size={18}/></span>
          {titulo}
          <ChevronDown size={18} aria-hidden/>
        </CollapsibleTrigger>
      </h3>
      <CollapsibleContent forceMount className="repro-subsecao-conteudo">
        {acao && <div className="repro-subsecao-acoes">{acao}</div>}
        {children}
      </CollapsibleContent>
    </Collapsible>
  </section>;
  return <section id={id} className="repro-subsecao repro-secao-principal" aria-labelledby={tituloId}>
    <header><h2 id={tituloId} tabIndex={id ? -1 : undefined}><span className="pec-icone" aria-hidden="true"><Icon size={18}/></span>{titulo}</h2>{acao && <div className="repro-subsecao-acoes">{acao}</div>}</header>
    <div className="repro-subsecao-conteudo">{children}</div>
  </section>;
}

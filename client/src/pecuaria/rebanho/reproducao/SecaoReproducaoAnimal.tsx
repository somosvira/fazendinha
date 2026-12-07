import { useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function SecaoReproducaoAnimal({ titulo, icon: Icon, acao, children, id, principal = false }: {
  titulo: string; icon: LucideIcon; acao?: ReactNode; children: ReactNode; id?: string; principal?: boolean;
}) {
  const gerado = useId();
  const tituloId = `${id ?? gerado}-titulo`;
  const Titulo = principal ? "h2" : "h3";
  return <section id={id} className={`repro-subsecao${principal ? " repro-secao-principal" : ""}`} aria-labelledby={tituloId}>
    <header><Titulo id={tituloId} tabIndex={id ? -1 : undefined}><span className="pec-icone" aria-hidden="true"><Icon size={18}/></span>{titulo}</Titulo>{acao && <div className="repro-subsecao-acoes">{acao}</div>}</header>
    <div className="repro-subsecao-conteudo">{children}</div>
  </section>;
}

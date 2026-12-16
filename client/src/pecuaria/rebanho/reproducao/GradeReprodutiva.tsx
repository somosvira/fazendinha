import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import "./grade-reprodutiva.css";

export function GradeReprodutiva({
  titulo, icone: Icone, controle, children, acoesInternas, aviso, acoes,
}: {
  titulo: ReactNode;
  icone: LucideIcon;
  controle?: ReactNode;
  children: ReactNode;
  acoesInternas?: ReactNode;
  aviso?: ReactNode;
  acoes?: ReactNode;
}) {
  return <section className="repro-grade">
    <div className="repro-grade-cabecalho">
      <h3><Icone aria-hidden="true" size={18} />{titulo}</h3>
      {controle && <div className="repro-grade-controle">{controle}</div>}
    </div>
    {children && <div className="repro-grade-dados">
      <dl>{children}</dl>
      {acoesInternas && <div className="repro-grade-internas">{acoesInternas}</div>}
    </div>}
    {aviso}
    {acoes && <div className="repro-grade-acoes">{acoes}</div>}
  </section>;
}

export function DadoReprodutivo({
  rotulo, children, destaque, inteiro,
}: {
  rotulo: ReactNode;
  children: ReactNode;
  destaque?: boolean;
  inteiro?: boolean;
}) {
  return <div data-destaque={destaque} data-inteiro={inteiro}>
    <dt>{rotulo}</dt>
    <dd>{children}</dd>
  </div>;
}

export function RodapeReprodutivo({ fechar, children }: { fechar?: ReactNode; children: ReactNode }) {
  return <div className="repro-grade-rodape">
    {fechar && <div className="repro-grade-fechar">{fechar}</div>}
    {children}
  </div>;
}

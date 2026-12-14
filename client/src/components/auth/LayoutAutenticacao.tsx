import { useId, type ReactNode } from "react";
import { ApresentacaoTerrano } from "./ApresentacaoTerrano";

export function LayoutAutenticacao({ titulo, retorno, descricao, children }: {
  titulo: string;
  retorno?: ReactNode;
  descricao?: string;
  children: ReactNode;
}) {
  const tituloId = useId();

  return (
    <main className="auth-layout">
      <ApresentacaoTerrano />
      <div className="auth-painel">
        <p className="auth-fazenda">Fazenda Rio Novo</p>
        <section className="auth-conteudo" aria-labelledby={tituloId}>
          <header className="auth-cabecalho">
            {retorno}
            <h1 id={tituloId} className="auth-titulo">{titulo}</h1>
            {descricao && <p className="auth-descricao">{descricao}</p>}
          </header>
          {children}
        </section>
      </div>
    </main>
  );
}

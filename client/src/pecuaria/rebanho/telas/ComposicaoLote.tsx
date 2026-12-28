import type { ResumoLote } from "../types";
import "./lotes-visuais.css";
export function Composicao({ resumo }: { resumo: ResumoLote }) {
  const agrupadas = new Map<string, number>();
  for (const { categoria, qtd } of resumo.porCategoria) {
    agrupadas.set(categoria, (agrupadas.get(categoria) ?? 0) + qtd);
  }
  const categorias = [...agrupadas].sort(([nomeA, qtdA], [nomeB, qtdB]) =>
    qtdB - qtdA || nomeA.localeCompare(nomeB, "pt-BR"),
  );

  if (!resumo.ativos) return <p className="consulta-cartao-meta">Sem animais ativos.</p>;

  return <ul className="lote-composicao" aria-label="Animais por categoria">
    {categorias.map(([categoria, qtd]) => <li key={categoria}>
      <span>{categoria}</span>
      <strong>{qtd}</strong>
      <div className="lote-composicao-barra" aria-hidden="true">
        <span style={{ width: `${qtd / resumo.ativos * 100}%` }} />
      </div>
    </li>)}
  </ul>;
}

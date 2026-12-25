import { useState } from "react";
import type { Dieta } from "./api";
import { quantidadeNutricional, un } from "./quantidades";
import "./composicao-receita.css";
import { Empty, TabelaFinanceira } from "@/financeiro/financeiro-ui";

/** No cartão da receita a composição é fixa: a alternância Gráfico/Tabela fica para o detalhe e a contagem já aparece no cartão. */
export function ComposicaoReceita({ dieta, titulo = true, alternavel = true }: { dieta: Dieta; titulo?: boolean; alternavel?: boolean }) {
  const [modo, setModo] = useState<"grafico" | "tabela">("grafico");
  const grupos = new Map<string, Dieta["itens"]>();
  for (const item of dieta.itens) {
    const grupo = grupos.get(item.unidade) ?? [];
    grupo.push(item);
    grupos.set(item.unidade, grupo);
  }
  return <div className="receita-composicao">
    {(titulo || alternavel) && <div className="receita-composicao-topo">{titulo && <div><h4>Composição por cabeça/dia</h4>{alternavel && <p>{dieta.itens.length} ingredientes</p>}</div>}{alternavel && <div className="receita-composicao-modos" role="group" aria-label={`Visualização de ${dieta.nome}`}><button type="button" aria-pressed={modo === "grafico"} onClick={() => setModo("grafico")}>Gráfico</button><button type="button" aria-pressed={modo === "tabela"} onClick={() => setModo("tabela")}>Tabela</button></div>}</div>}
    {modo === "tabela" ? <div className="nutricao-tabela-scroll"><TabelaFinanceira compacta rotulo={`Ingredientes de ${dieta.nome} · versão ${dieta.versao}`} itens={dieta.itens} chaveDe={(i) => i.produtoId} colunas={[
  { chave: "ingrediente", titulo: "Ingrediente", principal: true, celula: (i) => <>{i.produto?.nome ?? "Produto indisponível"}</> },
  { chave: "quantidadepor", titulo: "Quantidade por cabeça/dia", celula: (i) => <>{quantidadeNutricional(i.quantidadeCabecaDia)} {un(i.unidade)}</> },
  { chave: "matriaseca", titulo: "Matéria seca", celula: (i) => <>{i.materiaSecaPercentualSnapshot == null ? "Não informada" : `${quantidadeNutricional(i.materiaSecaPercentualSnapshot)}%`}</> },
]} /></div> : <div>{[...grupos].map(([unidade, itens]) => {
      const quantidades = itens.map(i => i.quantidadeCabecaDia.trim() ? Number(i.quantidadeCabecaDia) : NaN);
      const maximo = Math.max(0, ...quantidades.filter(Number.isFinite));
      const total = quantidades.reduce((soma, qtd) => soma + qtd, 0);
      return <section className="receita-composicao-grupo" key={un(unidade)} aria-label={`Quantidades em ${un(unidade)}`}><div className="receita-composicao-colunas" aria-hidden="true"><span>Ingrediente</span><span>Quantidade ({un(unidade)}/cabeça/dia)</span><span>Matéria seca</span></div>{itens.map((i, indice) => <div className="receita-composicao-item" key={i.produtoId}><span>{i.produto?.nome ?? "Produto indisponível"}</span><div className="receita-composicao-quantidade"><div className="receita-composicao-trilho" aria-hidden="true"><span className={`receita-cor-${indice % 3}`} style={{width: `${maximo > 0 && Number.isFinite(quantidades[indice]) ? quantidades[indice] / maximo * 100 : 0}%`}} /></div><strong>{quantidadeNutricional(i.quantidadeCabecaDia)} {un(unidade)}</strong></div><span className="receita-composicao-ms"><span className="receita-ms-rotulo">Matéria seca: </span>{i.materiaSecaPercentualSnapshot == null ? "Não informada" : `${quantidadeNutricional(i.materiaSecaPercentualSnapshot)}%`}</span></div>)}{Number.isFinite(total) && <div className="receita-composicao-total"><span>Total por cabeça/dia{grupos.size > 1 ? ` (${un(unidade)})` : ""}</span><strong>{quantidadeNutricional(total.toFixed(6))} {un(unidade)}</strong></div>}</section>;
    })}</div>}
    {!dieta.itens.length && <Empty>Nenhum ingrediente nesta receita.</Empty>}
  </div>;
}

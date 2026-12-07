import type { DadosResposta } from "../api/assistente";
import { TabelaFinanceira } from "@/financeiro/financeiro-ui";

/** Resposta de consulta em formato de dados: título, contexto em uma linha,
 * números com o principal em destaque, uma frase de leitura e a tabela curta. */
export function RespostaDados({ dados }: { dados: DadosResposta }) {
  return <article className="resposta-dados" aria-label={dados.titulo}>
    <header>
      <h3>{dados.titulo}</h3>
      <p>{dados.contexto}</p>
    </header>
    {dados.numeros.length > 0 && <dl className="resposta-dados-numeros" data-quantidade={dados.numeros.length}>
      {dados.numeros.map((n) => <div key={n.rotulo} className={n.destaque ? "destaque" : undefined}>
        <dt>{n.rotulo}</dt>
        <dd>{n.valor}</dd>
        {n.detalhe && <small>{n.detalhe}</small>}
      </div>)}
    </dl>}
    {dados.leitura && <p className="resposta-dados-leitura">{dados.leitura}</p>}
    {dados.tabela && dados.tabela.linhas.length > 0 && <div className="resposta-dados-tabela">
      <TabelaFinanceira compacta rotulo={dados.titulo} itens={dados.tabela.linhas.map((l, i) => ({ l, i }))} chaveDe={({ i }) => i} classeLinha={({ l }) => l.atraso ? "atraso" : ""}
        colunas={dados.tabela.colunas.map((c, j) => ({ chave: `c${j}`, titulo: c.titulo, principal: j === 0, alinhamento: c.valor ? "direita" as const : undefined, celula: ({ l }: { l: (typeof dados.tabela.linhas)[number] }) => c.valor ? <span className="valor">{l.celulas[j]}</span> : l.celulas[j] }))} />
      {dados.tabela.nota && <p className="resposta-dados-nota">{dados.tabela.nota}</p>}
    </div>}
  </article>;
}

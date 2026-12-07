import type { ReactNode } from "react";
import type { DadosResposta } from "../api/assistente";
import { TabelaFinanceira } from "@/financeiro/financeiro-ui";

/** Resposta de consulta em formato de dados: título, contexto em uma linha,
 * números com o principal em destaque, uma frase de leitura e a tabela curta.
 * `compacto` (app do celular) troca a tabela por uma lista de uma linha por item;
 * `rodape` fica dentro do cartão, como o atalho para a tela de origem. */
export function RespostaDados({ dados, compacto = false, rodape }: { dados: DadosResposta; compacto?: boolean; rodape?: ReactNode }) {
  const tabela = dados.tabela && dados.tabela.linhas.length > 0 ? dados.tabela : null;
  return <article className="resposta-dados" data-compacto={compacto || undefined} aria-label={dados.titulo}>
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
    {tabela && compacto && <ListaCompacta tabela={tabela} />}
    {tabela && !compacto && <div className="resposta-dados-tabela">
      <TabelaFinanceira compacta rotulo={dados.titulo} itens={tabela.linhas.map((l, i) => ({ l, i }))} chaveDe={({ i }) => i} classeLinha={({ l }) => l.atraso ? "atraso" : ""}
        colunas={tabela.colunas.map((c, j) => ({ chave: `c${j}`, titulo: c.titulo, principal: j === 0, alinhamento: c.valor ? "direita" as const : undefined, celula: ({ l }: { l: (typeof tabela.linhas)[number] }) => c.valor ? <span className="valor">{l.celulas[j]}</span> : l.celulas[j] }))} />
      {tabela.nota && <p className="resposta-dados-nota">{tabela.nota}</p>}
    </div>}
    {rodape}
  </article>;
}

/** Uma linha por item: textos à esquerda, o primeiro valor à direita e os demais
 * valores, com o nome da coluna, logo abaixo do texto. */
function ListaCompacta({ tabela }: { tabela: NonNullable<DadosResposta["tabela"]> }) {
  const textos = tabela.colunas.flatMap((c, j) => (c.valor ? [] : [j]));
  const valores = tabela.colunas.flatMap((c, j) => (c.valor ? [j] : []));
  const [principal, ...extras] = valores;
  return <div className="resposta-dados-lista">
    <ul>
      {tabela.linhas.map((l, i) => <li key={i} className={l.atraso ? "atraso" : undefined}>
        <span className="resposta-dados-lista-texto">
          {textos.map((j) => l.celulas[j]).filter(Boolean).join(" · ")}
          {extras.some((j) => l.celulas[j]) && <small>{extras.filter((j) => l.celulas[j]).map((j) => `${tabela.colunas[j].titulo}: ${l.celulas[j]}`).join(" · ")}</small>}
        </span>
        {principal !== undefined && <span className="resposta-dados-lista-valor">{l.celulas[principal]}</span>}
      </li>)}
    </ul>
    {tabela.nota && <p className="resposta-dados-nota">{tabela.nota}</p>}
  </div>;
}

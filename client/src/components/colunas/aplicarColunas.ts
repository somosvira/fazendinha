import type { ColunaTabela } from "../../financeiro/financeiro-ui";

/** O que uma tela declara para que a fazenda escolha as colunas da tabela. */
export type CatalogoColunas = {
  /** Identificador gravado no servidor, ex.: "rebanho.animais". */
  tabela: string;
  /** Nome mostrado na janela, ex.: "Rebanho › Animais". */
  nome: string;
  /** Ordem de hoje, sem as colunas automáticas. */
  padrao: string[];
  /** Coluna sempre visível (título do cartão no celular). */
  fixa: string;
  /** Colunas que a tela controla sozinha (seleção, ações) e o editor não mostra. */
  automaticasInicio?: string[];
  automaticasFim?: string[];
  /** Colunas que só existem em algumas vistas (ex.: Sítio em Todos os sítios): entram logo após a fixa
   *  sempre que a tela as oferece, e não são gravadas nem aparecem no editor. */
  contextuais?: string[];
  /** Assunto de cada coluna na lista "Disponíveis". */
  grupos: Record<string, string>;
};

const naoEscolhiveis = (catalogo: CatalogoColunas) => new Set([...(catalogo.automaticasInicio ?? []), ...(catalogo.automaticasFim ?? []), ...(catalogo.contextuais ?? [])]);

/** Chaves que a fazenda pode escolher entre as que a tela oferece agora. */
export function chavesEscolhiveis(catalogo: CatalogoColunas, disponiveis: string[]): string[] {
  const fora = naoEscolhiveis(catalogo);
  return disponiveis.filter(chave => !fora.has(chave));
}

/** Escolha aplicada às chaves escolhíveis (com a fixa garantida), sem as colunas de contexto. */
export function chavesEscolhidas(catalogo: CatalogoColunas, disponiveis: string[], salvas: string[] | null): string[] {
  const existe = new Set(chavesEscolhiveis(catalogo, disponiveis));
  const base = (salvas ?? catalogo.padrao).filter((chave, i, lista) => existe.has(chave) && lista.indexOf(chave) === i);
  return existe.has(catalogo.fixa) && !base.includes(catalogo.fixa) ? [catalogo.fixa, ...base] : base;
}

/** Chaves visíveis na ordem: escolha da fazenda, com as colunas de contexto logo após a fixa. */
export function chavesVisiveis(catalogo: CatalogoColunas, disponiveis: string[], salvas: string[] | null): string[] {
  const escolhidas = chavesEscolhidas(catalogo, disponiveis, salvas);
  const contexto = (catalogo.contextuais ?? []).filter(chave => disponiveis.includes(chave));
  if (!contexto.length) return escolhidas;
  const posicao = escolhidas.indexOf(catalogo.fixa) + 1;
  return [...escolhidas.slice(0, posicao), ...contexto, ...escolhidas.slice(posicao)];
}

/** Colunas finais da tabela: automáticas de início, escolhidas, automáticas de fim. */
export function aplicarColunas<T>(catalogo: CatalogoColunas, colunas: ColunaTabela<T>[], salvas: string[] | null): ColunaTabela<T>[] {
  const porChave = new Map(colunas.map(coluna => [coluna.chave, coluna]));
  const ordem = [...(catalogo.automaticasInicio ?? []), ...chavesVisiveis(catalogo, colunas.map(c => c.chave), salvas), ...(catalogo.automaticasFim ?? [])];
  return ordem.flatMap(chave => porChave.get(chave) ?? []);
}

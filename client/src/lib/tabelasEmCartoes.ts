/* App do celular — prepara as tabelas do conteúdo para virarem cartões.
 *
 * As telas usam tabelas largas, que no celular cortam as colunas da direita. Em
 * vez de reescrever cada tela, marcamos cada tabela com `data-cartoes` e cada
 * célula com `data-rotulo` (o título da coluna); o CSS de styles/app-movel.css
 * empilha as células. Um MutationObserver acompanha as tabelas que as telas
 * montam e atualizam depois. */

function textoCabecalho(th: Element): string {
  const rotuloAcessivel = th.getAttribute("aria-label");
  const texto = (th.textContent ?? "").replace(/\s+/g, " ").trim();
  return (texto || rotuloAcessivel || "").trim();
}

/** Marca uma tabela; devolve false quando ela não tem cabeçalho para rotular. */
export function marcarTabelaEmCartoes(tabela: HTMLTableElement): boolean {
  const cabecalho = tabela.tHead?.rows[tabela.tHead.rows.length - 1];
  if (!cabecalho) return false;
  // Índice de cada coluna considerando colspan no cabeçalho.
  const rotulos: string[] = [];
  for (const th of Array.from(cabecalho.cells)) {
    const texto = textoCabecalho(th);
    for (let i = 0; i < Math.max(1, th.colSpan); i++) rotulos.push(texto);
  }
  if (!tabela.hasAttribute("data-cartoes")) tabela.setAttribute("data-cartoes", "");
  for (const corpo of Array.from(tabela.tBodies)) {
    for (const linha of Array.from(corpo.rows)) {
      let coluna = 0;
      for (const celula of Array.from(linha.cells)) {
        const rotulo = rotulos[coluna] ?? "";
        if (rotulo && celula.colSpan === 1) {
          if (celula.getAttribute("data-rotulo") !== rotulo) celula.setAttribute("data-rotulo", rotulo);
        } else if (celula.hasAttribute("data-rotulo")) {
          celula.removeAttribute("data-rotulo");
        }
        coluna += Math.max(1, celula.colSpan);
      }
    }
  }
  return true;
}

export function marcarTabelasEmCartoes(raiz: ParentNode): void {
  raiz.querySelectorAll("table").forEach((tabela) => { marcarTabelaEmCartoes(tabela); });
}

/** Acompanha `raiz` e mantém as tabelas marcadas. Devolve a função de parar. */
export function observarTabelasEmCartoes(raiz: HTMLElement): () => void {
  let agendado = false;
  const executar = () => { agendado = false; marcarTabelasEmCartoes(raiz); };
  const observador = new MutationObserver(() => {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(executar);
  });
  marcarTabelasEmCartoes(raiz);
  observador.observe(raiz, { childList: true, subtree: true });
  return () => observador.disconnect();
}

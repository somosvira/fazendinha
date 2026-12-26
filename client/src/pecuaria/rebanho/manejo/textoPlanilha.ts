/** Lê o TSV da área de transferência, preservando o conteúdo e a posição de cada célula. */
export function lerPlanilha(texto: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let celula = "";
  let inicioCelula = true;
  let entreAspas = false;
  let terminaLinha = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreAspas) {
      if (c === '"' && texto[i + 1] === '"') {
        celula += '"';
        i++;
      } else if (c === '"') {
        entreAspas = false;
      } else {
        celula += c;
      }
    } else if (c === '"' && inicioCelula) {
      entreAspas = true;
    } else if (c === "\t" || c === "\n" || c === "\r") {
      linha.push(celula);
      celula = "";
      inicioCelula = true;
      terminaLinha = c !== "\t";
      if (terminaLinha) {
        linhas.push(linha);
        linha = [];
        if (c === "\r" && texto[i + 1] === "\n") i++;
      }
      continue;
    } else {
      celula += c;
    }
    inicioCelula = false;
    terminaLinha = false;
  }

  // Um separador ao final termina a última linha, sem acrescentar uma linha extra.
  if (!terminaLinha) linhas.push([...linha, celula]);
  return linhas;
}

/** Converte as células em TSV, escapando textos que contêm os próprios separadores. */
export function copiarPlanilha(valores: string[][]): string {
  return valores.map((linha, indice) => linha.map(valor => {
    // Uma última linha de uma única célula vazia precisa de aspas para se distinguir
    // de uma quebra de linha final descartável do TSV.
    const ultimaLinhaVazia = valores.length > 1 && indice === valores.length - 1 && linha.length === 1 && valor === "";
    return ultimaLinhaVazia || /["\t\r\n]/.test(valor) ? `"${valor.replaceAll('"', '""')}"` : valor;
  }).join("\t")).join("\n");
}

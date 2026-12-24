export type Edicao = { id: string; cria: number; campo: string; valor: string; referencia: string; rotuloOpcao?: string };

export type Celula = HTMLTableCellElement;
type Controle = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement;
export type Endereco = { linha: number; coluna: number };

export function controle(td?: Celula) {
  return td?.querySelector<Controle>('input:not([type="hidden"]), textarea, select:not([aria-hidden]), button.pm-campo');
}

export function editavel(td?: Celula) {
  const el = controle(td);
  return !!td?.dataset.campo && !!el && !el.matches(":disabled, [readonly]");
}

export function textoCelula(td?: Celula) {
  const el = controle(td);
  if (!el || !el.value) return "";
  if (el instanceof HTMLButtonElement) return el.textContent ?? "";
  return el instanceof HTMLSelectElement ? el.selectedOptions[0]?.textContent ?? "" : el.value;
}

// Colunas mescladas no aborto e na secagem continuam ocupando as mesmas posições.
export function coluna(td: Celula) {
  const tr = td.parentElement as HTMLTableRowElement;
  return Array.from(tr.cells).slice(0, td.cellIndex).reduce((n, c) => n + c.colSpan, 0);
}

export function montarGrade(tabela: HTMLTableElement) {
  const linhas = Array.from(tabela.querySelectorAll<HTMLTableRowElement>("tr[data-matriz], tr[data-indisponivel]"));
  const celulas = linhas.map(tr => {
    const porColuna: Celula[] = [];
    let pos = 0;
    for (const td of tr.cells) {
      porColuna[pos] = td;
      pos += td.colSpan;
    }
    return porColuna;
  });
  const endereco = (td: Celula): Endereco => ({
    linha: linhas.indexOf(td.parentElement as HTMLTableRowElement), coluna: coluna(td),
  });
  function intervalo(inicio: Celula, fim: Celula) {
    const a = endereco(inicio), b = endereco(fim);
    const x = Math.min(a.coluna, b.coluna);
    const y = Math.min(a.linha, b.linha);
    const largura = Math.abs(a.coluna - b.coluna) + 1;
    const altura = Math.abs(a.linha - b.linha) + 1;
    return Array.from({ length: altura }, (_, i) =>
      Array.from({ length: largura }, (_, j) => celulas[y + i]?.[x + j]));
  }
  return { linhas, celulas, endereco, intervalo };
}

export type Grade = ReturnType<typeof montarGrade>;

export function normalizarOpcao(texto: string) {
  return texto.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

function interpretar(td: Celula, texto: string): Edicao {
  const tr = td.parentElement as HTMLTableRowElement;
  const campo = td.dataset.campo ?? td.dataset.dependente;
  const cria = Number(tr.dataset.cria ?? 0);
  const el = controle(td);
  const animal = tr.parentElement?.getAttribute("aria-label");
  const titulo = el?.getAttribute("aria-label") ?? tr.closest("table")?.tHead?.rows[0]?.cells[coluna(td)]?.textContent;
  const referencia = [animal, cria > 0 && "Cria " + (cria + 1), titulo].filter(Boolean).join(" · ");
  if (!campo || !tr.dataset.matriz || !(editavel(td) || td.dataset.dependente)) {
    throw new Error(referencia + " · Célula protegida ou indisponível. Confira a seleção.");
  }
  let valor = texto;
  // A grade de manejo resolve o rótulo após simular as alterações à esquerda.
  if (td.dataset.lista === "manejo") return { id: tr.dataset.matriz, cria, campo, valor, referencia };
  if (el instanceof HTMLSelectElement) {
    const opcoes = Array.from(el.options).filter(o => !o.disabled && o.value && normalizarOpcao(o.text) === normalizarOpcao(texto));
    if (opcoes.length !== 1) throw new Error(referencia + " · Escolha uma opção válida.");
    return { id: tr.dataset.matriz, cria, campo, valor: opcoes[0].value, referencia, rotuloOpcao: opcoes[0].text };
  } else if (td.dataset.dependente === "horarioEstimado") {
    const escolha = normalizarOpcao(texto);
    if (escolha !== "sim" && escolha !== "nao") throw new Error(referencia + " · Informe Sim ou Não.");
    valor = escolha === "sim" ? "SIM" : "NAO";
  } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (el.maxLength >= 0 && texto.length > el.maxLength) throw new Error(referencia + " · Limite de " + el.maxLength + " caracteres.");
    if (!(el instanceof HTMLTextAreaElement) && /[\n\r\t]/.test(texto)) throw new Error(referencia + " · Use uma única linha de texto.");
  }
  return { id: tr.dataset.matriz, cria, campo, valor, referencia };
}

export function bloco(grade: Grade, inicio: Celula, valores: string[][]) {
  const a = grade.endereco(inicio);
  if (a.linha < 0 || a.linha + valores.length > grade.linhas.length) {
    throw new Error("A colagem ultrapassa as linhas desta página. Copie um bloco menor.");
  }
  const varias = valores.length > 1 || valores[0]?.length > 1;
  return valores.flatMap((linha, i) => linha.flatMap((texto, j) => {
    if (!texto.trim()) return [];
    const td = grade.celulas[a.linha + i][a.coluna + j];
    if (!td || td.classList.contains("pm-acoes")) throw new Error("Confira o tamanho e a posição do bloco.");
    // Um bloco pode atravessar vínculos individuais, sem sobrescrevê-los nem deslocar colunas.
    if (varias && td.hasAttribute("data-vinculo")) return [];
    return [interpretar(td, texto)];
  }));
}

// Repetir um desfecho entre matrizes não altera as demais crias de um parto gemelar.
export function destinosArraste(grade: Grade, inicio: Celula, ate: number) {
  const a = grade.endereco(inicio);
  const destinos: Celula[] = [];
  for (let i = Math.min(a.linha, ate); i <= Math.max(a.linha, ate); i++) {
    const td = grade.celulas[i]?.[a.coluna];
    if (i === a.linha || !editavel(td) || td.dataset.campo !== inicio.dataset.campo) continue;
    if (grade.linhas[a.linha].dataset.cria !== grade.linhas[i].dataset.cria) continue;
    destinos.push(td);
  }
  return destinos;
}

export function repetir(destinos: Celula[], valor: string) {
  return destinos.map(td => interpretar(td, valor));
}

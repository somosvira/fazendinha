import { jsPDF } from "jspdf";
import {
  campo,
  contextoPeriodo,
  criterios,
  porFonte,
  porLinha,
  tituloComUnidade,
  titulo,
  valor,
  type Catalogo,
  type Resultado,
  type Secao,
  type Tabela,
} from "./dados";
import { graficosDaTabela } from "./graficos";
import { desenharGrafico } from "./pdf-graficos";

const tinta = "#203c39";
const marca = "#006f68";
const secundario = "#526863";
const margem = 13;
const rodape = 20;
const limitePaginas = 500;
// Título, sítio, período e seção, cada um com o mínimo de uma linha.
const cabecalhoMinimo = 21 + 7 + 4.5 + 3 + 5 + 3;
const passo = 4;
const preenchimento = 2;
const respiro = 2.35;
const horaEmissao = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

// A Helvetica nativa do PDF usa WinAnsi. Evitar que símbolos fora da fonte
// mudem a codificação da linha inteira, incluindo os números do relatório.
function texto(s: string) {
  return s
    .normalize("NFC")
    .replace(/[\t\u00a0\u202f]/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/→/g, "->")
    .replace(/…/g, "...")
    .replace(/[^\n\x20-\x7e\xa0-\xff]/gu, "?");
}

function blocos(s: Secao) {
  const maximo = 10;
  const indices = s.colunas.map((_, i) => i);
  if (indices.length <= maximo) return [indices];
  const grupos: number[][] = [];
  for (let i = 1; i < indices.length; i += maximo - 1) grupos.push([0, ...indices.slice(i, i + maximo - 1)]);
  return grupos;
}

function conferirLimite(paginas: number) {
  if (paginas > limitePaginas)
    throw new Error(
      `Este relatório ultrapassa o limite de ${limitePaginas} páginas do PDF. Filtre os dados, reduza o período ou baixe o relatório completo em Excel.`,
    );
}

// O jsPDF retém as páginas até a saída. Recusar emissões obviamente grandes
// antes de formatar a primeira célula, inclusive as divididas em várias partes.
function conferirMinimoDePaginas(r: Resultado, altura: number) {
  let minimo = 0;
  for (const [i, s] of r.definicao.secoes.entries()) {
    const partes = blocos(s).length;
    const espaco = altura - rodape - cabecalhoMinimo - (3 + passo) - (partes > 1 ? 6 : 0);
    const linhasPorPagina = Math.floor(espaco / (passo + respiro));
    minimo += partes * Math.max(1, Math.ceil(r.tabelas[i].total / linhasPorPagina));
  }
  conferirLimite(minimo);
}

/** Espaço útil da folha e primitivos usados também pelo gráfico vetorial. */
export type Folha = {
  pdf: jsPDF;
  x: number;
  largura: number;
  y: number;
  limite: number;
  reservar: (altura: number) => void;
  escrever: (
    conteudo: string,
    x: number,
    y: number,
    tamanho: number,
    cor?: string,
    negrito?: boolean,
    alinhar?: "left" | "center" | "right",
  ) => void;
  quebrar: (conteudo: string, largura: number, tamanho: number, negrito?: boolean) => string[];
  paragrafo: (conteudo: string) => void;
};

function desenharTabela(f: Folha, c: Catalogo, s: Secao, t: Tabela, novaPagina: () => void) {
  const { pdf, x, largura, limite } = f;
  const grupos = blocos(s);
  const dividida = grupos.length > 1;
  const espacoIndice = dividida ? 15 : 0;

  grupos.forEach((indices, bloco) => {
    if (bloco) novaPagina();
    const campos = indices.map((i) => {
      const col = s.colunas[i],
        k = campo(c, col);
      const numero = col.agregacao === "contagem" || k.tipo === "numero";
      const nome = tituloComUnidade(c, col);
      const peso = numero ? 1 : k.tipo === "data" ? 1.12 : k.tipo === "booleano" ? 0.85 : 1.35;
      return { i, col, k, numero, nome, peso };
    });
    const unidade = (largura - espacoIndice) / campos.reduce((n, k) => n + k.peso, 0);
    let esquerda = x + espacoIndice;
    const colunas = campos.map((k) => {
      const w = unidade * k.peso;
      const larguraTexto = w - 2 * preenchimento;
      const posicao = k.numero ? esquerda + w - preenchimento : esquerda + preenchimento;
      esquerda += w;
      return { ...k, posicao, larguraTexto, rotulo: f.quebrar(k.nome, larguraTexto, 8.4, true) };
    });
    const altura = 3 + passo * Math.max(...colunas.map((k) => k.rotulo.length));
    function cabecalho() {
      if (dividida) {
        f.escrever(`Parte ${bloco + 1} de ${grupos.length}`, x, f.y + 3, 9, marca, true);
        f.y += 6;
      }
      pdf.setFillColor("#e4f1ed").rect(x, f.y, largura, altura, "F");
      if (dividida) f.escrever("Linha", x + preenchimento, f.y + 5, 8.4, marca, true);
      for (const k of colunas)
        k.rotulo.forEach((l, n) =>
          f.escrever(l, k.posicao, f.y + 5 + n * passo, 8.4, tinta, true, k.numero ? "right" : "left"),
        );
      f.y += altura;
    }
    // Antes de iniciar uma parte, reservar cabeçalho e pelo menos uma linha.
    f.reservar(altura + (dividida ? 6 : 0) + 9);
    cabecalho();
    if (!t.linhas.length) {
      f.paragrafo("Nenhum registro para estes critérios.");
      return;
    }
    for (const [numero, linha] of t.linhas.entries()) {
      const celulas = colunas.map(({ i, k, col, larguraTexto }) =>
        f.quebrar(valor(linha[i], k, col), larguraTexto, 8.8),
      );
      const quantidade = Math.max(1, ...celulas.map((ls) => ls.length));
      let inicio = 0;
      // Evitar uma página inteira apenas para o título e as notas finais.
      if (
        bloco === grupos.length - 1 &&
        numero === t.linhas.length - 2 &&
        numero > 0 &&
        (t.avisos.length || t.somas?.length)
      ) {
        const alturaNotas = (t.avisos.length ? 12 : 0) + (t.somas?.length ? 6 : 0);
        if (limite - f.y < alturaNotas + 2 * (passo + respiro) + 4) {
          novaPagina();
          cabecalho();
        }
      }
      // Uma observação pode ser maior que uma página inteira. Continuá-la
      // sob o mesmo cabeçalho, sem cortar as outras células da linha.
      while (inicio < quantidade) {
        const disponiveis = () => Math.floor((limite - f.y - respiro) / passo);
        if (disponiveis() < quantidade - inicio && (numero > 0 || inicio > 0 || disponiveis() < 1)) {
          novaPagina();
          cabecalho();
        }
        const n = Math.min(quantidade - inicio, disponiveis());
        if (n < 1) throw new Error("O cabeçalho da tabela é muito alto. Reduza os títulos das colunas.");
        const h = respiro + n * passo;
        if (numero % 2) pdf.setFillColor("#f5f8f7").rect(x, f.y, largura, h, "F");
        if (dividida) f.escrever(String(numero + 1), x + preenchimento, f.y + 4.2, 8, secundario);
        colunas.forEach((k, j) => {
          const partes = celulas[j];
          for (let i = inicio; i < Math.min(inicio + n, partes.length); i++) {
            f.escrever(
              partes[i],
              k.posicao,
              f.y + 4.2 + (i - inicio) * passo,
              8.8,
              tinta,
              false,
              k.numero ? "right" : "left",
            );
          }
        });
        f.y += h;
        pdf
          .setLineWidth(0.12)
          .setDrawColor("#e1e9e6")
          .line(x, f.y, x + largura, f.y);
        inicio += n;
      }
    }
    f.y += 3;
  });
  for (const total of t.somas ?? []) {
    const col = s.colunas[total.indice];
    const frase = `Total sem repetir animais · ${titulo(c, col)} · ${valor(total.valor, campo(c, col), col)}`;
    const linhas = f.quebrar(frase, largura, 9, true);
    f.reservar(linhas.length * passo + 3);
    for (const l of linhas) {
      f.escrever(l, x, f.y + 3, 9, marca, true);
      f.y += passo;
    }
    f.y += 2;
  }
}

/** Gera o documento exclusivamente a partir da emissão integral já autorizada. */
export function gerarPdf(c: Catalogo, r: Resultado): Uint8Array {
  const d = r.definicao;
  if (
    !d.secoes.length ||
    d.secoes.length !== r.tabelas.length ||
    r.tabelas.some((t) => t.total !== t.linhas.length)
  ) {
    throw new Error("O resultado está incompleto. Reabra a emissão antes de baixar o PDF.");
  }
  const paisagem = d.secoes.some((s) => s.colunas.length > 6);
  const pdf = new jsPDF({
    unit: "mm",
    format: "a4",
    orientation: paisagem ? "landscape" : "portrait",
    compress: true,
    putOnlyUsedFonts: true,
    floatPrecision: 3,
  });
  const direita = pdf.internal.pageSize.getWidth() - margem;
  const largura = direita - margem;
  const altura = pdf.internal.pageSize.getHeight();
  conferirMinimoDePaginas(r, altura);
  const quando = horaEmissao.format(new Date(r.criadoEm));
  pdf.setProperties({ title: texto(d.nome), author: "Terrano", subject: "Relatórios" });
  pdf.setLanguage("pt-BR");

  function fonte(tamanho: number, negrito = false) {
    pdf.setFont("helvetica", negrito ? "bold" : "normal").setFontSize(tamanho);
  }
  function escrever(
    conteudo: string,
    x: number,
    y: number,
    tamanho: number,
    cor = tinta,
    negrito = false,
    alinhar: "left" | "center" | "right" = "left",
  ) {
    if (!conteudo) return;
    fonte(tamanho, negrito);
    pdf.setTextColor(cor).text(texto(conteudo), x, y, { align: alinhar });
  }
  function quebrar(conteudo: string, w: number, tamanho: number, negrito = false): string[] {
    // Uma única observação pode ocupar megabytes. O jsPDF aloca vetores
    // por caractere ao medir o texto. Manter o custo dessa etapa limitado.
    const bloco = 16_384;
    if (conteudo.length > bloco) {
      const linhas: string[] = [];
      const maximoPorPagina = Math.floor((altura - rodape - cabecalhoMinimo) / passo);
      for (let i = 0; i < conteudo.length; i += bloco) {
        linhas.push(...quebrar(conteudo.slice(i, i + bloco), w, tamanho, negrito));
        conferirLimite(pdf.getNumberOfPages() - 1 + Math.ceil(linhas.length / maximoPorPagina));
      }
      return linhas;
    }
    const str = texto(conteudo);
    fonte(tamanho, negrito);
    return str.includes("\n") || pdf.getTextWidth(str) > w
      ? pdf.splitTextToSize(str.replace(/ \(([^()]{1,10})\)$/, "\u00a0($1)"), w)
      : [str];
  }

  d.secoes.forEach((s, i) => {
    const t = r.tabelas[i];
    const origem = porFonte(c, s.fonte);
    const sitio = t.fazenda ? "Toda a fazenda" : c.sitios[0].nome;
    const periodo = contextoPeriodo(c, { ...d, secoes: [s] });
    const secao = (d.secoes.length > 1 ? `Seção ${i + 1} de ${d.secoes.length} · ` : "") + origem.nome;
    const quantidade = t.total.toLocaleString("pt-BR") + (t.total === 1 ? " registro" : " registros");

    const f: Folha = {
      pdf,
      x: margem,
      largura,
      y: 0,
      limite: altura - rodape,
      escrever,
      quebrar,
      reservar,
      paragrafo,
    };
    function novaPagina() {
      if (i || f.y) {
        // Gráficos, notas e linhas quebradas só revelam o tamanho ao paginar.
        conferirLimite(pdf.getNumberOfPages() + 1);
        pdf.addPage();
      }
      escrever("Terrano", margem, 14, 13, marca, true);
      escrever("Emitido em " + quando, direita, 14, 9, secundario, false, "right");
      pdf.setDrawColor("#b8d6cf").setLineWidth(0.3).line(margem, 18, direita, 18);
      f.y = 21;
      for (const l of quebrar(d.nome, largura, 17, true)) {
        escrever(l, margem, f.y + 5, 17, tinta, true);
        f.y += 7;
      }
      for (const l of quebrar(sitio + " · " + periodo, largura, 9.5)) {
        escrever(l, margem, f.y + 3, 9.5, secundario);
        f.y += 4.5;
      }
      f.y += 3;
      const partes = quebrar(secao, largura - 36, 10.5, true);
      escrever(quantidade, direita, f.y + 4, 9, secundario, false, "right");
      for (const l of partes) {
        escrever(l, margem, f.y + 4, 10.5, marca, true);
        f.y += 5;
      }
      f.y += 3;
    }
    function reservar(h: number) {
      if (f.y + h > f.limite) novaPagina();
    }
    function paragrafo(conteudo: string) {
      for (const l of quebrar(conteudo, largura, 9)) {
        reservar(4.5);
        escrever(l, margem, f.y + 3, 9, secundario);
        f.y += 4.5;
      }
      f.y += 1.5;
    }
    novaPagina();
    const notas = criterios(c, d, s, t);
    paragrafo(porLinha(origem));
    for (const l of notas.filter((l) => !t.avisos.includes(l))) paragrafo(l);
    f.y += 2;
    for (const g of graficosDaTabela(c, s, t)) desenharGrafico(f, g);
    desenharTabela(f, c, s, t, novaPagina);
    if (t.avisos.length) {
      reservar(12);
      escrever("Notas sobre os dados", margem, f.y + 3, 10, marca, true);
      f.y += 6;
      for (const l of new Set(t.avisos)) paragrafo(l);
    }
  });
  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    pdf.setPage(i);
    pdf
      .setLineWidth(0.2)
      .setDrawColor("#c7d8d3")
      .line(margem, altura - 15, direita, altura - 15);
    escrever("Terrano · Relatórios", margem, altura - 9, 8.5, secundario);
    escrever(`Página ${i} de ${n}`, direita, altura - 9, 8.5, secundario, false, "right");
  }
  return new Uint8Array(pdf.output("arraybuffer"));
}

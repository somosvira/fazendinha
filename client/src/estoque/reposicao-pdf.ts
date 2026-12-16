import { jsPDF } from "jspdf";
import { formatBRDateISO, getHojeISO } from "../lib/hoje";
import type { LinhaReposicao } from "./reposicao";

export type RelatorioReposicao = {
  itens: LinhaReposicao[];
  escopo: string;
  recorte: string;
  data?: string;
};

const ESQUERDA = 13;
const DIREITA = 197;
const LIMITE_TABELA = 274;
const ENTRELINHA = 4.5;
const colunas = [
  { titulo: "Produto / apresentação", x: 16, largura: 58 },
  { titulo: "Disponível", x: 78, largura: 26 },
  { titulo: "Mínimo", x: 108, largura: 25 },
  { titulo: "Motivo da reposição", x: 137, largura: 57 },
];

const tinta = [32, 60, 57] as const;
const corMarca = [0, 111, 104] as const;
const corSecundaria = [79, 101, 96] as const;

export function gerarPdfReposicao({ itens, escopo, recorte, data = getHojeISO() }: RelatorioReposicao) {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: "Reposição de estoque", author: "Terrano", subject: escopo });
  pdf.setLanguage("pt-BR");
  let y = 0;

  function fonte(tamanho: number, negrito = false) {
    pdf.setFont("helvetica", negrito ? "bold" : "normal");
    pdf.setFontSize(tamanho);
  }

  function quebrar(texto: string, largura: number, tamanho: number, negrito = false): string[] {
    fonte(tamanho, negrito);
    return pdf.splitTextToSize(texto.normalize("NFC"), largura);
  }

  function linha(posicao: number) {
    pdf.setDrawColor(215, 227, 223);
    pdf.setLineWidth(0.23);
    pdf.line(ESQUERDA, posicao, DIREITA, posicao);
  }

  function cabecalho() {
    fonte(12, true);
    pdf.setTextColor(...corMarca);
    pdf.text("Terrano", ESQUERDA, 17);
    linha(22);
    fonte(23, true);
    pdf.setTextColor(...tinta);
    pdf.text("Reposição de estoque", ESQUERDA, 35);
    const metadados = [
      ...quebrar(escopo, DIREITA - ESQUERDA, 10, true),
      ...quebrar(`${formatBRDateISO(data)} · ${recorte} · ${itens.length} ${itens.length === 1 ? "item" : "itens"}`, DIREITA - ESQUERDA, 10),
    ];
    pdf.setTextColor(...corSecundaria);
    metadados.forEach((texto, i) => pdf.text(texto, ESQUERDA, 43 + i * ENTRELINHA));
    const topo = 43 + metadados.length * ENTRELINHA;
    pdf.setFillColor(237, 244, 241);
    pdf.rect(ESQUERDA, topo, DIREITA - ESQUERDA, 9, "F");
    fonte(9, true);
    colunas.forEach(({ titulo, x }) => pdf.text(titulo, x, topo + 5.8));
    y = topo + 9;
  }

  cabecalho();
  for (const item of itens) {
    const [produto, saldo, minimo, motivo] = colunas;
    const nomes = quebrar(item.produto.nome, produto.largura, 10, true);
    const descricao = [item.produto.apresentacao, item.sitio].filter(Boolean).join("\n");
    const detalhes = descricao ? quebrar(descricao, produto.largura, 9) : [];
    const quantidades = quebrar(item.disponivel, saldo.largura, 10, true);
    const detalhesSaldo = item.detalhesDisponibilidade.flatMap(detalhe => quebrar(detalhe, saldo.largura, 9));
    const minimos = quebrar(item.minimo, minimo.largura, 10);
    const rotulos = quebrar(item.rotulo, motivo.largura, 10, true);
    const motivos = quebrar(item.motivo, motivo.largura, 9);
    const altura = Math.max(19, 6 + ENTRELINHA * Math.max(nomes.length + detalhes.length, quantidades.length + detalhesSaldo.length, minimos.length, rotulos.length + motivos.length));
    if (y + altura > LIMITE_TABELA) { pdf.addPage(); cabecalho(); }

    function escrever(textos: string[], x: number, margem: number, negrito: boolean, tamanho: number) {
      fonte(tamanho, negrito);
      const [vermelho, verde, azul] = negrito ? tinta : corSecundaria;
      pdf.setTextColor(vermelho, verde, azul);
      textos.forEach((texto, i) => pdf.text(texto, x, y + 6 + (i + margem) * ENTRELINHA));
    }

    escrever(nomes, produto.x, 0, true, 10);
    escrever(detalhes, produto.x, nomes.length, false, 9);
    escrever(quantidades, saldo.x, 0, true, 10);
    escrever(detalhesSaldo, saldo.x, quantidades.length, false, 9);
    escrever(minimos, minimo.x, 0, false, 10);
    escrever(rotulos, motivo.x, 0, true, 10);
    escrever(motivos, motivo.x, rotulos.length, false, 9);
    y += altura;
    linha(y);
  }

  const paginas = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    pdf.setPage(pagina);
    linha(281);
    fonte(9);
    pdf.setTextColor(...corSecundaria);
    pdf.text(`Página ${pagina} de ${paginas}`, DIREITA, 287, { align: "right" });
  }
  return pdf;
}

import type { Folha } from "./pdf";
import { coresGraficos, type GraficoPronto } from "./graficos";

// A mesma escala vale para todas as partes de um gráfico de colunas.
function escala(g: GraficoPronto) {
  const valores = g.pontos.flatMap((p) => p.valores).filter((v): v is number => v != null && Number.isFinite(v));
  if (!valores.length) return;
  const menor = Math.min(...valores),
    maior = Math.max(...valores);
  const magnitude = Math.max(Math.abs(menor), Math.abs(maior));
  const contagem = g.calculo === "contagem";
  const expoente =
    !contagem && magnitude && (magnitude >= 1e7 || magnitude < 0.001) ? Math.floor(Math.log10(magnitude)) : 0;
  const fator = 10 ** expoente || Number.MIN_VALUE;
  let de = menor / fator,
    ate = maior / fator;
  if (g.tipo !== "linha") {
    de = Math.min(de, 0);
    ate = Math.max(ate, 0);
  }
  if (de === ate) {
    const folga = Math.abs(de) * 0.1;
    de -= folga;
    ate += folga || 1;
  }
  // Intervalos legíveis, mantendo todos os dados dentro da escala.
  const intervalo = Math.max((ate - de) / 4, contagem ? 1 : 0);
  const ordem = 10 ** Math.floor(Math.log10(intervalo));
  const opcoes = contagem ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  const passo = (opcoes.find((n) => n * ordem >= intervalo) ?? 10) * ordem;
  const inicial = Math.floor(de / passo);
  const n = Math.ceil(ate / passo) - inicial;
  const marcas = Array.from({ length: n + 1 }, (_, i) => (inicial + i) * passo);
  const formato = new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: Math.min(15, Math.max(0, 1 - Math.floor(Math.log10(passo)))),
  });
  return {
    marcas: marcas.map((v) => ({
      texto: formato.format(v) + (expoente && v !== 0 ? "e" + expoente : ""),
      zero: v === 0,
    })),
    proporcao: (valor: number) => (valor / fator - marcas[0]) / (n * passo),
  };
}

type Escala = NonNullable<ReturnType<typeof escala>>;
type Ponto = [number, number];

function desenharPontos(f: Folha, g: GraficoPronto, e: Escala, h: number) {
  const { pdf, x, y, largura } = f;
  pdf.setFont("helvetica", "normal").setFontSize(8);
  const recuo = Math.max(15, ...e.marcas.map((m) => pdf.getTextWidth(m.texto) + 3));
  const inicio = x + recuo,
    fim = x + largura - 1,
    w = fim - inicio;
  const base = y + h;
  const posicao = (n: number) => base - h * e.proporcao(n);
  const zero = posicao(0);
  const faixa = w / g.pontos.length;
  const centro = (i: number) => inicio + (i + 0.5) * faixa;
  e.marcas.forEach((m, i) => {
    const py = base - (h * i) / (e.marcas.length - 1);
    pdf
      .setDrawColor(m.zero ? "#97b7b1" : "#dce7e4")
      .setLineWidth(m.zero ? 0.32 : 0.18)
      .line(inicio, py, fim, py);
    f.escrever(m.texto, inicio - 2, py + 1, 8, "#526863", false, "right");
  });
  if (g.tipo === "coluna") {
    const larguraGrupo = Math.min(faixa * 0.76, 10 * g.series.length);
    const coluna = larguraGrupo / g.series.length;
    g.pontos.forEach((p, i) => {
      p.valores.forEach((v, j) => {
        if (v == null) return;
        const topo = posicao(v);
        const esquerda = centro(i) - larguraGrupo / 2 + j * coluna;
        pdf
          .setFillColor(coresGraficos[j])
          .rect(esquerda, Math.min(topo, zero), coluna * 0.92, Math.abs(zero - topo), "F");
      });
    });
  } else {
    // Lacunas interrompem a curva. Um ponto isolado continua visível.
    const segmentos = g.series.map((_, j) => {
      const partes: Ponto[][] = [];
      let atual: Ponto[] = [];
      g.pontos.forEach((p, i) => {
        const v = p.valores[j];
        if (v == null) {
          atual = [];
          return;
        }
        if (!atual.length) partes.push(atual);
        atual.push([centro(i), posicao(v)]);
      });
      return partes;
    });
    function curva(pontos: Ponto[], preencher = false) {
      const passos = pontos.slice(1).map(([a, b], i) => [a - pontos[i][0], b - pontos[i][1]]);
      pdf.lines(passos, pontos[0][0], pontos[0][1], [1, 1], preencher ? "F" : "S", preencher);
    }
    if (g.tipo === "area") {
      pdf.saveGraphicsState();
      const transparencia = pdf.GState({ opacity: 0.18 });
      pdf.setGState(transparencia);
      segmentos.forEach((partes, j) => {
        pdf.setFillColor(coresGraficos[j]);
        for (const parte of partes)
          if (parte.length > 1) curva([[parte[0][0], zero], ...parte, [parte[parte.length - 1][0], zero]], true);
      });
      pdf.restoreGraphicsState();
    }
    segmentos.forEach((partes, j) => {
      pdf.setDrawColor(coresGraficos[j]).setFillColor(coresGraficos[j]).setLineWidth(0.58);
      for (const parte of partes) {
        if (parte.length > 1) curva(parte);
        if (g.pontos.length <= 38 || parte.length === 1) {
          for (const [a, b] of parte) pdf.circle(a, b, 0.86, "F");
        }
      }
    });
  }
  // Legendas espaçadas com o primeiro e o último grupo sempre presentes.
  const total = g.pontos.length;
  const qtd = Math.min(total, Math.floor(w / 27));
  const espaco = qtd < 2 ? 25 : Math.min(26, Math.floor((total - 1) / (qtd - 1)) * faixa);
  for (let i = 0; i < qtd; i++) {
    const indice = qtd === 1 ? 0 : Math.round((i * (total - 1)) / (qtd - 1));
    const tick = centro(indice);
    pdf
      .setLineWidth(0.15)
      .setDrawColor("#9ab2ae")
      .line(tick, base, tick, base + 1.3);
    // A legenda mostra até duas linhas. Não medir uma anotação inteira aqui.
    const partes = f.quebrar(g.pontos[indice].rotulo.slice(0, 256), espaco - 4, 7.8);
    partes.slice(0, 2).forEach((l, j) => {
      const legenda = l + (j === 1 && partes.length > 2 ? "..." : "");
      const metade = pdf.getTextWidth(legenda) / 2;
      const px = Math.max(inicio + metade, Math.min(fim - metade, tick));
      f.escrever(legenda, px, base + 4.6 + j * 3.4, 7.8, "#526863", false, "center");
    });
  }
  f.y = base + 10;
}

export function desenharGrafico(f: Folha, g: GraficoPronto) {
  const e = escala(g);
  if (!e) {
    f.reservar(12);
    f.paragrafo(g.titulo);
    f.paragrafo("Sem valores para representar neste gráfico.");
  } else {
    const { x, pdf, largura } = f;
    const limite =
      g.tipo === "coluna" ? Math.floor(largura / Math.max(4, g.series.length * 1.5)) : g.pontos.length;
    const partes = Math.ceil(g.pontos.length / limite);
    for (let i = 0; i < partes; i++) {
      const pontos = g.pontos.slice(i * limite, (i + 1) * limite);
      const titulo = g.titulo + (partes > 1 ? ` · Parte ${i + 1} de ${partes}` : "");
      const nomes = f.quebrar(titulo, largura, 11, true);
      const resumo = f.quebrar(g.resumo, largura, 9);
      const eixo = f.quebrar(g.eixo, largura, 8.5, true);
      const larguraLegenda = largura / g.series.length;
      const legenda = g.series.map((serie) => f.quebrar(serie, larguraLegenda - 8, 8.5));
      const alturaLegenda = Math.max(...legenda.map((l) => l.length)) * 3.6;
      const texto = nomes.length * 5 + resumo.length * 4 + alturaLegenda + eixo.length * 4 + 21;
      f.reservar(texto + 53);
      for (const nome of nomes) {
        f.escrever(nome, x, f.y + 3, 11, "#203c39", true);
        f.y += 5;
      }
      for (const l of resumo) {
        f.escrever(l, x, f.y + 3, 9, "#526863");
        f.y += 4;
      }
      f.y += 2;
      legenda.forEach((ls, j) => {
        const px = x + j * larguraLegenda;
        pdf.setFillColor(coresGraficos[j]).rect(px, f.y + 0.3, 4, 2.5, "F");
        ls.forEach((l, k) => f.escrever(l, px + 5.5, f.y + 2.7 + k * 3.6, 8.5));
      });
      f.y += alturaLegenda + 5;
      const h = Math.min(52, f.limite - f.y - 14 - eixo.length * 4);
      if (h < 20) throw new Error("Reduza o tamanho dos títulos do gráfico para gerar o PDF.");
      desenharPontos(f, { ...g, pontos }, e, h);
      for (const l of eixo) {
        f.escrever(l, x + largura / 2, f.y + 2, 8.5, "#526863", true, "center");
        f.y += 4;
      }
      f.y += 5;
    }
  }
  for (const n of g.notas) f.paragrafo(n);
}

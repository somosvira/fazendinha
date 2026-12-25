import {
  campo,
  valor,
  porFonte,
  tituloComUnidade,
  type Catalogo,
  type Secao,
  type Tabela,
  type Grafico,
  type SerieGrafico,
} from "./dados";

export const coresGraficos = ["#006F68", "#A96115", "#3867A6", "#96486E"];
export const calculos = { soma: "Soma", media: "Média", minimo: "Mínimo", maximo: "Máximo", contagem: "Contagem" };
export const intervalos = { dia: "Dia", mes: "Mês", ano: "Ano" };
export type GraficoPronto = {
  titulo: string;
  tipo: Grafico["tipo"];
  calculo: Grafico["calculo"];
  eixo: string;
  series: string[];
  pontos: SerieGrafico["pontos"];
  notas: string[];
  resumo: string;
};

export function isolado(g: GraficoPronto, serie: number, i: number) {
  return (
    g.pontos[i].valores[serie] != null &&
    g.pontos[i - 1]?.valores[serie] == null &&
    g.pontos[i + 1]?.valores[serie] == null
  );
}

export function mostrarMarcadores(g: GraficoPronto, serie: number) {
  return g.pontos.length <= 40 || g.pontos.some((_, i) => isolado(g, serie, i));
}

export function usadaEmGrafico(s: Secao, i: number) {
  return !!s.graficos?.some((g) => g.eixo === i || g.valores.includes(i));
}
export function tipoColuna(c: Catalogo, s: Secao, i: number) {
  const col = s.colunas[i];
  return col.agregacao === "contagem" ? "numero" : (campo(c, col).tipo ?? "texto");
}
export function apresentarGrafico(c: Catalogo, s: Secao, g: Grafico, dados: SerieGrafico): GraficoPronto {
  const col = s.colunas[g.eixo],
    tipo = tipoColuna(c, s, g.eixo);
  const eixo = tituloComUnidade(c, col);
  const nomes = g.valores.map((i) => {
    const y = s.colunas[i];
    const nome = tituloComUnidade(c, y);
    if (g.calculo === "contagem") return "Contagem · " + (y.titulo?.trim() || campo(c, y).nome);
    return nome;
  });
  const series = nomes.map((nome, i) => {
    if (nomes.indexOf(nome) === nomes.lastIndexOf(nome)) return nome;
    const j = g.valores[i];
    return nome + " · " + porFonte(c, s.colunas[j].fonte).nome + " (" + (j + 1) + ")";
  });
  const grupo = tipo === "data" ? intervalos[g.intervalo ?? "dia"].toLowerCase() : eixo;
  const notas: string[] = [];
  if (dados.semEixo)
    notas.push(
      dados.semEixo.toLocaleString("pt-BR") +
        (dados.semEixo === 1 ? " registro sem " : " registros sem ") +
        eixo +
        ".",
    );
  if (dados.aviso) notas.push(dados.aviso);
  return {
    titulo: g.titulo?.trim() || (series.length === 1 ? series[0] + " por " + grupo : "Comparação por " + grupo),
    tipo: g.tipo,
    calculo: g.calculo,
    eixo,
    series,
    resumo: calculos[g.calculo] + " por " + grupo,
    notas,
    pontos: dados.pontos.map((p) =>
      tipo === "texto" ? { ...p, rotulo: valor(p.rotulo, campo(c, col), col) } : p,
    ),
  };
}
export function graficosDaTabela(c: Catalogo, s: Secao, t: Tabela): GraficoPronto[] {
  return (s.graficos ?? []).map((g, i) => {
    const dados = t.graficos?.[i];
    if (!dados) throw new Error("Os dados do gráfico não estão disponíveis. Gere uma nova emissão.");
    return apresentarGrafico(c, s, g, dados);
  });
}

import type { ComponentType } from "react";
import { fmtMoneyExact } from "../lib/moeda";

export type ChartType = "line" | "bar";
export type EntradaSaidaPoint = { data: string; rotulo?: string; entradas: number; saidas: number };

/** Linhas mostram a evolução do total; barras preservam o movimento de cada período. */
export function serieEntradaSaida(data: EntradaSaidaPoint[], tipo: ChartType): EntradaSaidaPoint[] {
  if (tipo === "bar") return data;
  let entradas = 0;
  let saidas = 0;
  return data.map((ponto) => {
    entradas += ponto.entradas;
    saidas += ponto.saidas;
    return { ...ponto, entradas, saidas };
  });
}

/** A API devolve um ponto por mês (sempre no dia 1) quando o período cruza meses, e um por dia dentro de um mês. */
export function serieEhMensal(data: EntradaSaidaPoint[]) {
  return data.length > 1 && data.every((ponto) => ponto.data.endsWith("-01")) && new Set(data.map((ponto) => ponto.data.slice(0, 7))).size === data.length;
}

const formatoMes = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Rótulos únicos por ponto: o Recharts localiza o ponto ativo pelo rótulo do eixo, então repetidos travam o tooltip no primeiro. */
export function pontosEntradaSaida(data: EntradaSaidaPoint[], tipo: ChartType) {
  const mensal = data.length > 31 || serieEhMensal(data);
  return serieEntradaSaida(data, tipo).map((ponto) => {
    const rotulo = ponto.rotulo ?? (mensal
      ? formatoMes.format(new Date(`${ponto.data.slice(0, 7)}-01T00:00:00Z`)).replace(" de ", "/")
      : null);
    return {
      ...ponto,
      rotuloEixo: rotulo ?? String(Number(ponto.data.slice(8, 10))),
      rotuloTooltip: rotulo ?? ponto.data.slice(0, 10).split("-").reverse().join("/"),
    };
  });
}

export type OpcoesFluxo = {
  data: EntradaSaidaPoint[];
  tipo?: ChartType;
  compacto?: boolean;
  vocabulario?: "receitas-despesas" | "entradas-saidas";
};

export type DesenhoFluxoProps = Required<Omit<OpcoesFluxo, "data">> & {
  pontos: ReturnType<typeof pontosEntradaSaida>;
  entradas: string;
  saidas: string;
};

// O texto e o desenho usam os mesmos pontos. Só o desenho depende do Recharts.
export function FluxoComLista({
  data, tipo = "line", compacto = false, vocabulario = "receitas-despesas", Desenho,
}: OpcoesFluxo & { Desenho: ComponentType<DesenhoFluxoProps> }) {
  const entradas = vocabulario === "entradas-saidas" ? "Entradas" : "Receitas";
  const saidas = vocabulario === "entradas-saidas" ? "Saídas" : "Despesas";
  const pontos = pontosEntradaSaida(data, tipo);
  return <>
    <Desenho pontos={pontos} tipo={tipo} compacto={compacto} vocabulario={vocabulario} entradas={entradas} saidas={saidas} />
    <ul className="sr-only" aria-label={tipo === "line" ? "Totais acumulados do gráfico" : "Valores do gráfico"}>
      {pontos.map(ponto => <li key={ponto.data}>
        {ponto.rotuloTooltip} — {entradas}: {fmtMoneyExact(ponto.entradas)}; {saidas}: {fmtMoneyExact(ponto.saidas)}
      </li>)}
    </ul>
  </>;
}

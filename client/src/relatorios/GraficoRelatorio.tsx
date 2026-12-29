import { eixoHorizontal, eixoVertical, gradeHorizontal } from "@/components/rotulosEixo";
import { Pencil } from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { coresGraficos, mostrarMarcadores, type GraficoPronto } from "./graficos";

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const abreviado = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const formatar = (n: number) =>
  n !== 0 && Math.abs(n) < 0.0001 ? n.toExponential(2).replace(".", ",") : numero.format(n);
const eixoY = (n: number) => (Math.abs(n) >= 10000 ? abreviado.format(n) : formatar(n));
function eixoX(texto: string, largura: number) {
  // Reserva a metade do eixo para cada ponta no celular. A dica mantém o nome completo.
  const limite = Math.max(1, Math.min(15, Math.floor((largura - 8) / 8)));
  const letras = Array.from(texto);
  return letras.length > limite ? letras.slice(0, limite - 1).join("") + "…" : texto;
}

export function GraficoRelatorio({
  g,
  editar,
  imprimir = false,
  pendente = false,
}: {
  g: GraficoPronto;
  editar?: () => void;
  imprimir?: boolean;
  pendente?: boolean;
}) {
  const temValores = g.pontos.some((p) => p.valores.some((v) => v !== null));
  // Em telas estreitas, preserve a largura de cada barra e permita rolar o gráfico.
  const larguraMinima = g.tipo === "coluna" ? 80 + g.pontos.length * 16 * g.series.length : 0;
  const contagemMaxima =
    g.calculo === "contagem" ? Math.max(1, ...g.pontos.flatMap((p) => p.valores.map((v) => v ?? 0))) : undefined;
  const desenho = (
    <ComposedChart
      data={g.pontos}
      width={imprimir ? 870 : undefined}
      height={220}
      margin={{ top: 10, left: 0, bottom: 0, right: 16 }}
      accessibilityLayer={!imprimir}
      title={g.titulo}
    >
      <CartesianGrid {...gradeHorizontal} stroke="#dfe7e5" />
      <XAxis
        dataKey="rotulo"
        axisLine={false}
        tickLine={false}
        tickMargin={8}
        {...eixoHorizontal(128, 12, "#526863", eixoX)} />
      <YAxis
        width={62}
        allowDecimals={g.calculo !== "contagem"}
        tickCount={contagemMaxima ? Math.min(5, contagemMaxima + 1) : 5}
        domain={g.tipo === "linha" ? ["auto", "auto"] : undefined}
        axisLine={false}
        tickLine={false}
        tickFormatter={eixoY} {...eixoVertical(12, "#526863")} />
      {!imprimir && (
        <Tooltip
          isAnimationActive={false}
          filterNull={false}
          cursor={{ fill: "#006F6810", stroke: "#b1c9c6" }}
          content={({ active, payload }) => {
            const ponto = payload?.[0]?.payload as GraficoPronto["pontos"][number] | undefined;
            return active && ponto ? (
              <div className="cr-dica">
                <strong>{ponto.rotulo}</strong>
                {g.series.map((nome, j) => (
                  <div key={j} style={{ color: coresGraficos[j] }}>
                    {nome} · <b>{ponto.valores[j] === null ? "—" : formatar(ponto.valores[j])}</b>
                  </div>
                ))}
              </div>
            ) : null;
          }}
        />
      )}
      {g.series.map((nome, j) => {
        const cor = coresGraficos[j];
        const props = { dataKey: "valores[" + j + "]", name: nome, isAnimationActive: false };
        if (g.tipo === "coluna") return <Bar key={j} {...props} fill={cor} maxBarSize={48} />;
        const pontos = mostrarMarcadores(g, j);
        const estilo = {
          stroke: cor,
          strokeWidth: 2.5,
          dot: pontos ? { r: 3, stroke: "white", strokeWidth: 1, fill: cor } : false,
        };
        if (g.tipo === "area") return <Area key={j} {...props} {...estilo} fill={cor} fillOpacity={0.14} />;
        return <Line key={j} {...props} {...estilo} />;
      })}
    </ComposedChart>
  );
  return (
    <figure className="cr-grafico" aria-label={g.titulo}>
      <figcaption>
        <div>
          <h3>{g.titulo}</h3>
          <small>
            {g.resumo}
            {g.resumo.endsWith(" por " + g.eixo) ? "" : " · " + g.eixo}
          </small>
        </div>
        {editar && (
          <button onClick={editar} aria-label="Editar gráfico">
            <Pencil /> Editar
          </button>
        )}
      </figcaption>
      <div className="cr-legenda">
        {g.series.map((nome, i) => (
          <span key={i}>
            <i style={{ backgroundColor: coresGraficos[i] }} />
            {nome}
          </span>
        ))}
      </div>
      {temValores ? (
        <div className="cr-visual">
          {imprimir ? (
            desenho
          ) : (
            <ResponsiveContainer width="100%" height={220} minWidth={larguraMinima}>
              {desenho}
            </ResponsiveContainer>
          )}
        </div>
      ) : (
        !pendente && <small>Sem valores para exibir neste recorte.</small>
      )}
      {g.notas.map((n) => (
        <small key={n}>{n}</small>
      ))}
    </figure>
  );
}

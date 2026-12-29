import { eixoHorizontal, eixoVertical, gradeHorizontal } from "@/components/rotulosEixo";
import { ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip } from "recharts";

interface Props {
  pontos: { dataAmostra: string; valor: number }[];
  unidade: string | null;
  rotulo: string;
}

export default function LinhaParametroQualidade({ pontos, unidade, rotulo }: Props) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={pontos} margin={{ top: 15, right: 25, bottom: 10, left: 15 }}>
        <CartesianGrid {...gradeHorizontal} stroke="var(--border)" />
        <XAxis dataKey="dataAmostra" tickFormatter={v => String(v).split("-").reverse().slice(0, 2).join("/")} {...eixoHorizontal(64, 11)} />
        <YAxis domain={["auto", "auto"]} tickFormatter={v => Number(v).toLocaleString("pt-BR")} {...eixoVertical(11)} />
        <Tooltip labelFormatter={v => String(v).split("-").reverse().join("/")}
          formatter={v => [`${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 12 })} ${unidade ?? ""}`, rotulo]} />
        <Line type="linear" dataKey="valor" stroke="var(--primary)" strokeWidth={2} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

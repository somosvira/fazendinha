import { eixoHorizontal, eixoVertical, gradeHorizontal } from "@/components/rotulosEixo";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DiaRitmoLeite } from "./RitmoLeite";

export default function BarrasRitmoLeite({ dias }: { dias: DiaRitmoLeite[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={dias} accessibilityLayer>
        <CartesianGrid {...gradeHorizontal} stroke="var(--border)" />
        <XAxis
          dataKey="data"
          tickFormatter={(d) =>
            String(d).slice(5).split("-").reverse().join("/")
          } {...eixoHorizontal(60, 12)} />
        <YAxis tickFormatter={v => `${v} L`} width={68} {...eixoVertical(12)} />
        <Tooltip
          formatter={(v) =>
            `${Number(v).toLocaleString("pt-BR")} L conhecidos`
          }
          labelFormatter={(d) => String(d).split("-").reverse().join("/")}
        />
        <Bar
          dataKey="litros"
          name="Volume conhecido"
          maxBarSize={48}
          isAnimationActive={false}
        >
          {dias.map((d) => (
            <Cell
              key={d.data}
              fill={(d.estado === "PARCIAL" || d.estado === "FINALIDADE_PENDENTE") ? "var(--warn)" : "var(--primary)"}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

import { eixoHorizontal, eixoVertical, gradeHorizontal } from "@/components/rotulosEixo";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine } from "recharts";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });

export default function GraficoCaixaMensal({ dados }: { dados: { nome: string; Recebido: number; Pago: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart accessibilityLayer={false} data={dados} margin={{ top: 12, right: 8, left: 0, bottom: 5 }}>
        <CartesianGrid {...gradeHorizontal} stroke="var(--ger-borda)" />
        <XAxis dataKey="nome" {...eixoHorizontal(72, 12)} />
        <YAxis width={76} tickFormatter={moeda.format} {...eixoVertical(12)} />
        <ReferenceLine y={0} stroke="var(--ger-suave)" />
        <Legend />
        <Bar dataKey="Recebido" fill="var(--ger-verde)" isAnimationActive={false} />
        <Bar dataKey="Pago" fill="var(--ger-saida)" isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

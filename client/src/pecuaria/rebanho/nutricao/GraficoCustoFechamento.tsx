import { Cell, Pie, PieChart } from "recharts";
import { ChartContainer, ChartTooltip } from "../../../components/ui/chart";
import { brl } from "../../../financeiro/financeiro-ui";

type Item = { id: string; nome: string; valor: number };

export default function GraficoCustoFechamento({ dados, cores }: { dados: Item[]; cores: string[] }) {
  return (
    <ChartContainer config={{ valor: { label: "Custo conhecido", color: cores[0] } }}>
      <PieChart>
        <Pie data={dados} dataKey="valor" nameKey="nome" innerRadius="58%" outerRadius="85%" stroke="white" strokeWidth={2} isAnimationActive={false}>
          {dados.map((item, indice) => <Cell key={item.id} fill={cores[indice % cores.length]} />)}
        </Pie>
        <ChartTooltip formatter={(v, nome) => [brl(Number(v)), String(nome)]} />
      </PieChart>
    </ChartContainer>
  );
}

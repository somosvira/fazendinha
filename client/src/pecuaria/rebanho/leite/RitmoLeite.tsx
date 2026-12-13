import { AjudaCampo } from "@/components/Dica";
import { TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { SecaoDetalhesLeite } from "./SecaoDetalhesLeite";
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
import { formatarLitros } from "./modelo";
export interface DiaRitmoLeite {
  data: string;
  litros: number | null;
  estado: "SEM_FOLHA" | "SEM_PARTICIPANTES" | "SEM_ANIMAIS_ELEGIVEIS" | "FINALIDADE_PENDENTE" | "PARCIAL" | "COMPLETA";
  esperadas: number | null;
  resolvidas: number | null;
  pendentes: number | null;
}
const rotulos = {
  SEM_FOLHA: "Sem folha",
  SEM_ANIMAIS_ELEGIVEIS: "Sem animais elegíveis na data",
  FINALIDADE_PENDENTE: "Finalidade histórica a conciliar",
  SEM_PARTICIPANTES: "Sem participação no recorte",
  PARCIAL: "Parcial",
  COMPLETA: "Completa",
};
export function RitmoLeite({ dias }: { dias: DiaRitmoLeite[] }) {
  if (!dias.length) return null;
  return (
    <section aria-label="Ritmo da produção">
      <h2>Litros conhecidos por dia </h2>

      <div style={{ height: 260, minWidth: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dias} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="data"
              tickFormatter={(d) =>
                String(d).slice(5).split("-").reverse().join("/")
              }
              minTickGap={24}
            />
            <YAxis unit=" L" width={68} />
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
      </div>
      <SecaoDetalhesLeite  titulo={<>Conferir cobertura de cada dia</>}>

        <TabelaFinanceira compacta rotulo="Produção e cobertura diárias" itens={dias} chaveDe={d => d.data} colunas={[
          { chave: "data", titulo: "Data", principal: true, celula: d => d.data.split("-").reverse().join("/") },
          { chave: "litros", titulo: "Litros conhecidos", alinhamento: "direita", celula: d => formatarLitros(d.litros) },
          { chave: "cobertura", titulo: "Cobertura", resumo: true, celula: d => d.esperadas === null ? "Cobertura não informada" : `${d.resolvidas} de ${d.esperadas} resolvidas` },
          { chave: "situacao", titulo: "Situação", resumo: true, celula: d => rotulos[d.estado] },
        ]} />
      </SecaoDetalhesLeite>
    </section>
  );
}

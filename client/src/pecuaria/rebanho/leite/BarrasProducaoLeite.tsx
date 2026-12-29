import { eixoHorizontal, eixoVertical, gradeHorizontal } from "@/components/rotulosEixo";
import { useId } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { GrupoProducaoGrafico } from "./GraficoProducaoLeite";
import { formatarLitros } from "./modelo";

// No eixo compacto o ano só é redundante se todas as datas forem do mesmo ano.
// A dica e a descrição acessível sempre mantêm a data completa.
function rotuloEixo(periodo: string, mesmoAno: boolean) {
  const [ano, mes, dia] = periodo.split("-");
  if (!mes) return periodo;
  if (!dia) return `${mes}/${ano.slice(-2)}`;
  return mesmoAno ? `${dia}/${mes}` : `${dia}/${mes}/${ano.slice(-2)}`;
}

export default function BarrasProducaoLeite({ grupos }: { grupos: GrupoProducaoGrafico[] }) {
  const padraoParcial = `leite-parcial-${useId().replace(/:/g, "")}`;
  const mesmoAno = grupos.every(g => g.periodo.slice(0, 4) === grupos[0].periodo.slice(0, 4));
  return (
    <div className="leite-grafico-area" aria-hidden="true"><ResponsiveContainer width="100%" height={240} minWidth={0}>
      <BarChart data={grupos} margin={{ top: 12, right: mesmoAno ? 22 : 32, left: 0, bottom: 4 }} accessibilityLayer={false}>
        <defs><pattern id={padraoParcial} width={8} height={8} patternUnits="userSpaceOnUse"><rect width={8} height={8} fill="var(--primary)" /><path d="M-2 2L2-2M0 8L8 0M6 10L10 6" stroke="var(--card)" strokeWidth={2} /></pattern></defs>
        <CartesianGrid {...gradeHorizontal} stroke="var(--border)" />
        <XAxis dataKey="periodo" tickFormatter={v => rotuloEixo(String(v), mesmoAno)} tickLine={false} axisLine={false} {...eixoHorizontal(mesmoAno ? 52 : 70, 12)} />
        <YAxis tickFormatter={v => `${Number(v).toLocaleString("pt-BR")} L`} tickLine={false} axisLine={false} width={78} domain={[0, "auto"]} {...eixoVertical(12)} />
        <Tooltip labelFormatter={v => String(v).split("-").reverse().join("/")} formatter={v => [formatarLitros(v == null ? null : Number(v)), "Volume conhecido"]} />
        <Bar dataKey="litros" maxBarSize={64} radius={[3, 3, 0, 0]} isAnimationActive={false}>{grupos.map(g => <Cell key={g.periodo} fill={g.completa ? "var(--primary)" : `url(#${padraoParcial})`} stroke={g.completa ? undefined : "var(--primary)"} />)}</Bar>
      </BarChart>
    </ResponsiveContainer></div>
  );
}

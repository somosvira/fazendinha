import { eixoHorizontal, eixoVertical, gradeHorizontal } from "@/components/rotulosEixo";
import { Empty } from "@/financeiro/financeiro-ui";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Activity } from "lucide-react";
import { CardFicha } from "../ui";
import type { AnimalFicha } from "../types";
import { formatarDataBR } from "../lib/rotulos";
import { ICONES_TABELA } from "../../../components/iconesTabela";
export function EvolucaoEcc({ historico = [] }: { historico?: AnimalFicha["historicoEcc"] }) {
  const escalas = [...new Set(historico.filter(e => e.escalaMin !== null && e.escalaMax !== null).map(e => `${e.escalaMin}:${e.escalaMax}`))];
  return <CardFicha titulo="Escore de condição corporal (ECC)" icon={Activity}>
    {!historico.length ? <Empty>Nenhuma avaliação registrada.</Empty> : <>
      {escalas.map(escala => { const [min, max] = escala.split(":").map(Number); const pontos = historico.filter(e => e.valor !== null && e.escalaMin === min && e.escalaMax === max);
        return pontos.length > 1 ? <div key={escala} className="mt-3"><p>Escala {min}–{max}</p><div className="h-48" role="img" aria-label={`Evolução do escore de condição corporal (ECC) na escala ${min} a ${max}; valores no histórico abaixo`}><ResponsiveContainer width="100%" height="100%"><LineChart data={pontos}><CartesianGrid {...gradeHorizontal}/><XAxis dataKey="data" tickFormatter={formatarDataBR} {...eixoHorizontal(90, 12)} /><YAxis domain={[min,max]} {...eixoVertical(12)} /><Tooltip labelFormatter={v => formatarDataBR(String(v))}/><Line dataKey="valor" name="Valor" stroke="var(--color-primary, #326861)" strokeWidth={2} connectNulls={false}/></LineChart></ResponsiveContainer></div></div> : null; })}
      <ConsultaOperacional icone={ICONES_TABELA.peso} rotulo="Histórico de avaliações" itens={[...historico].reverse()} chaveDe={e => e.id} colunas={[
        { chave: "data", titulo: "Data", principal: true, celula: e => formatarDataBR(e.data) },
        { chave: "ecc", titulo: "Valor", celula: e => e.valor?.toLocaleString("pt-BR") ?? "Não informado" },
        { chave: "escala", titulo: "Escala", celula: e => e.escalaMin != null && e.escalaMax != null ? `${e.escalaMin}–${e.escalaMax}` : "Não informada" },
        { chave: "responsavel", titulo: "Responsável", celula: e => e.responsavel ?? "Não informado" },
      ]} />
    </>}
  </CardFicha>;
}

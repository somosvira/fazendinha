import { TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { SecaoDetalhesLeite } from "./SecaoDetalhesLeite";
import { lazy } from "react";
import { GraficoSobDemanda } from "@/components/GraficoSobDemanda";
import { formatarLitros } from "./modelo";

const BarrasRitmoLeite = lazy(() => import("./BarrasRitmoLeite"));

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
        <GraficoSobDemanda altura={260}><BarrasRitmoLeite dias={dias} /></GraficoSobDemanda>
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

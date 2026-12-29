import { lazy } from "react";
import { GraficoSobDemanda } from "@/components/GraficoSobDemanda";
import { formatarLitros } from "./modelo";
import { BarChart3 } from "lucide-react";
import { Empty } from "@/financeiro/financeiro-ui";

export interface GrupoProducaoGrafico { periodo: string; litros: number | null; completa: boolean }
const BarrasProducaoLeite = lazy(() => import("./BarrasProducaoLeite"));

/** Null permanece ausente; zero é uma aferição conhecida, sem barra de volume. */
export function GraficoProducaoLeite({ grupos }: { grupos: GrupoProducaoGrafico[] }) {
  const titulo = <h2>Produção registrada </h2>;
  if (!grupos.some(g => g.litros != null)) return <figure className="leite-grafico-producao" aria-label="Evolução da produção em litros"><figcaption>{titulo}</figcaption><Empty icone={BarChart3}>Nenhum volume aferido neste período</Empty></figure>;
  return <figure className="leite-grafico-producao" aria-label="Evolução da produção em litros">
    <figcaption>{titulo}<span><i />Cobertura completa <i className="parcial" />Cobertura parcial</span></figcaption>
    <GraficoSobDemanda altura={240}><BarrasProducaoLeite grupos={grupos} /></GraficoSobDemanda>

    <ul className="sr-only" aria-label="Valores do gráfico">{grupos.map(g => <li key={g.periodo}>{g.periodo}: {g.litros === null ? "Não aferido" : formatarLitros(g.litros)}; cobertura {g.completa ? "completa" : "parcial"}.</li>)}</ul>
  </figure>;
}

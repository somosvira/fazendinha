import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import "./revisao-manejo.css";

export type ItemRevisaoManejo = {
  id: string;
  animal: string;
  data: string;
  resumo: string;
  alerta?: string;
  detalhes: ReactNode;
};

type Props = {
  titulo: string;
  contexto: string;
  itens: ItemRevisaoManejo[];
  ocupado: boolean;
  onVoltar?: () => void;
  destinoVolta?: string;
  rodape: ReactNode;
};

export function DadosRevisaoManejo({ campos }: { campos: ReadonlyArray<readonly [string, ReactNode]> }) {
  return <dl className="pm-dados-revisao">
    {campos.map(([rotulo, valor], i) => <div key={i}>
      <dt>{rotulo}</dt><dd>{valor == null || valor === "" ? "Não informado" : typeof valor === "boolean" ? (valor ? "Sim" : "Não") : valor}</dd>
    </div>)}
  </dl>;
}

export function RevisaoManejo({ titulo, contexto, itens, ocupado, onVoltar, destinoVolta = "Voltar à planilha", rodape }: Props) {
  const cabecalho = useRef<HTMLHeadingElement>(null);
  const resumo = useId();
  useLayoutEffect(() => {
    cabecalho.current?.focus({ preventScroll: true });
    cabecalho.current?.closest("section")?.scrollIntoView?.({ block: "start" });
  }, []);
  return <>
    <div className="pm-revisao">
      <header className="pm-topo">
        <div className="pm-cabecalho">
          {onVoltar && <Button type="button" variant="outline" size="icon" aria-label={destinoVolta} title={destinoVolta}
            onClick={onVoltar} disabled={ocupado}><ArrowLeft aria-hidden/></Button>}
          <div><h2 ref={cabecalho} tabIndex={-1}>{titulo}</h2><p>{contexto}</p></div>
        </div>
      </header>
      <div className="pm-conferencias">
        {itens.map((item, i) => <details key={item.id} open={itens.length === 1}>
          <summary aria-label={item.animal} aria-describedby={`${resumo}-data-${i} ${resumo}-valor-${i}` + (item.alerta ? ` ${resumo}-aviso-${i}` : "")}>
            <strong>{item.animal}</strong>
            <span id={`${resumo}-data-${i}`} className="pm-data-revisao">{item.data}</span>
            <span id={`${resumo}-valor-${i}`}>{item.resumo}</span>
            {item.alerta && <span id={`${resumo}-aviso-${i}`} className="pm-conferir-data"><TriangleAlert size={16} aria-hidden/>{item.alerta}</span>}
            <ChevronDown className="pm-seta" size={18} aria-hidden/>
          </summary>
          <div className="pm-conferencia">{item.detalhes}</div>
        </details>)}
      </div>
    </div>
    <footer><div className="pm-rodape">{rodape}</div></footer>
  </>;
}

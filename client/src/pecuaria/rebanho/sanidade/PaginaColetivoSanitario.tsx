import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { GuardaManejo } from "../manejo/PlanilhaManejo";
import { RevisaoManejo, type ItemRevisaoManejo } from "../manejo/RevisaoManejo";
import "./coletivo-sanitario.css";

export type RevisaoSanitaria = {
  titulo: string;
  itens: ItemRevisaoManejo[];
  onVoltar?: () => void;
};

type Props = {
  titulo: string;
  destinoVolta?: string;
  contexto: string;
  ocupado: boolean;
  alterado: boolean;
  onFechar: () => void;
  children: ReactNode;
  rodape: ReactNode;
  revisao?: RevisaoSanitaria;
};

export function PaginaColetivoSanitario({ titulo, contexto, destinoVolta, ocupado, alterado, onFechar, children, rodape, revisao }: Props) {
  const cabecalho = useRef<HTMLHeadingElement>(null);
  const conferindo = !!revisao;
  useLayoutEffect(() => {
    if (conferindo) return;
    cabecalho.current?.focus({ preventScroll: true });
    cabecalho.current?.closest("section")?.scrollIntoView?.({ block: "start" });
  }, [conferindo]);
  function voltar() { if (!ocupado) void executarComGuardaNavegacao(onFechar); }
  const destino = destinoVolta ?? "Voltar aos animais";
  return <section className="san-coletivo pm-pagina pm-registro pm-coletivo" aria-label={revisao?.titulo ?? titulo}>
    <GuardaManejo alterado={alterado} ocupado={ocupado} envioPendente={!!revisao && !revisao.onVoltar} />
    <div className="pm-edicao" hidden={conferindo}>
      <header className="pm-cabecalho">
        <Button type="button" variant="outline" size="icon" disabled={ocupado} onClick={voltar} aria-label={destino} title={destino}>
          <ArrowLeft aria-hidden />
        </Button>
        <div>
          <h2 ref={cabecalho} tabIndex={-1}>{titulo}</h2>
          <p>{contexto}</p>
        </div>
      </header>
      {children}
    </div>
    {revisao ? <RevisaoManejo {...revisao} contexto={contexto} ocupado={ocupado} rodape={rodape}
      onVoltar={revisao.onVoltar ?? voltar} destinoVolta={revisao.onVoltar ? undefined : destino}/>
      : <footer><div className="pm-rodape">{rodape}</div></footer>}
  </section>;
}

import { useTelaPequena } from "./useTelaPequena";
import { useRef, useState } from "react";
import { Maximize2, CalendarDays } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ModalTerrano } from "@/components/ModalTerrano";
import { registrarOrigemDialogo } from "./DialogFinanceiro";
import { CalendarioCompromissos } from "./CalendarioCompromissos";
import { dataBR } from "./financeiro-ui";
import type { Compromisso } from "./novo-api";

export function DashboardCalendario({ itens, href, mes, onChangeMes, onLiquidar, integrado = false }: {
  integrado?: boolean; itens: Compromisso[]; href: string; mes: string; onChangeMes: (mes: string) => void; onLiquidar?: (item: Compromisso) => void;
}) {
  const acionadorCalendario = useRef<HTMLButtonElement>(null);
  const [calendario, setCalendario] = useState(false);
  const celular = useTelaPequena(639);
  const quantidade = itens.filter(item => item.dataVencimento.startsWith(mes)).length;
  const Container = integrado ? "section" : Card;
  return <Container className={`${integrado ? "" : "fin-painel"} dashboard-calendario min-w-0 gap-0 overflow-hidden rounded-lg py-0 shadow-none`}>
    <div className="fin-cabecalho flex items-center justify-between gap-2 px-4 pt-3">{integrado ? <h3 className="text-sm font-semibold">Calendário</h3> : <h2>Calendário</h2>}
      {celular && quantidade > 0 && <span className="text-xs text-muted-foreground">{quantidade} {quantidade === 1 ? "pendente" : "pendentes"}</span>}
          <ModalTerrano aberto={calendario} titulo="Calendário de compromissos" icone={CalendarDays} tom="ambar" largura="ampla"
            contexto={<>Vencimentos pendentes de {dataBR(hrefPeriodo(href, "inicio"))} a {dataBR(hrefPeriodo(href, "fim"))}</>}
            gatilho={<Button ref={acionadorCalendario} variant="ghost" size="sm" aria-label="Expandir calendário"><Maximize2 aria-hidden="true" />{!celular && "Expandir"}</Button>}
            onAbrir={() => setCalendario(true)} onFechar={() => setCalendario(false)} refConteudo={elemento => registrarOrigemDialogo(elemento, acionadorCalendario.current)}
            data-fin-tom="pendente" className="financeiro-colorido z-[1100]" overlayClassName="z-[1090]"><CalendarioCompromissos compacto itens={itens} mes={mes} onChangeMes={onChangeMes} onLiquidar={onLiquidar ? item => { setCalendario(false); onLiquidar(item); } : undefined} /></ModalTerrano>
    </div>
    {!celular && quantidade > 0 && <p className="px-4 pb-2 text-xs text-muted-foreground">{quantidade} {quantidade === 1 ? "compromisso pendente no mês" : "compromissos pendentes no mês"}</p>}
    <div aria-hidden={calendario || undefined}><CalendarioCompromissos compacto itens={itens} mes={mes} onChangeMes={onChangeMes} onLiquidar={onLiquidar} /></div>
  </Container>;
}
function hrefPeriodo(href: string, chave: string) {
  return new URLSearchParams(href.split("?")[1]).get(chave) ?? "";
}

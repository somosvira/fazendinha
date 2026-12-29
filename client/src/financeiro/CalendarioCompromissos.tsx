import { useMemo, useState } from "react";
import { diasDoCalendario } from "@/lib/calendario";
import type { Compromisso } from "./novo-api";
import { brl } from "./financeiro-ui";
import { tituloCompromisso } from "./lib/compromissos";
import { CompromissoDetalheDialog } from "./CompromissoDetalheDialog";
import { AgendaMensal, type EventoAgenda } from "@/components/AgendaMensal";

const COR = { PAGAR: "var(--fin-pendente)", RECEBER: "var(--fin-entrada)" } as const;
const LEGENDA = [{ cor: COR.PAGAR, rotulo: "A pagar" }, { cor: COR.RECEBER, rotulo: "A receber" }];

/** Vencimentos na agenda mensal compartilhada; o detalhe e a liquidação continuam no diálogo do compromisso. */
export function CalendarioCompromissos({ itens, mes, onChangeMes, onLiquidar, compacto = false, resumo = false }: {
  compacto?: boolean;
  resumo?: boolean;
  itens: Compromisso[];
  mes: string;
  onChangeMes: (mes: string) => void;
  onLiquidar?: (compromisso: Compromisso) => void;
}) {
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const selecionado = itens.find(c => c.id === selecionadoId);
  const eventos = useMemo<EventoAgenda[]>(() => {
    // As semanas das pontas também podem exibir vencimentos dos meses vizinhos.
    const grade = diasDoCalendario(mes);
    const inicio = grade[0].data, fim = grade[grade.length - 1].data;
    return itens.filter(c => {
      const data = c.dataVencimento.slice(0, 10);
      return data >= inicio && data <= fim;
    }).map(c => {
      const natureza = c.tipo === "PAGAR" ? "A pagar" : "A receber";
      const titulo = tituloCompromisso(c), saldo = brl(c.saldoPendente);
      return {
        id: c.id, data: c.dataVencimento, titulo,
        detalhe: `${natureza} · ${saldo}`,
        cor: COR[c.tipo === "PAGAR" ? "PAGAR" : "RECEBER"],
        estado: c.vencido ? { tipo: "atraso", rotulo: "Vencido" } : c.status === "LIQUIDADO" ? { tipo: "concluido", rotulo: "Liquidado" } : undefined,
        rotuloAcessivel: `${titulo}, ${natureza.toLocaleLowerCase("pt-BR")}, ${saldo}${c.vencido ? ", vencido" : ""}`,
      };
    });
  }, [itens, mes]);
  return <>
    <AgendaMensal className="agenda-compromissos" abreviarMesNoCelular mes={mes} onChangeMes={valor => { setSelecionadoId(null); onChangeMes(valor); }} eventos={eventos} legenda={LEGENDA}
      variante={resumo ? "resumo" : compacto ? "compacta" : "completa"} substantivo={["compromisso", "compromissos"]} vazio="Nenhum compromisso neste mês."
      onAbrir={evento => setSelecionadoId(evento.id)} />
    {selecionado && <CompromissoDetalheDialog compromisso={selecionado} onClose={() => setSelecionadoId(null)} onLiquidar={onLiquidar} />}
  </>;
}

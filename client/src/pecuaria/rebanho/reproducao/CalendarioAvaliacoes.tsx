import { useState } from "react";
import { AgendaMensal, type EventoAgenda } from "../../../components/AgendaMensal";
import { getHojeISO } from "../../../lib/hoje";
import { Button } from "../../../components/ui/button";
import type { DemandaAcompanhamento, RetornoAvulso } from "./acompanhamento-api";
export function nomeAvaliacao(d: DemandaAcompanhamento) { return d.finalidade === "DIAGNOSTICO" ? "Diagnóstico" : d.finalidade === "SEXAGEM" ? "Sexagem" : `Reconfirmação ${d.ocorrencia}`; }
export function nomeRetorno(r: RetornoAvulso) {
  const nomes: Record<string, string> = { DIAGNOSTICO: "Retorno de diagnóstico", SEXAGEM: "Retorno de sexagem", RECONFIRMACAO: "Retorno de reconfirmação", APTIDAO_REPRODUTIVA: "Retorno de aptidão" };
  return nomes[r.finalidade] ?? "Retorno da avaliação";
}

export function retornoPrioritario(retornos: RetornoAvulso[], dataPlanejada?: string | null) {
  const primeiro = retornos[0];
  return primeiro && (!dataPlanejada || primeiro.previstaPara < dataPlanejada) ? primeiro : undefined;
}

const COR_AVALIACAO = "#1e649d", COR_RETORNO = "#91500e";

export function CalendarioAvaliacoes({ itens, abrir, retornos = [], abrirExame }: {
  itens: DemandaAcompanhamento[];
  abrir: (item: DemandaAcompanhamento, acionador: HTMLButtonElement) => void;
  retornos?: RetornoAvulso[];
  abrirExame?: (id: string, acionador: HTMLElement) => void;
}) {
  const [mes, setMes] = useState(() => getHojeISO().slice(0, 7));
  const estados = { PENDENTE: "Pendente", RESOLVIDA: "Resolvida" } as Record<string, string>;
  const eventos: EventoAgenda[] = [
    ...itens.filter(i => i.previstaPara).map(i => ({
      id: `demanda:${i.id}`, data: i.previstaPara!, titulo: nomeAvaliacao(i), detalhe: estados[i.estado] ?? "Encerrada", cor: COR_AVALIACAO,
      estado: i.estado === "PENDENTE" ? undefined : { tipo: "concluido" as const, rotulo: "Concluída" },
    })),
    ...retornos.map((r, indice) => ({
      id: `retorno:${r.avaliacaoId ?? indice}`, data: r.previstaPara, titulo: nomeRetorno(r), detalhe: "Pendente", cor: COR_RETORNO,
      rotuloAcessivel: `${nomeRetorno(r)} pendente, dia ${Number(r.previstaPara.slice(8, 10))}`, desabilitado: !r.avaliacaoId || !abrirExame,
    })),
  ];
  function abrirEvento(evento: EventoAgenda, acionador: HTMLElement) {
    const [tipo, id] = evento.id.split(":");
    if (tipo === "demanda") { const item = itens.find(i => i.id === id); if (item) abrir(item, acionador as HTMLButtonElement); }
    else if (id && abrirExame) abrirExame(id, acionador);
  }
  return <div className="repro-calendario">
    <AgendaMensal mes={mes} onChangeMes={setMes} eventos={eventos} onAbrir={abrirEvento} substantivo={["avaliação", "avaliações"]}
      vazio="Nenhuma avaliação ou retorno neste mês." rotuloRegiao="Calendário de avaliações e retornos"
      legenda={[{ cor: COR_AVALIACAO, rotulo: "Avaliação" }, { cor: COR_RETORNO, rotulo: "Retorno" }]} />
    {itens.some(i => !i.previstaPara) && <div className="repro-calendario-sem-data"><h4>Sem data definida</h4>{itens.filter(i => !i.previstaPara).map(i => <Button key={i.id} variant="outline" onClick={e => abrir(i, e.currentTarget)}>{nomeAvaliacao(i)}</Button>)}</div>}
  </div>;
}

import { useState, type CSSProperties, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalTerrano } from "@/components/ModalTerrano";
import { ControleVisaoAgenda, type VisaoAgenda } from "@/components/ControleVisaoAgenda";
import { useTelaPequena } from "@/financeiro/useTelaPequena";
import { diasDoCalendario, deslocarMes, nomeMes } from "@/lib/calendario";
import { formatBRDateISO, getHojeISO } from "@/lib/hoje";
import "./agenda-mensal.css";

/** Um compromisso do dia: a cor diz a natureza (protocolo, a pagar…); o estado diz se atrasou ou já foi feito. */
export type EventoAgenda = {
  id: string;
  /** Data civil, AAAA-MM-DD (o restante é ignorado). */
  data: string;
  titulo: string;
  detalhe?: string;
  /** Cor CSS da natureza do evento; a legenda usa as mesmas cores. */
  cor?: string;
  estado?: { tipo: "atraso" | "concluido"; rotulo: string };
  rotuloAcessivel?: string;
  desabilitado?: boolean;
};

export type ItemLegendaAgenda = { cor: string; rotulo: string };

/** Opção de filtro rápido: a cor repete a do evento, então os filtros também servem de legenda. */
export type OpcaoFiltroAgenda = { valor: string; rotulo: string; cor?: string; total?: number };
export type FiltrosAgenda = {
  rotulo: string;
  opcoes: OpcaoFiltroAgenda[];
  /** Nenhum selecionado = todos. */
  selecionados: string[];
  onChange: (selecionados: string[]) => void;
};

export type AgendaMensalProps = {
  mes: string;
  onChangeMes: (mes: string) => void;
  eventos: EventoAgenda[];
  onAbrir?: (evento: EventoAgenda, acionador: HTMLElement) => void;
  /** Singular e plural do que a agenda mostra: ["compromisso", "compromissos"]. */
  substantivo: readonly [string, string];
  /** Texto quando o mês não tem eventos: "Nenhum compromisso neste mês." */
  vazio: string;
  legenda?: ItemLegendaAgenda[];
  /** Filtros rápidos no lugar da legenda; quem usa a agenda aplica a seleção aos eventos. */
  filtros?: FiltrosAgenda;
  /** completa: página · compacta: painel estreito · resumo: só a contagem por dia. */
  variante?: "completa" | "compacta" | "resumo";
  abreviarMesNoCelular?: boolean;
  rotuloRegiao?: string;
  rotuloLista?: string;
  /** Alternância Lista/Calendário no cabeçalho; `lista` é o conteúdo da visão em lista. */
  visao?: VisaoAgenda;
  onChangeVisao?: (visao: VisaoAgenda) => void;
  lista?: ReactNode;
  /** Ocupa o lugar dos dias enquanto carrega ou quando a consulta falha. */
  substituto?: ReactNode;
  acoes?: ReactNode;
  hoje?: string;
  /** No celular, troca a grade pela lista do mês. */
  listaNoCelular?: boolean;
  /** Acima disto o dia ganha o atalho "Ver N" para a lista do dia; a célula rola por dentro. */
  maximoPorDia?: number;
  className?: string;
};

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const maiuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);

/** Agenda de dias do mês, de domingo a sábado: o padrão dos Compromissos usado em todo o Terrano. */
export function AgendaMensal({
  mes, onChangeMes, eventos, onAbrir, substantivo, vazio, legenda = [], filtros, variante = "completa",
  abreviarMesNoCelular = false, rotuloRegiao = "Dias do calendário", rotuloLista = "Agenda do mês", visao = "calendario", onChangeVisao, lista,
  substituto, acoes, hoje = getHojeISO(), listaNoCelular = true, maximoPorDia = 3, className = "",
}: AgendaMensalProps) {
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const telaPequena = useTelaPequena();
  const abreviarMes = abreviarMesNoCelular && telaPequena;
  const tituloMes = nomeMes(mes);
  const resumo = variante === "resumo";
  const dias = diasDoCalendario(mes);
  const porDia = new Map<string, EventoAgenda[]>();
  for (const evento of eventos) {
    const data = evento.data.slice(0, 10);
    const doDia = porDia.get(data);
    if (doDia) doDia.push(evento);
    else porDia.set(data, [evento]);
  }
  const mostrarListaCelular = telaPequena && listaNoCelular && !resumo;
  const doMes = eventos.filter(e => e.data.startsWith(mes));
  const mudarMes = (valor: string) => { setDiaAberto(null); onChangeMes(valor); };
  const quantidade = (n: number) => `${n} ${n === 1 ? substantivo[0] : substantivo[1]}`;
  const abrir = (evento: EventoAgenda, acionador: HTMLElement) => { setDiaAberto(null); onAbrir?.(evento, acionador); };

  const botao = (evento: EventoAgenda, comData = false) => <button type="button" className="agenda-mensal-evento" style={evento.cor ? { "--agenda-natureza": evento.cor } as CSSProperties : undefined}
    data-estado={evento.estado?.tipo} disabled={evento.desabilitado || !onAbrir} aria-label={evento.rotuloAcessivel}
    onClick={e => abrir(evento, e.currentTarget)}>
    {comData && <time dateTime={evento.data.slice(0, 10)}>{formatBRDateISO(evento.data).slice(0, 5)}</time>}
    <span className="agenda-mensal-evento-texto"><strong>{evento.titulo}</strong>
      {evento.detalhe && <span>{evento.detalhe}</span>}
      {evento.estado && <span className="agenda-mensal-estado">{evento.estado.rotulo}</span>}</span>
  </button>;

  const grade = () => <div role="region" aria-label={rotuloRegiao} tabIndex={0} className="agenda-mensal-rolagem">
    <table className="agenda-mensal-grade">
      <caption className="sr-only">{maiuscula(substantivo[1])} — {nomeMes(mes)}</caption>
      <thead><tr>{SEMANA.map(dia => <th key={dia} scope="col">{dia}</th>)}</tr></thead>
      <tbody>{Array.from({ length: dias.length / 7 }, (_, semana) => <tr key={semana}>{dias.slice(semana * 7, semana * 7 + 7).map(({ data, dia }) => {
        const doDia = porDia.get(data) ?? [];
        return <td key={data} data-dia={data} data-fora={!data.startsWith(mes) || undefined}>
          {resumo ? <ResumoDia data={data} dia={dia} hoje={hoje} eventos={doDia} legenda={legenda} rotulo={`${formatBRDateISO(data)}: ${quantidade(doDia.length)}`} onAbrir={() => setDiaAberto(data)} />
            : <>
              <time dateTime={data} aria-label={formatBRDateISO(data)} aria-current={data === hoje ? "date" : undefined}>{dia}</time>
              {doDia.length > 0 && <ul aria-label={`${maiuscula(substantivo[1])} de ${formatBRDateISO(data)}`}>{doDia.map(e => <li key={e.id}>{botao(e)}</li>)}</ul>}
              {doDia.length > maximoPorDia && <button type="button" className="agenda-mensal-mais" onClick={() => setDiaAberto(data)}>Ver {quantidade(doDia.length)}</button>}
            </>}
        </td>;
      })}</tr>)}</tbody>
    </table>
  </div>;

  const listaCelular = () => <ul aria-label={rotuloLista} className="agenda-mensal-lista">{doMes.sort((a, b) => a.data.localeCompare(b.data)).map(e => <li key={e.id}>{botao(e, true)}</li>)}</ul>;

  return <div className={`agenda-mensal ${className}`} data-variante={variante}>
    <div className="agenda-mensal-cabecalho">
      <Button variant="outline" size="icon" type="button" aria-label="Mês anterior" onClick={() => mudarMes(deslocarMes(mes, -1))}><ChevronLeft aria-hidden="true" size={16} strokeWidth={1.8} /></Button>
      <Button variant="outline" size="icon" type="button" aria-label="Próximo mês" onClick={() => mudarMes(deslocarMes(mes, 1))}><ChevronRight aria-hidden="true" size={16} strokeWidth={1.8} /></Button>
      <h3 aria-live="polite" aria-label={abreviarMes ? tituloMes : undefined}>
        {abreviarMes ? `${tituloMes.slice(0, 3)} ${mes.slice(0, 4)}` : tituloMes}
      </h3>
      <Button variant="outline" size={resumo ? "sm" : "default"} type="button" onClick={() => mudarMes(hoje.slice(0, 7))}>Hoje</Button>
      {(acoes || onChangeVisao) && <div className="agenda-mensal-acoes">{acoes}{onChangeVisao && <ControleVisaoAgenda visao={visao} onChange={onChangeVisao} />}</div>}
    </div>
    {filtros ? <FiltrosRapidos {...filtros} />
      : legenda.length > 0 && <div className="agenda-mensal-legenda">{legenda.map(item => <span key={item.rotulo}><i style={{ background: item.cor }} aria-hidden="true" />{item.rotulo}</span>)}</div>}
    {substituto ?? <>
      {!doMes.length && <p role="status" className="agenda-mensal-vazio"><CalendarDays aria-hidden="true" size={18} />{vazio}</p>}
      {visao === "lista" && onChangeVisao ? lista : mostrarListaCelular ? (doMes.length > 0 && listaCelular()) : grade()}
    </>}
    {diaAberto && <ModalTerrano titulo={`${maiuscula(substantivo[1])} de ${formatBRDateISO(diaAberto)}`} icone={CalendarDays} largura="compacta" onFechar={() => setDiaAberto(null)}>
      <ul className="agenda-mensal-lista agenda-mensal-lista-dia">{(porDia.get(diaAberto) ?? []).map(e => <li key={e.id}>{botao(e)}</li>)}</ul>
    </ModalTerrano>}
  </div>;
}

/** Botões de alternância: "Todos" limpa a seleção; cada opção entra ou sai do recorte. */
function FiltrosRapidos({ rotulo, opcoes, selecionados, onChange }: FiltrosAgenda) {
  const marcados = new Set(selecionados);
  const alternar = (valor: string) => onChange(marcados.has(valor) ? selecionados.filter(v => v !== valor) : [...selecionados, valor]);
  return <div role="group" aria-label={rotulo} className="agenda-mensal-filtros">
    <button type="button" aria-pressed={!marcados.size} onClick={() => onChange([])}>Todos</button>
    {opcoes.map(opcao => <button key={opcao.valor} type="button" aria-pressed={marcados.has(opcao.valor)} onClick={() => alternar(opcao.valor)}
      style={opcao.cor ? { "--agenda-cor": opcao.cor } as CSSProperties : undefined}>
      {opcao.cor && <i aria-hidden="true" />}{opcao.rotulo}{opcao.total != null && <b>{opcao.total}</b>}
    </button>)}
  </div>;
}

/** No resumo cada dia mostra só quantos eventos há de cada cor; o detalhe abre no modal do dia. */
function ResumoDia({ data, dia, hoje, eventos, legenda, rotulo, onAbrir }: { data: string; dia: number; hoje: string; eventos: EventoAgenda[]; legenda: ItemLegendaAgenda[]; rotulo: string; onAbrir: () => void }) {
  const numero = <time dateTime={data} aria-current={data === hoje ? "date" : undefined}>{dia}</time>;
  if (!eventos.length) return <div className="agenda-mensal-resumo">{numero}</div>;
  const grupos = legenda.length ? legenda : [{ cor: "", rotulo: "" }];
  return <button type="button" className="agenda-mensal-resumo" aria-label={rotulo} title={rotulo} onClick={onAbrir}>
    {numero}
    <span>{grupos.map(grupo => {
      const doGrupo = legenda.length ? eventos.filter(e => e.cor === grupo.cor) : eventos;
      const atraso = doGrupo.some(e => e.estado?.tipo === "atraso");
      return doGrupo.length > 0 && <b key={grupo.rotulo} style={{ "--agenda-cor": atraso ? "var(--destructive)" : grupo.cor || undefined } as CSSProperties}>{doGrupo.length}</b>;
    })}</span>
  </button>;
}

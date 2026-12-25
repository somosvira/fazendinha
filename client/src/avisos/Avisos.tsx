import { useEffect, useState } from "react";
import {
  Box, Calendar, CalendarClock, CalendarDays, ChevronLeft, ChevronRight, Clock3, Columns3,
  ListFilter, LockKeyhole, MapPin, Package, ReceiptText, Search, Stethoscope, Sun, Users, Wheat,
} from "lucide-react";
import { VacaIcon } from "../components/icons/VacaIcon";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../components/ui/sheet";
import { consultar, eixos, useFiltros, usePainel, visoes, type Bloco, type Cartao, type Detalhe, type Eixo, type Grupo, type Painel, type Visao } from "./consulta";
import type { EixoAvisos } from "./navegacao";
import "./avisos.css";

const titulos = { geral: "Avisos gerais", estoque: "Avisos do Estoque", financeiro: "Avisos do Financeiro", pecuaria: "Avisos da Pecuária" };
const grupos = { hoje: "Hoje", amanha: "Amanhã", anteriores: "Anteriores", proximos: "Próximos", atuais: "Condições atuais", dia: "" };
const icones = { hoje: Sun, amanha: CalendarClock, agenda: CalendarDays, kanban: Columns3 };
const tipos = {
  estoque: { Reposição: Package, Conferência: Box, Validades: CalendarClock },
  financeiro: { Compromissos: ReceiptText, "Folha salarial": Users },
  pecuaria: { Sanidade: Stethoscope, Reprodução: VacaIcon, Nutrição: Wheat },
};
const simbolos = { ...tipos.estoque, ...tipos.financeiro, ...tipos.pecuaria };
const formatar = (dia: string, formato: Intl.DateTimeFormatOptions) =>
  new Date(dia + "T00:00:00Z").toLocaleDateString("pt-BR", { ...formato, timeZone: "UTC" }).replaceAll(".", "");
const curta = (d: string) => formatar(d, { day: "numeric", month: "short" }).replace(" de ", " ");
const longa = (d: string) => formatar(d, { dateStyle: "full" });
const deslocar = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const quantidade = (n: number) => n + (n === 1 ? " aviso" : " avisos");

function Semana({ painel, escolher }: { painel: Painel; escolher: (data: string) => void }) {
  const dias = Object.keys(painel.dias);
  return <section className="av-semana" aria-label="Semana">
    <div className="av-linha">
      <h2>{curta(dias[0])} – {curta(dias[6])} {dias[6].slice(0, 4)}</h2>
      <div className="av-acoes">
        <button aria-label="Semana anterior" onClick={() => escolher(deslocar(painel.data, -7))}><ChevronLeft /></button>
        <button onClick={() => escolher("")}>Hoje</button>
        <button aria-label="Próxima semana" onClick={() => escolher(deslocar(painel.data, 7))}><ChevronRight /></button>
      </div>
    </div>
    <div className="av-dias">{dias.map(d => <button key={d} onClick={() => escolher(d)}
      aria-label={longa(d) + ", " + quantidade(painel.dias[d])} aria-pressed={painel.data === d} aria-current={painel.hoje === d ? "date" : undefined}>
      <span>{formatar(d, { weekday: "short" })}{painel.hoje === d && <b>Hoje</b>}</span>
      <strong>{Number(d.slice(-2))}</strong><span>{painel.dias[d]}<span>{painel.dias[d] === 1 ? " aviso" : " avisos"}</span></span>
    </button>)}</div>
  </section>;
}

function Identificacao({ aviso }: { aviso: Cartao }) {
  const Icone = simbolos[aviso.subeixo as keyof typeof simbolos] ?? Calendar;
  return <span className={"av-eixo av-" + aviso.eixo}><Icone aria-hidden size={16} />
    {eixos[aviso.eixo]} · {aviso.compartilhado ? "Nutrição" : aviso.subeixo}
  </span>;
}

function Ficha({ aviso, consulta, busca, fechar }: { aviso: Cartao; consulta: string; busca: string; fechar: () => void }) {
  const [item, definir] = useState<Detalhe>();
  const [erro, informar] = useState("");
  useEffect(() => {
    const controle = new AbortController();
    consultar<Detalhe>(consulta, busca, controle.signal, aviso.chave).then(d => {
      if (!controle.signal.aborted) definir(d);
    }).catch(e => { if (!controle.signal.aborted) informar(e.message); });
    return () => controle.abort();
  }, [aviso.chave, consulta, busca]);
  return <Sheet open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <SheetContent className="av-ficha w-full overflow-y-auto sm:max-w-md">
      <SheetHeader><SheetTitle>Detalhes do aviso</SheetTitle><SheetDescription><LockKeyhole size={15} /> Somente consulta</SheetDescription></SheetHeader>
      {erro ? <p role="alert">{erro}</p> : !item ? <p role="status">Consultando…</p> : <>
        <Identificacao aviso={aviso} />
        <div><h2>{item.titulo}</h2><p>{item.resumo}</p></div>
        <p className="av-local"><MapPin size={16} />{item.sitio} · {item.data ? formatar(item.data, { dateStyle: "medium" }) : "Sem data"} {item.hora}</p>
        <dl>{[["Situação", item.situacao], ...item.detalhes, ["Origem", item.origem]].map(([k, v], i) =>
          <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </>}
    </SheetContent>
  </Sheet>;
}

function Item({ a, lista, consolidado, grupo, abrir }: {
  a: Cartao; lista: boolean; consolidado: boolean; grupo: Grupo; abrir: (a: Cartao) => void;
}) {
  const hora = a.hora && grupo !== "anteriores" && grupo !== "proximos";
  const Quando = hora ? Clock3 : Calendar;
  return <button className={lista ? "av-item av-fila" : "av-item av-cartao"} onClick={() => abrir(a)}>
    <Identificacao aviso={a} />
    <span className="av-assunto"><strong>{a.titulo}</strong>{consolidado && <small>{a.sitio}</small>}</span>
    <span className="av-resumo">{a.resumo}</span>
    {a.data && <span className="av-quando"><Quando size={14} />{hora ? a.hora : lista && grupo !== "anteriores" ? "Sem horário" : curta(a.data)}</span>}
    <span className={"av-situacao " + (a.atencao ?? "")}>{a.situacao}</span>
    <ChevronRight className="av-seta" size={16} aria-hidden />
  </button>;
}

type PropsConteudo = {
  painel: Painel; visao: Visao; primeiro: boolean; abrir: (a: Cartao) => void;
  carregar: (b: Bloco) => void; carregando?: Grupo;
};
function Conteudo({ painel, visao, primeiro, abrir, carregar, carregando }: PropsConteudo) {
  const { blocos, falhas, consolidado } = painel;
  const quadro = visao === "kanban";
  const atuais = blocos.find(b => b.grupo === "atuais" && b.total > 0);
  const colunas = blocos.filter(b => b.grupo !== "atuais" && (quadro || b.grupo !== "anteriores" || b.total));
  function secao(b: Bloco) {
    const g = b.grupo;
    const coluna = quadro && g !== "atuais";
    const lista = !coluna && g !== "atuais";
    const titulo = g === "dia" ? longa(painel.data) : lista && g === "anteriores" ? "Anteriores em aberto" : grupos[g];
    return <section key={g} className={"av-grupo av-" + g + (coluna ? " av-coluna" : "")} aria-label={titulo}>
      <div className="av-cab"><h2>{titulo}</h2><span className="av-num">{b.total}</span>
        {g === "atuais" && <small>Sem data · posição de hoje</small>}
      </div>
      <div className={coluna ? "av-pilha" : lista ? "av-lista" : "av-saldos"}>
        {b.itens.map(a => <Item key={a.chave} a={a} grupo={g} lista={lista} consolidado={consolidado} abrir={abrir} />)}
        {!b.total && <p className="av-vazio">{falhas.length ? "Consulta incompleta" : "Nenhum aviso"}</p>}
      </div>
      {b.cursor != null && <button className="av-mais" disabled={!!carregando} onClick={() => carregar(b)}>
        {carregando === g ? "Consultando…" : "Mostrar mais (" + (b.total - b.itens.length) + ")"}
      </button>}
    </section>;
  }
  return <>
    {atuais && primeiro && secao(atuais)}
    {atuais && quadro && !primeiro && <button className="av-atalho" onClick={() => document.querySelector(".av-atuais")?.scrollIntoView({ block: "start" })}>
      <Package size={17}/> Condições atuais <span className="av-num">{atuais.total}</span></button>}
    <div className={quadro ? "av-quadro" : "av-diario"}>{colunas.map(secao)}</div>
    {atuais && !primeiro && secao(atuais)}
  </>;
}

export function Avisos({ eixo }: { eixo: EixoAvisos }) {
  const { visao, filtro, subeixo, consulta, mudar } = useFiltros(eixo);
  const [texto, escrever] = useState("");
  const [busca, pesquisar] = useState("");
  const [detalhe, abrir] = useState<Cartao>();
  useEffect(() => {
    const timer = setTimeout(() => pesquisar(texto.trim()), 300);
    return () => clearTimeout(timer);
  }, [texto]);
  const { painel, erro, carregar, carregando, erroPagina, recarregar } = usePainel(consulta, busca, eixo);
  const [opcoes, guardar] = useState<Pick<Painel, "eixos" | "folha">>();
  useEffect(() => {
    if (painel) guardar({ eixos: painel.eixos, folha: painel.folha });
  }, [painel]);
  useEffect(() => { abrir(undefined); }, [consulta, busca]);
  const permitidos = opcoes?.eixos ?? [];
  const subs = permitidos.filter(e => !filtro || filtro === e).flatMap(e => Object.keys(tipos[e]))
    .filter(s => s !== "Folha salarial" || opcoes?.folha);
  const fichaAtual = detalhe && painel?.blocos.flatMap(b => b.itens).find(a => a.chave === detalhe.chave);
  useEffect(() => { if (!fichaAtual) abrir(undefined); }, [fichaAtual]);
  const semDataAntes = visao !== "agenda" && (eixo === "estoque" || filtro === "estoque" || subeixo === "Nutrição");

  return <div className="shell-wide av-pagina">
    <div className="av-topo">
      <h1>{titulos[eixo]}</h1>
      <div>{painel && <small>{curta(painel.hoje)} · {new Date(painel.consultadoEm).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}</small>}
        <span><LockKeyhole size={15}/> Somente consulta</span></div>
    </div>
    <div className="av-barra">
      <nav aria-label="Visualização dos avisos">
        {(Object.keys(visoes) as Visao[]).map(v => {
          const Icone = icones[v];
          return <button key={v} aria-pressed={v === visao}
            onClick={() => mudar({ visao: v, data: v === "agenda" && visao === "amanha" ? painel?.amanha : "" })}>
            <Icone size={17}/>{visoes[v]}
            {painel && (v === "hoje" || v === "amanha") && <span className="av-num">{painel.totais[v]}</span>}
          </button>;
        })}
      </nav>
      <div className="av-filtros">
        <label><Search size={16}/><input aria-label="Buscar nos avisos" placeholder="Buscar nos avisos" maxLength={160}
          type="search" value={texto} onChange={e => escrever(e.target.value)}/></label>
        {eixo === "geral" && <label><ListFilter size={16}/><select aria-label="Eixo" value={filtro}
          onChange={e => mudar({ filtro: e.target.value, subeixo: "" })}>
          <option value="">Todos os eixos</option>{permitidos.map((e: Eixo) => <option key={e} value={e}>{eixos[e]}</option>)}
        </select></label>}
        <label><select aria-label="Subeixo" value={subeixo} onChange={e => mudar({ subeixo: e.target.value })}>
          <option value="">Todos os subeixos</option>{subs.map(s => <option key={s}>{s}</option>)}
        </select></label>
      </div>
    </div>
    {erro && <div className="av-erro" role="alert">{erro}
      <button onClick={() => { escrever(""); mudar({ visao: "kanban", subeixo: "", filtro: "", data: "" }); recarregar(); }}>Atualizar e limpar filtros</button></div>}
    {!painel && !erro && <p role="status">Consultando avisos…</p>}
    {painel && <>
      {!!painel.falhas.length && <div className="av-erro" role="alert">Contagens parciais. Fontes indisponíveis — {painel.falhas.join(", ")}.
        <button onClick={recarregar}>Tentar novamente</button></div>}
      {visao === "agenda" && <Semana painel={painel} escolher={data => mudar({ data })}/>}
      <Conteudo painel={painel} visao={visao} primeiro={semDataAntes} abrir={abrir} carregar={carregar} carregando={carregando} />
      {erroPagina && <p role="alert">{erroPagina}</p>}
      {painel.blocos.some(b => b.itens.some(a => a.compartilhado)) &&
        <small>Produtos compartilhados entre Estoque e Nutrição contam uma vez na visão geral.</small>}
      {fichaAtual && <Ficha key={fichaAtual.chave + painel.consultadoEm} aviso={fichaAtual} consulta={consulta} busca={busca} fechar={() => abrir(undefined)} />}
    </>}
  </div>;
}

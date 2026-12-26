import { resumoReprodutivo } from "./resumo-reprodutivo";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AlertTriangle, CalendarDays } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { EsqueletoPagina } from "../../../components/Esqueleto";
import { Empty, ErrorBox } from "../../../financeiro/financeiro-ui";
import { formatBRDateISO, getHojeISO } from "../../../lib/hoje";
import { Paginacao } from "../ui";
import { LinkReproducao } from "./ConsultaReproducaoUI";
import { agruparManejos, destinoRetorno, FILTRO_ATRASO, MANEJOS_AGENDA, ModalManejo, type GrupoManejo } from "./agenda-reprodutiva";
import { consultarEtapasDoDia, type EtapaDoDia } from "./visao-geral-api";
import { obterSugestoesVisita, type SugestoesVisita } from "./visitas-api";
import "../../../components/agenda-mensal.css";
import "./visao-geral-reprodutiva.css";

const POR_PAGINA = 20;
const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));
const comoData = (dia: string) => new Date(`${dia}T12:00:00`);
const semana = (dia: string) => comoData(dia).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
const mesCurto = (dia: string) => comoData(dia).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
function somarDias(dia: string, dias: number) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** Programação ou origem do manejo; a quantidade de animais vai à direita do item. */
function tituloDoManejo(grupo: GrupoManejo) {
  const primeiro = grupo.retornos[0];
  if (primeiro.origem !== "TAREFA_IATF") return grupo.evento.titulo;
  const intervalo = primeiro.diaRelativo == null ? null : `${primeiro.unidadeIntervalo === "HORAS" ? "H" : "D"}${primeiro.diaRelativo}`;
  return [primeiro.protocoloNome ?? primeiro.programacaoNome, intervalo, grupo.evento.titulo].filter(Boolean).join(" - ");
}

/** Situação reprodutiva e participação em protocolo são eixos independentes: o protocolo é um recorte dentro de cada situação. */
function contarRebanho(dados: SugestoesVisita, grupos: GrupoManejo[], hoje: string) {
  const { animais, emProtocolo } = resumoReprodutivo(dados);
  const situacao = (a: { situacao: string }) => (a.situacao === "APTA" ? "VAZIA" : a.situacao);
  const contar = (s: string) => {
    const lista = animais.filter(a => situacao(a) === s);
    return { total: lista.length, protocolo: lista.filter(a => emProtocolo.has(a.animalId)).length };
  };
  const ate = (dias: number) => somarDias(hoje, dias);
  const animaisEm = (lista: GrupoManejo[]) => lista.reduce((soma, g) => soma + g.retornos.length, 0);
  return {
    total: animais.length,
    emProtocolo: animais.filter(a => emProtocolo.has(a.animalId)).length,
    programacoes: new Set((dados.participantesIatf ?? []).map(p => p.programacaoId)).size,
    vazias: contar("VAZIA"),
    aguardando: contar("AGUARDANDO_DIAGNOSTICO"),
    gestantes: contar("GESTANTE"),
    semSituacao: animais.filter(a => !["VAZIA", "AGUARDANDO_DIAGNOSTICO", "GESTANTE"].includes(situacao(a))).length,
    diagnosticos: animaisEm(grupos.filter(g => g.manejo === "DIAGNOSTICO" && g.evento.data >= hoje && g.evento.data <= ate(7))),
    partos: animaisEm(grupos.filter(g => g.manejo === "PARTO" && g.evento.data >= hoje && g.evento.data <= ate(30))),
  };
}

/** `propriedadeId` null = Todos os sítios: os manejos e o rebanho somam os sítios ativos. */
export function VisaoGeralReprodutiva({ propriedadeId, podeLancar = true }: { propriedadeId: number | null; podeLancar?: boolean }) {
  const hoje = getHojeISO();
  const [dados, setDados] = useState<SugestoesVisita | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [etapasHoje, setEtapasHoje] = useState<EtapaDoDia[]>([]);
  const [revisao, setRevisao] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [grupoAberto, setGrupoAberto] = useState<string | null>(null);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ativo = true;
    setDados(null);
    setErro(null);
    obterSugestoesVisita(hoje, {}, propriedadeId ?? undefined)
      .then(d => { if (ativo) setDados(d); })
      .catch(e => { if (ativo) setErro(mensagem(e)); });
    // O progresso do dia é um complemento: sem ele o destaque mostra só os animais previstos.
    if (propriedadeId != null) consultarEtapasDoDia(propriedadeId, hoje).then(e => { if (ativo) setEtapasHoje(e); }).catch(() => undefined);
    return () => { ativo = false; };
  }, [propriedadeId, hoje, revisao]);

  if (erro) return <div className="repro-vg"><ErrorBox erro={erro} /><Button variant="outline" className="justify-self-start" onClick={() => setRevisao(v => v + 1)}>Consultar novamente</Button></div>;
  if (!dados) return <EsqueletoPagina label="Carregando a visão geral da reprodução" />;

  const animais = Array.isArray(dados.animais) ? dados.animais : dados.animais.animais;
  const animaisPorId = new Map(animais.map(a => [a.animalId, a]));
  const grupos = agruparManejos(dados.retornos ?? []);
  const futuros = grupos.filter(g => g.evento.data >= hoje);
  const atrasados = grupos.filter(g => g.atrasados > 0);
  const proximo = futuros.find(g => g.manejo.endsWith("_PROTOCOLO")) ?? futuros[0];
  const rebanho = contarRebanho(dados, grupos, hoje);
  const totalPaginas = Math.max(1, Math.ceil(futuros.length / POR_PAGINA));
  const atual = Math.min(pagina, totalPaginas);
  const pagina_ = futuros.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);
  const porDia = new Map<string, GrupoManejo[]>();
  pagina_.forEach(g => porDia.set(g.evento.data, [...(porDia.get(g.evento.data) ?? []), g]));
  const aberto = grupoAberto ? grupos.find(g => g.evento.id === grupoAberto) : undefined;
  const voltar = window.location.pathname + window.location.search;
  const sitioDe = (r: { propriedadeId: number }) => propriedadeId ?? r.propriedadeId;
  const urlAgenda = (extra = "") => `/pecuaria/reproducao?rotina=agenda${extra}`;
  const manejosPresentes = MANEJOS_AGENDA.filter(m => futuros.some(g => g.manejo === m.valor));

  return <div className="repro-vg">
    {proximo ? <Destaque grupo={proximo} hoje={hoje} etapasHoje={etapasHoje} voltar={voltar} sitio={sitioDe(proximo.retornos[0])} onVerAnimais={() => setGrupoAberto(proximo.evento.id)} />
      : <section className="repro-vg-bloco repro-vg-destaque" aria-label="Próximo manejo"><Empty icone={CalendarDays}>Nenhum manejo previsto.</Empty></section>}

    {atrasados.length > 0 && <div className="repro-vg-aviso" role="status">
      <AlertTriangle aria-hidden="true" size={18} />
      <span><b>{plural(atrasados.reduce((s, g) => s + g.atrasados, 0), "animal", "animais")} com manejo em atraso</b> desde {formatBRDateISO(atrasados[0].evento.data).slice(0, 5)} · {plural(atrasados.length, "manejo", "manejos")}</span>
      <LinkReproducao botao href={urlAgenda(`&agendaVisao=lista&agendaManejo=${FILTRO_ATRASO}`)} sitio={propriedadeId ?? undefined}>Ver animais</LinkReproducao>
    </div>}

    <section className="repro-vg-bloco" aria-labelledby="repro-vg-rebanho">
      <div className="repro-vg-cabecalho">
        <h3 id="repro-vg-rebanho">Rebanho por situação</h3>
        <span className="repro-vg-resumo">{plural(rebanho.total, "fêmea", "fêmeas")} · {rebanho.emProtocolo} em protocolo{rebanho.semSituacao > 0 && ` · ${rebanho.semSituacao} sem situação definida`}</span>
        <div className="repro-vg-cabecalho-acoes"><LinkReproducao botao href="/pecuaria/rebanho" sitio={propriedadeId ?? undefined}>Ver animais</LinkReproducao></div>
      </div>
      <RebanhoPorSituacao rebanho={rebanho} />
    </section>

    <section className="repro-vg-bloco repro-vg-manejos" aria-labelledby="repro-vg-manejos">
      <div className="repro-vg-cabecalho">
        <h3 id="repro-vg-manejos"><CalendarDays aria-hidden="true" size={18} />Próximos manejos</h3>
        {manejosPresentes.length > 0 && <div className="agenda-mensal-legenda repro-vg-legenda">{manejosPresentes.map(m => <span key={m.valor}><i style={{ background: m.cor }} aria-hidden="true" />{m.rotulo}</span>)}</div>}
      </div>
      <div ref={lista} className="repro-vg-dias" role="region" aria-label="Lista de próximos manejos">
        {futuros.length ? [...porDia].map(([dia, doDia]) => <div key={dia} className="repro-vg-dia" data-hoje={dia === hoje || undefined}>
          <time dateTime={dia}><b>{Number(dia.slice(8))}</b><small>{dia === hoje ? "hoje" : dia === somarDias(hoje, 1) ? "amanhã" : semana(dia)}</small>{(dia.slice(0, 7) !== hoje.slice(0, 7) || dia > somarDias(hoje, 6)) && <em>{mesCurto(dia)}</em>}</time>
          <ul>{doDia.map(g => <li key={g.evento.id}>
            <button type="button" className="agenda-mensal-evento" style={{ "--agenda-natureza": g.evento.cor } as CSSProperties} onClick={() => setGrupoAberto(g.evento.id)}>
              <span className="agenda-mensal-evento-texto"><strong>{tituloDoManejo(g)}</strong>
                {g.atrasados > 0 && <span className="agenda-mensal-estado">{g.evento.estado?.rotulo}</span>}</span>
              <span className="repro-vg-qtd"><b>{g.retornos.length}</b>{g.retornos.length === 1 ? "animal" : "animais"}</span>
            </button>
          </li>)}</ul>
        </div>) : <Empty icone={CalendarDays}>Nenhum manejo previsto a partir de hoje.</Empty>}
      </div>
      <div className="repro-vg-rodape">
        <LinkReproducao botao href={urlAgenda()} sitio={propriedadeId ?? undefined}>Ver agenda completa</LinkReproducao>
        {futuros.length > POR_PAGINA && <Paginacao paginaAtual={atual} totalPaginas={totalPaginas} totalItens={futuros.length} itensPorPagina={POR_PAGINA}
          onPaginaChange={p => { setPagina(p); lista.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }); }} rotulo="manejos" idSelect="visao-geral-manejos" />}
      </div>
    </section>

    {aberto && <ModalManejo grupo={aberto} animais={animaisPorId} sitio={sitioDe} onFechar={() => setGrupoAberto(null)}
      destino={r => destinoRetorno(r, { propriedadeId: propriedadeId ?? undefined, podeLancar, voltar })}
      rodape={<LinkReproducao botao href={urlAgenda(`&agendaVisao=lista&agendaDia=${aberto.evento.data}&agendaMes=${aberto.evento.data.slice(0, 7)}`)} sitio={propriedadeId ?? undefined}>Ver o dia na agenda</LinkReproducao>} />}
  </div>;
}

/** O manejo de protocolo mais próximo: data em destaque, programação e, se for hoje, quantos animais já foram atendidos. */
function Destaque({ grupo, hoje, etapasHoje, voltar, sitio, onVerAnimais }: { grupo: GrupoManejo; hoje: string; etapasHoje: EtapaDoDia[]; voltar: string; sitio?: number; onVerAnimais: () => void }) {
  const dia = grupo.evento.data;
  const primeiro = grupo.retornos[0];
  const etapa = dia === hoje ? etapasHoje.find(e => e.etapaId === primeiro.etapaId && e.contextoId === primeiro.programacaoId) : undefined;
  const total = etapa?.totalAnimais || grupo.retornos.length, atendidos = etapa?.atendidos ?? 0;
  const abrir = primeiro.programacaoId
    ? `/pecuaria/reproducao/programacoes/${encodeURIComponent(primeiro.programacaoId)}?${new URLSearchParams({ ...(primeiro.etapaId ? { etapaId: primeiro.etapaId } : {}), retorno: voltar })}`
    : null;
  return <section className="repro-vg-bloco repro-vg-destaque" aria-label="Próximo manejo">
    <time className="repro-vg-data" dateTime={dia}><small>{dia === hoje ? "Hoje" : dia === somarDias(hoje, 1) ? "Amanhã" : semana(dia)}</small><b>{Number(dia.slice(8))}</b><span>{mesCurto(dia)}</span></time>
    <div className="repro-vg-destaque-texto">
      <h3>Próximo manejo</h3>
      <strong>{grupo.evento.titulo}</strong>
      <p>{grupo.retornos[0].programacaoNome ?? grupo.evento.detalhe}</p>
      {/* Antes do dia a etapa ainda não tem atendimentos: a barra parte do zero com os animais previstos. */}
      <div className="repro-vg-progresso">
        <div role="progressbar" aria-label="Animais atendidos" aria-valuemin={0} aria-valuemax={total} aria-valuenow={atendidos}><i style={{ width: `${total ? (atendidos / total) * 100 : 0}%` }} /></div>
        <span><b>{atendidos} de {total}</b> {total === 1 ? "animal atendido" : "animais atendidos"}</span>
      </div>
    </div>
    <div className="repro-vg-acoes">
      {abrir && <LinkReproducao botao primario href={abrir} sitio={sitio}>Registrar atendimento</LinkReproducao>}
      <Button variant="outline" onClick={onVerAnimais}>Ver animais</Button>
    </div>
  </section>;
}

type Rebanho = ReturnType<typeof contarRebanho>;
const CORES = { vazias: "#9fd0c8", protocolo: "#5fb8ad", aguardando: "#3b978c", gestantes: "#0c4943", sem: "var(--border)" };
/** Quatro números e uma barra: a parte hachurada de vazias e aguardando diagnóstico está em protocolo. */
function RebanhoPorSituacao({ rebanho }: { rebanho: Rebanho }) {
  const numeros = [
    { nome: "Vazias", n: rebanho.vazias.total, cor: CORES.vazias, detalhe: `${rebanho.vazias.protocolo} em protocolo` },
    { nome: "Em protocolo", n: rebanho.emProtocolo, cor: CORES.protocolo, detalhe: plural(rebanho.programacoes, "programação aberta", "programações abertas") },
    { nome: "Aguardando diagnóstico", n: rebanho.aguardando.total, cor: CORES.aguardando, detalhe: plural(rebanho.diagnosticos, "diagnóstico em 7 dias", "diagnósticos em 7 dias") },
    { nome: "Gestantes", n: rebanho.gestantes.total, cor: CORES.gestantes, detalhe: plural(rebanho.partos, "parto em 30 dias", "partos em 30 dias") },
  ];
  const hachura = (cor: string) => `repeating-linear-gradient(45deg, ${cor} 0 5px, ${CORES.protocolo} 5px 8px)`;
  const partes = [
    { chave: "vazias", n: rebanho.vazias.total - rebanho.vazias.protocolo, fundo: CORES.vazias, titulo: "Vazias fora de protocolo" },
    { chave: "vazias-protocolo", n: rebanho.vazias.protocolo, fundo: hachura(CORES.vazias), titulo: "Vazias em protocolo" },
    { chave: "aguardando", n: rebanho.aguardando.total - rebanho.aguardando.protocolo, fundo: CORES.aguardando, titulo: "Aguardando diagnóstico fora de protocolo" },
    { chave: "aguardando-protocolo", n: rebanho.aguardando.protocolo, fundo: hachura(CORES.aguardando), titulo: "Aguardando diagnóstico em protocolo" },
    { chave: "gestantes", n: rebanho.gestantes.total, fundo: CORES.gestantes, titulo: "Gestantes" },
    { chave: "sem", n: rebanho.semSituacao, fundo: CORES.sem, titulo: "Sem situação definida" },
  ].filter(p => p.n > 0);
  return <div className="repro-vg-situacao">
    <dl className="repro-vg-numeros">{numeros.map(c => <div key={c.nome} style={{ "--cor": c.cor } as CSSProperties}>
      <dt>{c.nome}</dt><dd><b>{c.n}</b><small>{c.detalhe}</small></dd>
    </div>)}</dl>
    {partes.length > 0 && <div className="repro-vg-barra" role="img" aria-label={partes.map(p => `${p.titulo}: ${p.n}`).join(", ")}>
      {partes.map(p => <i key={p.chave} title={`${p.titulo}: ${p.n}`} style={{ flex: p.n, background: p.fundo }} />)}
    </div>}
  </div>;
}

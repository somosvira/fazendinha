import { useEffect, useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { BuscaLista } from "../../../components/BuscaLista";
import { DateRangePicker, isoDate, type DateRange } from "../../../components/DateRangePicker";
import { Button } from "../../../components/ui/button";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { formatBRDateISO } from "../../../lib/hoje";
import { navegarPara } from "../../../router";
import { Paginacao } from "../ui";
import { listarProtocolosAnimal, type ParticipacaoFicha } from "../protocolos/api";
import type { PaginaProtocolo } from "../protocolos/EtapasProtocolo";
import type { FatoHistorico } from "./fatos-historico";
import "./protocolos-ficha.css";

export function urlParticipacaoReprodutiva(p:Pick<ParticipacaoFicha,"id"|"programacao">, propriedadeId?:number, etapaId?: string, tarefaId?: string) {
  const retorno = new URL(window.location.href);
  const naFicha = retorno.pathname.startsWith("/pecuaria/rebanho/animais/");
  if (naFicha && propriedadeId != null && !retorno.searchParams.has("sitio")) retorno.searchParams.set("sitio", String(propriedadeId));
  if (naFicha) retorno.hash = "#reproducao";
  const q=new URLSearchParams({retorno: retorno.pathname + retorno.search + retorno.hash});
  if (etapaId) q.set("etapaId", etapaId);
  if (tarefaId) q.set("tarefaId", tarefaId);
  if(propriedadeId!=null)q.set("sitio",String(propriedadeId));
  if(p.programacao)q.set("participacaoId",p.id);
  return `/pecuaria/reproducao/${p.programacao?"programacoes":"participacoes"}/${encodeURIComponent(p.programacao?.id??p.id)}?${q}`;
}
const rotulos:Record<string,string>={ENCERRADO:"Participação encerrada",CONCLUIDO:"Concluído",EM_ANDAMENTO:"Em andamento",ETAPAS_ENCERRADAS:"Etapas encerradas",SEM_ETAPAS:"Etapas não informadas",ESCOPO_PARCIAL:"Fase geral não aferida neste sítio"};
export const situacoesEtapa:Record<string,string>={ADIADO:"Etapa adiada",NAO_ATENDIDO:"Etapa não atendida",REGULARIZACAO_PENDENTE:"Regularização pendente",SEM_REGISTRO:"Etapa pendente",PREVISTO:"Etapa prevista",ACOMPANHAMENTO_PENDENTE:"Acompanhamento pendente"};
export function ProtocolosReprodutivosAnimal({animalId,propriedadeId,revisao=0, fonte}: {animalId:string;propriedadeId?:number;podeLancar?:boolean;aoSalvar?:()=>void;revisao?:number;fonte?:ReturnType<typeof useHistoricoProtocolosReprodutivos>}) {
  const [busca,setBusca]=useState("");const [periodo,setPeriodo]=useState<DateRange>({start:null,end:null});const [pagina,setPagina]=useState(1);
  const [dados,setDados]=useState<PaginaProtocolo<ParticipacaoFicha>|null>(null);const [erro,setErro]=useState<string|null>(null);const [repetir,setRepetir]=useState(0);
  const selecionadaUrl=()=>window.location.hash==="#reproducao"?new URLSearchParams(window.location.search).get("participacaoId"):null;
  const [selecionadaId,setSelecionadaId]=useState(selecionadaUrl);const [selecionada,setSelecionada]=useState<ParticipacaoFicha|null>(null);
  const [erroSelecao, setErroSelecao] = useState<string | null>(null);
  useEffect(()=>{const restaurar=()=>setSelecionadaId(selecionadaUrl());window.addEventListener("popstate",restaurar);return()=>window.removeEventListener("popstate",restaurar);},[]);
  useEffect(()=>{let vivo=true;setSelecionada(null);setErroSelecao(null);if(selecionadaId)void listarProtocolosAnimal(animalId,propriedadeId,1,undefined,undefined,undefined,selecionadaId).then(d=>{if(vivo)setSelecionada(d.itens.find(p=>p.id===selecionadaId)??null);}).catch(e=>{if(vivo)setErroSelecao(e instanceof Error?e.message:String(e));});return()=>{vivo=false;};},[animalId,propriedadeId,selecionadaId,revisao,repetir]);
  useEffect(()=>{if(!selecionada)return;requestAnimationFrame(()=>document.getElementById(`participacao-protocolo-${selecionada.id}`)?.scrollIntoView?.({block:"center"}));},[selecionada]);
  const inicio=periodo.start?isoDate(periodo.start):undefined,fim=periodo.end?isoDate(periodo.end):undefined;
  const usaFonte = fonte && !busca && !inicio && !fim ? fonte : null;
  useEffect(() => {
    if (usaFonte) return;
    let vivo = true;
    setDados(null); setErro(null);
    void listarProtocolosAnimal(animalId, propriedadeId, pagina, busca, inicio, fim).then(d => {
      if (vivo) setDados(d);
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [animalId, propriedadeId, pagina, busca, inicio, fim, revisao, repetir, Boolean(usaFonte)]);
  const paginaLocal = usaFonte ? Math.min(pagina, Math.max(1, Math.ceil(usaFonte.participacoes.length / 10))) : pagina;
  const dadosVisiveis = usaFonte ? usaFonte.carregando || usaFonte.erro ? null : {
    itens: usaFonte.participacoes.slice((paginaLocal - 1) * 10, paginaLocal * 10),
    total: usaFonte.participacoes.length, pagina: paginaLocal, porPagina: 10,
  } : dados;
  const erroVisivel = (usaFonte ? usaFonte.erro : erro) ?? erroSelecao;
  return <div className="repro-protocolos-ficha">
    <div className="repro-protocolos-toolbar"><BuscaLista rotulo="Buscar protocolo" placeholder="Buscar protocolo" valor={busca} onChange={v=>{setBusca(v);setPagina(1);}}/><DateRangePicker value={periodo} onChange={v=>{setPeriodo(v);setPagina(1);}} allowAll showIcon triggerAriaLabel="Período dos protocolos"/></div>
    <ErrorBox erro={erroVisivel}/>{erroVisivel&&<Button variant="outline" onClick={()=>{ if (usaFonte?.erro) usaFonte.repetir(); setRepetir(v=>v+1); }}>Tentar novamente</Button>}
    {!dadosVisiveis&&!erroVisivel&&<p role="status">Consultando protocolos…</p>}
    {(selecionada?[selecionada,...(dadosVisiveis?.itens??[]).filter(p=>p.id!==selecionada.id)]:dadosVisiveis?.itens??[]).map(p=><article id={`participacao-protocolo-${p.id}`} aria-label={p.id===selecionada?.id?"Participação selecionada":undefined} className={`repro-protocolo-compacto ${p.id===selecionada?.id?"ring-2 ring-primary":""}`} key={p.id}><span className="repro-protocolo-icone"><ClipboardList size={23} aria-hidden/></span><div><h3>{p.protocolo.nome} · v{p.protocolo.versao}</h3><p>{p.programacao?"Coletiva":"Individual"} · {p.inicioEfetivo?`Início: ${formatBRDateISO(p.dataInicio??p.inicioEfetivo)}`:`Início previsto: ${formatBRDateISO(p.dataInicio??p.inicioReferencia)}`}</p>{p.programacao&&<small>{p.programacao.nome}</small>}</div><div className="repro-protocolo-fase"><strong>{p.fase.escopoCompleto===false?p.fase.atual?`Etapa neste sítio: ${p.fase.atual.nome}`:`${p.fase.atendidas} etapas atendidas neste sítio`:p.fase.atual?`${p.fase.atual.nome} · etapa ${p.fase.atual.numero} de ${p.fase.total}`:`${p.fase.atendidas} de ${p.fase.total} etapas atendidas`}</strong><span>{!p.inicioEfetivo&&!p.encerradoEm?"Início não confirmado":rotulos[p.fase.situacao]??p.fase.situacao}{p.fase.atual&&<> · {situacoesEtapa[p.fase.atual.situacao]??p.fase.atual.situacao}</>}</span></div><Button asChild><a href={urlParticipacaoReprodutiva(p,propriedadeId)} onClick={e=>{if(e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();navegarPara(urlParticipacaoReprodutiva(p,propriedadeId));}}}>Ver protocolo</a></Button></article>)}
    {dadosVisiveis&&!dadosVisiveis.total&&!selecionada&&<p className="repro-protocolos-vazio"><ClipboardList aria-hidden size={24}/>Nenhum protocolo reprodutivo encontrado neste período e busca.</p>}
    {dadosVisiveis&&dadosVisiveis.total>10&&<Paginacao paginaAtual={dadosVisiveis.pagina} totalPaginas={Math.ceil(dadosVisiveis.total/10)} totalItens={dadosVisiveis.total} itensPorPagina={10} onPaginaChange={setPagina} rotulo="protocolos" idSelect="protocolos-reprodutivos-ficha"/>}
  </div>;
}

const semParticipacoes: ParticipacaoFicha[] = [];

/** A consulta paginada alimenta a lista de participações, o resumo e o histórico. */
export function useHistoricoProtocolosReprodutivos(animalId: string, propriedadeId?: number, revisao = 0) {
  const [tentativa, setTentativa] = useState(0);
  const consulta = useMemo(() => ({ animalId, propriedadeId, revisao, tentativa }), [animalId, propriedadeId, revisao, tentativa]);
  const [resultado, setResultado] = useState<{
    consulta: typeof consulta; participacoes: ParticipacaoFicha[]; erro: string | null;
  } | null>(null);
  // A ficha e o resumo compartilham somente a resposta completa da consulta atual.
  const atual = resultado?.consulta === consulta ? resultado : null;
  const participacoes = atual?.participacoes ?? semParticipacoes;
  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const primeira = await listarProtocolosAnimal(consulta.animalId, consulta.propriedadeId, 1);
        if (!vivo) return;
        const registros = [...primeira.itens];
        const paginas = Math.ceil(primeira.total / (primeira.porPagina || 10));
        for (let pagina = 2; vivo && pagina <= paginas; pagina++) {
          const resposta = await listarProtocolosAnimal(consulta.animalId, consulta.propriedadeId, pagina);
          registros.push(...resposta.itens);
        }
        if (vivo) setResultado({ consulta, participacoes: registros, erro: null });
      } catch (e) {
        if (vivo) setResultado({ consulta, participacoes: semParticipacoes, erro: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { vivo = false; };
  }, [consulta]);
  const eventos = useMemo(() => participacoes.flatMap<FatoHistorico>(p => {
    const base = { id: p.id, animalId, grupo: "Protocolo", propriedadeId: p.propriedadeId, registro: p.protocolo.nome, participacao: p };
    const escopoInicio = propriedadeId == null || p.propriedadeId === propriedadeId;
    const fatos: FatoHistorico[] = [];
    if (escopoInicio && (p.inicioEfetivo || !p.encerradoEm && p.fase.situacao !== "CONCLUIDO")) {
      fatos.push({ ...base, data: p.dataInicio ?? p.inicioEfetivo ?? p.inicioReferencia,
        tipo: p.inicioEfetivo ? "PROTOCOLO_INICIADO" : "PROTOCOLO_PROGRAMADO",
        resultado: p.inicioEfetivo ? "Início registrado" : "Início previsto", previsto: !p.inicioEfetivo,
        chaveHistorico: `protocolo:inicio:${p.id}` });
    }
    if (escopoInicio && p.encerradoEm) fatos.push({ ...base, data: p.encerradoEm, tipo: "PROTOCOLO_ENCERRADO", resultado: "Participação encerrada",
      motivo: p.motivoEncerramento, chaveHistorico: `protocolo:encerramento:${p.id}` });
    for (const e of p.etapasRealizadas ?? []) {
      fatos.push({ ...base, id: e.tarefaId, data: e.dataRealizacao, propriedadeId: e.propriedadeId,
        tipo: "ETAPA_REALIZADA", resultado: e.nome, etapa: { id: e.etapaId, tarefaId: e.tarefaId, vinculo: e.vinculo, nome: e.nome },
        chaveHistorico: `protocolo:etapa:${e.tarefaId}` });
    }
    const etapa = p.fase.atual;
    if (!p.encerradoEm && etapa?.previstaPara) fatos.push({ ...base, id: etapa.tarefaId ?? p.id, data: etapa.previstaPara,
      propriedadeId: propriedadeId ?? p.propriedadeId, tipo: "ETAPA_PREVISTA",
      resultado: [etapa.nome, situacoesEtapa[etapa.situacao]].filter(Boolean).join(" · "),
      etapa: { id: etapa.etapaId, tarefaId: etapa.tarefaId, nome: etapa.nome }, previsto: true,
      chaveHistorico: `protocolo:previsao:${etapa.tarefaId ?? p.id}` });
    return fatos;
  }), [animalId, participacoes, propriedadeId]);
  return { eventos, erro: atual?.erro ?? null, carregando: !atual, participacoes, repetir: () => setTentativa(v => v + 1) };
}

import { ModalHistoriaCiclo } from "./ModalHistoriaCiclo";
import { RodapeReprodutivo } from "./GradeReprodutiva";
import { ModalAjusteReprodutivo } from "./ModalAjusteReprodutivo";
import { CalendarioAvaliacoes, nomeAvaliacao, nomeRetorno, retornoPrioritario } from "./CalendarioAvaliacoes";
import { ArrowLeft, CalendarDays, CalendarClock } from "lucide-react";
import { PainelCadastro } from "../../../financeiro/PainelCadastro";
import { SecaoReproducaoAnimal } from "./SecaoReproducaoAnimal";
import type { ResumoAcompanhamentos, RetornoAvulso } from "./acompanhamento-api";
import { Paginacao } from "../ui";
import { listarDemandasAcompanhamento, type DemandaAcompanhamento } from "./acompanhamento-api";
export type { DemandaAcompanhamento } from "./acompanhamento-api";
import {useEffect,useRef,useState,type ReactNode} from "react";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { Button } from "../../../components/ui/button";
import { Textarea } from "../../../components/ui/textarea";
import "./acompanhamentos-animal.css";
import {reqV4,type PainelReprodutivo} from "./api";
import {ErrorBox,Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import {formatBRDateISO} from "../../../lib/hoje";
import {classeInput} from "../../../financeiro/PainelCadastro";
import type {PoliticaAcompanhamento} from "./ConfiguracaoAcompanhamento";
import { EsqueletoCalendario, EsqueletoTabela } from "../../../components/Esqueleto";

const estadosAcompanhamento: Record<string, string> = { PENDENTE: "Pendente", RESOLVIDA: "Resolvida", ENCERRADA: "Encerrada" };
const motivosEncerramento: Record<string, string> = {
  GESTACAO_ENCERRADA_PARTO: "Encerrada após o parto",
  GESTACAO_ENCERRADA_PERDA: "Encerrada após perda gestacional",
};

function DadosAcompanhamento({ demanda }: { demanda: DemandaAcompanhamento }) {
  const reagendamento = demanda.decisaoOperacional?.tipo === "REAGENDAR" ? demanda.decisaoOperacional : null;
  return <dl className="repro-dados">
    <div><dt>Finalidade</dt><dd>{nomeAvaliacao(demanda)}</dd></div>
    <div><dt>{reagendamento ? "Reagendado para" : "Data prevista"}</dt><dd>{demanda.previstaPara ? formatBRDateISO(demanda.previstaPara) : "Sem data definida"}</dd></div>
    <div><dt>Situação</dt><dd>{estadosAcompanhamento[demanda.estado] ?? demanda.estado}</dd></div>
    {reagendamento && <>
      <div><dt>Previsão original</dt><dd>{demanda.previstaPelaRegra ? formatBRDateISO(demanda.previstaPelaRegra) : "Sem data definida"}</dd></div>
      <div><dt>Motivo do reagendamento</dt><dd>{reagendamento.motivo}</dd></div>
    </>}
  </dl>;
}

export function DetalheAcompanhamento({ demanda, podeLancar, onFechar, onAvaliar, animal }: {
  animal?: string;
  demanda: DemandaAcompanhamento;
  podeLancar: boolean;
  onFechar: () => void;
  onAvaliar: (d: DemandaAcompanhamento) => void;
}) {
  const finalidade = nomeAvaliacao(demanda);
  const estado = estadosAcompanhamento[demanda.estado] ?? demanda.estado;
  const data = demanda.previstaPara && formatBRDateISO(demanda.previstaPara);
  const origemInvalida = demanda.pendencias?.includes("EXAME_ORIGEM_INVALIDO");
  return <ModalHistoriaCiclo titulo={finalidade} assunto="Acompanhamento" animal={animal}
    sintese={data ? `${demanda.decisaoOperacional?.tipo === "REAGENDAR" ? "Reagendado" : "Previsto"} para ${data}` : "Sem data definida"}
    complemento={estado} fechar={onFechar} registro={<><DadosAcompanhamento demanda={demanda}/><dl className="repro-dados mt-3">
      {demanda.motivoEncerramento && <div><dt>Motivo do encerramento</dt><dd>{motivosEncerramento[demanda.motivoEncerramento] ?? demanda.motivoEncerramento}</dd></div>}
      {demanda.regraSnapshot.politicaVersao != null && <div><dt>Regra de acompanhamento</dt><dd>Versão {demanda.regraSnapshot.politicaVersao}</dd></div>}
      {demanda.regraSnapshot.tipoExameVersao != null && <div><dt>Versão do exame de referência</dt><dd>{demanda.regraSnapshot.tipoExameVersao}</dd></div>}
    </dl></>}
    acoes={podeLancar && demanda.estado === "PENDENTE" && <Button disabled={origemInvalida}
        onClick={() => onAvaliar(demanda)}>Registrar avaliação</Button>}>
    {origemInvalida && <p className="mt-3 text-sm">O diagnóstico de origem mudou</p>}
  </ModalHistoriaCiclo>;
}

export function DemandasAcompanhamento({animalId,propriedadeId,painel,podeLancar,onAvaliar,atualizacao,onMudou,naFicha=false,resumo,proxima,retornos = [],abrirExame,onAbrirDetalhe}:{
 retornos?: RetornoAvulso[];
 abrirExame?: (id: string, acionador: HTMLElement) => void;
 onAbrirDetalhe?:(d:DemandaAcompanhamento, acionador:HTMLElement|null)=>void;naFicha?:boolean;resumo?:ResumoAcompanhamentos|null;proxima?:DemandaAcompanhamento|null;animalId:string;propriedadeId:number;painel:PainelReprodutivo;podeLancar:boolean;onAvaliar:(d:DemandaAcompanhamento)=>void;atualizacao:number;onMudou?:()=>void|Promise<void>}){
 const [demandas,setDemandas]=useState<DemandaAcompanhamento[]>([]),[politicas,setPoliticas]=useState<PoliticaAcompanhamento[]>([]),[politica,setPolitica]=useState(""),[motivo,setMotivo]=useState(""),[erro,setErro]=useState<string|null>(null),[ocupado,setOcupado]=useState(false),[previa,setPrevia]=useState<{revisao:string;propostas:Array<{acao:string;finalidade:string;ocorrencia:number;previstaPara:string;tentativaId?:string|null;gestacaoId?:string|null}>}|null>(null);
 const [visual,setVisual]=useState<"lista"|"calendario">("lista");
 const demandaUrlLida=useRef("");
 const usaDetalheDaFicha = Boolean(onAbrirDetalhe);
 function abrirDetalhe(demanda: DemandaAcompanhamento, acionador: HTMLElement) {
   if (onAbrirDetalhe) onAbrirDetalhe(demanda, acionador);
   else setDetalhe(demanda);
 }
 const [agenda,setAgenda]=useState<DemandaAcompanhamento[]|null>(null),[erroAgenda,setErroAgenda]=useState<string|null>(null),[detalhe,setDetalhe]=useState<DemandaAcompanhamento|null>(null);

 const [carregando,setCarregando]=useState(true);
 const [planejando,setPlanejando]=useState(false);
 const animalPlanejado = painel.animais.find(a => a.animalId === animalId);
 const [pagina,setPagina]=useState(1),[total,setTotal]=useState(0),[estado,setEstado]=useState(""),[finalidade,setFinalidade]=useState(""),[revisaoLista,setRevisaoLista]=useState(0);
 useEffect(()=>{let ativo=true;setAgenda(null);setErroAgenda(null);if(naFicha&&visual==="calendario")void(async()=>{try{const primeira=await listarDemandasAcompanhamento(propriedadeId,animalId,1,estado,finalidade);const itens=[...primeira.itens];for(let pagina=2;pagina<=Math.ceil(primeira.total/primeira.porPagina);pagina++){if(!ativo)return;const proxima=await listarDemandasAcompanhamento(propriedadeId,animalId,pagina,estado,finalidade);itens.push(...proxima.itens);}if(ativo)setAgenda(Array.from(new Map(itens.map(i=>[i.id,i])).values()));}catch(e){if(ativo)setErroAgenda(e instanceof Error?e.message:String(e));}})();return()=>{ativo=false;};},[naFicha,visual,animalId,propriedadeId,estado,finalidade,atualizacao,painel,revisaoLista]);
  useEffect(() => {
    if (usaDetalheDaFicha) return;
    const id = new URLSearchParams(window.location.search).get("demandaId");
    const identidade = `${propriedadeId}:${animalId}:${id}`;
    if (!id || demandaUrlLida.current === identidade) return;
    let ativo = true;
    void (async () => {
      try {
        const primeira = await listarDemandasAcompanhamento(
          propriedadeId,
          animalId,
          1,
        );
        let encontrada = primeira.itens.find((d) => d.id === id);
        for (
          let pagina = 2;
          ativo &&
          !encontrada &&
          pagina <= Math.ceil(primeira.total / primeira.porPagina);
          pagina++
        )
          encontrada = (
            await listarDemandasAcompanhamento(propriedadeId, animalId, pagina)
          ).itens.find((d) => d.id === id);
        if (ativo) {
          demandaUrlLida.current = identidade;
          if (encontrada) setDetalhe(encontrada);
          else
            setErro(
              "O cuidado deste endereço não está disponível para este animal e sítio.",
            );
        }
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      ativo = false;
    };
  }, [animalId, propriedadeId, usaDetalheDaFicha]);
 const geracaoConsulta=useRef(0);
 const [erroPoliticas,setErroPoliticas]=useState<string|null>(null);
 const geracaoPrevia=useRef(0);
 const geracao=useRef(0),chave=useRef(crypto.randomUUID());
 const selecao={propriedadeId,politicaId:politica,tentativaIds:painel.tentativas.filter(t=>t.animalId===animalId&&t.status!=="ANULADO").map(t=>t.id),gestacaoIds:(painel.gestacoes??[]).filter(g=>g.animalId===animalId&&g.status==="VALIDO"&&!g.encerradaEm).map(g=>g.id)};
 useEffect(()=>{
  const g=++geracao.current;
  setDemandas([]);setPoliticas([]);setErro(null);setErroPoliticas(null);setOcupado(false);setCarregando(true);setPrevia(null);setPolitica("");setMotivo("");
  if(podeLancar)void reqV4<PoliticaAcompanhamento[]>("/reproducao/acompanhamento/politicas",undefined,"GET",propriedadeId)
   .then(p=>{if(g===geracao.current)setPoliticas(p);})
   .catch(e=>{if(g===geracao.current)setErroPoliticas(e instanceof Error?e.message:String(e));});
  return()=>{geracao.current++;};
 },[animalId,propriedadeId,atualizacao,painel,podeLancar]);
 useEffect(()=>{
  const pedido=++geracaoConsulta.current;let vivo=true;setCarregando(true);setErro(null);setDemandas([]);
  listarDemandasAcompanhamento(propriedadeId,animalId,pagina,estado,finalidade).then(p=>{if(vivo&&pedido===geracaoConsulta.current){setDemandas(p.itens);setTotal(p.total);setPagina(p.pagina);}}).catch(e=>{if(vivo&&pedido===geracaoConsulta.current)setErro(e instanceof Error?e.message:String(e));}).finally(()=>{if(vivo&&pedido===geracaoConsulta.current)setCarregando(false);});
  return()=>{vivo=false;};
 },[animalId,propriedadeId,atualizacao,painel,pagina,estado,finalidade,revisaoLista]);
 async function conferir(){setOcupado(true);setErro(null);const g=geracao.current;const pedido=++geracaoPrevia.current;try{const p=await reqV4<NonNullable<typeof previa>>("/reproducao/acompanhamento/adocao/previa",selecao,"POST",propriedadeId);if(g===geracao.current&&pedido===geracaoPrevia.current){setPrevia(p);chave.current=crypto.randomUUID();}}catch(e){if(g===geracao.current&&pedido===geracaoPrevia.current)setErro(e instanceof Error?e.message:String(e));}finally{if(g===geracao.current&&pedido===geracaoPrevia.current)setOcupado(false);}}
 async function adotar(){if(!previa||!previa.propostas.some(p=>p.acao==="CRIAR"))return;setOcupado(true);setErro(null);const g=geracao.current;try{await reqV4("/reproducao/acompanhamento/adocao",{...selecao,chave:chave.current,motivo,revisao:previa.revisao},"POST",propriedadeId);if(g===geracao.current){setRevisaoLista(v=>v+1);setPrevia(null);setPlanejando(false);await onMudou?.();}}catch(e){if(g===geracao.current)setErro(e instanceof Error?e.message:String(e));}finally{if(g===geracao.current)setOcupado(false);}}
 const avulso = retornoPrioritario(retornos, proxima?.previstaPara);
 const proximaData = avulso?.previstaPara ?? proxima?.previstaPara;
 const filtrados = retornos.filter(r => (!estado || estado === "PENDENTE") && (!finalidade || finalidade === r.finalidade));
 const verPrevia = <Button disabled={!politica || ocupado || !(selecao.tentativaIds.length + selecao.gestacaoIds.length)} onClick={() => void conferir()}>Ver prévia</Button>;
 const confirmarCriacao = <Button disabled={ocupado || motivo.trim().length < 5 || !previa?.propostas.some(p => p.acao === "CRIAR")}
   onClick={() => void adotar()}>Confirmar criação conferida</Button>;
 const conteudo = <section className="repro-demandas space-y-3" aria-label="Acompanhamentos do animal">{!naFicha&&<h3 className="sr-only">Acompanhamentos do animal</h3>}<ErrorBox erro={erro}/>{naFicha && resumo && <dl className="repro-metricas repro-metricas-duas"><div><dt>Pendentes</dt><dd>{resumo.pendentes + retornos.length}</dd></div><div><dt>Próxima avaliação pendente</dt><dd>{avulso ? nomeRetorno(avulso) : proxima ? nomeAvaliacao(proxima) : "Sem pendências"}</dd>{(proxima || avulso) && <small>{proximaData ? formatBRDateISO(proximaData) : "Sem data definida"}</small>}</div></dl>}{erro&&<Button variant="outline" onClick={()=>setRevisaoLista(v=>v+1)}>Tentar carregar acompanhamentos novamente</Button>}{naFicha&&<div className="repro-historico-visual"><Button variant={visual==="calendario"?"default":"outline"} aria-pressed={visual==="calendario"} onClick={()=>setVisual("calendario")}>Calendário</Button><Button variant={visual==="lista"?"default":"outline"} aria-pressed={visual==="lista"} onClick={()=>setVisual("lista")}>Lista</Button></div>}<div className="grid gap-3 sm:grid-cols-2"><label>Situação do acompanhamento<SelectCampo className={classeInput} value={estado} onValueChange={valor=>{setEstado(valor);setPagina(1);}}><option value="">Todas</option><option value="PENDENTE">Pendentes</option><option value="RESOLVIDA">Resolvidas</option><option value="ENCERRADA">Encerradas</option></SelectCampo></label><label>Finalidade do acompanhamento<SelectCampo className={classeInput} value={finalidade} onValueChange={valor=>{setFinalidade(valor);setPagina(1);}}><option value="">Todas</option><option value="DIAGNOSTICO">Diagnóstico</option><option value="RECONFIRMACAO">Reconfirmação</option><option value="SEXAGEM">Sexagem</option></SelectCampo></label></div>{carregando&&<EsqueletoTabela label="Carregando acompanhamentos" />}
  {!carregando && !erro && visual === "lista" && pagina === 1 && filtrados.map((r, i) =>
    <article className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3" key={r.avaliacaoId ?? i}>
      <div><strong>{nomeRetorno(r)}</strong>
        <p className="text-sm text-ink-3">Exame de {formatBRDateISO(r.dataReferencia)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <time dateTime={r.previstaPara} className="whitespace-nowrap font-semibold">{formatBRDateISO(r.previstaPara)}</time>
        {r.avaliacaoId && abrirExame && <Button variant="outline" onClick={e => abrirExame(r.avaliacaoId!, e.currentTarget)}>Ver exame</Button>}
      </div>
    </article>)}
  {!carregando&&!erro&&!demandas.length&&!filtrados.length&&<p className="text-sm">{estado||finalidade ? "Nenhum acompanhamento corresponde aos filtros." : "Nenhum acompanhamento planejado registrado para este animal."}</p>}{(!naFicha||visual==="lista")&&!!demandas.length && <TabelaFinanceira compacta rotulo="Acompanhamentos do animal" itens={demandas.map(d => ({ d, origemInvalida: d.pendencias?.includes("EXAME_ORIGEM_INVALIDO") ?? false }))} chaveDe={({ d }) => d.id} colunas={[
    { chave: "prevista", titulo: "Data prevista", resumo: true, celula: ({ d }) => <>{d.previstaPara ? formatBRDateISO(d.previstaPara) : "Sem data definida"}</> },
    { chave: "finalidade", titulo: "Finalidade", principal: true, larguraMinima: 180, celula: ({ d }) => <>{d.finalidade === "DIAGNOSTICO" ? "Diagnóstico" : d.finalidade === "SEXAGEM" ? "Sexagem" : `Reconfirmação ${d.ocorrencia}`}</> },
    { chave: "situacao", titulo: "Situação", noTitulo: true, celula: ({ d }) => <><Pill tone={!naFicha && d.estado==="PENDENTE"?"amber":"neutral"}>{({ PENDENTE: "Pendente", RESOLVIDA: "Resolvida", ENCERRADA: "Encerrada" } as Record<string, string>)[d.estado] ?? d.estado}</Pill></> },
    { chave: "origem", titulo: "Origem", larguraMinima: 220, celula: ({ d, origemInvalida }) => <><small>{d.regraSnapshot.politicaVersao ? "Regra do sítio" : "Exame"}{d.motivoEncerramento ? ` · ${({GESTACAO_ENCERRADA_PARTO:"Encerrada após o parto",GESTACAO_ENCERRADA_PERDA:"Encerrada após perda gestacional"} as Record<string,string>)[d.motivoEncerramento]??d.motivoEncerramento}` : ""}</small>{origemInvalida && <p className="mt-1 text-sm">O diagnóstico de origem mudou</p>}</> },
    ...(podeLancar || onAbrirDetalhe ? [{ chave: "acao", titulo: "Ação", acoes: true, larguraMinima: 200, celula: ({ d, origemInvalida }: { d: (typeof demandas)[number]; origemInvalida: boolean }) => <>{onAbrirDetalhe && <Button variant="outline" onClick={e=>abrirDetalhe(d,e.currentTarget)}>Ver acompanhamento</Button>}{podeLancar && d.estado === "PENDENTE" && <Button variant="outline" disabled={origemInvalida} onClick={() => onAvaliar(d)}>Registrar avaliação</Button>}</> }] : []),
  ]} />}{(!naFicha||visual==="lista")&&!carregando&&!erro&&total>10&&<Paginacao paginaAtual={pagina} totalPaginas={Math.ceil(total/10)} totalItens={total} itensPorPagina={10} onPaginaChange={setPagina} rotulo="acompanhamentos" idSelect="pagina-acompanhamentos-animal"/>}{naFicha&&visual==="calendario"&&<>{erroAgenda?<div role="alert"><p>{erroAgenda}</p><Button variant="outline" onClick={()=>setRevisaoLista(v=>v+1)}>Tentar carregar calendário novamente</Button></div>:agenda?<CalendarioAvaliacoes retornos={filtrados} abrirExame={abrirExame} itens={agenda} abrir={abrirDetalhe}/>:<EsqueletoCalendario label="Carregando calendário" />}</>}{detalhe && <PainelCadastro icon={CalendarClock} aberto titulo="Avaliação ou retorno" rodape={null} onFechar={() => setDetalhe(null)}>
   <DadosAcompanhamento demanda={detalhe}/>
   {podeLancar && detalhe.estado === "PENDENTE" && <Button disabled={detalhe.pendencias?.includes("EXAME_ORIGEM_INVALIDO")} onClick={() => { onAvaliar(detalhe); setDetalhe(null); }}>Registrar avaliação</Button>}
 </PainelCadastro>}{erroPoliticas&&<p role="alert">Não foi possível consultar as regras para adoção: {erroPoliticas}</p>}{podeLancar&&politicas.length>0&&<PainelPlanejamento emModal={naFicha} aberto={planejando} onFechar={() => { setPlanejando(false); setPrevia(null); setMotivo(""); setPolitica(""); setErro(null); }}
    ocupado={ocupado} alterado={Boolean(motivo || politica)} etapa={previa ? "previa" : "politica"}
    rodape={fechar => <RodapeReprodutivo fechar={<Button variant="outline" disabled={ocupado} onClick={() => {
      if (previa) { setPrevia(null); setErro(null); } else fechar();
    }}><ArrowLeft aria-hidden/>Voltar</Button>}>{previa ? confirmarCriacao : verPrevia}</RodapeReprodutivo>} animal={animalPlanejado ? [animalPlanejado.brinco, animalPlanejado.nome].filter(Boolean).join(" · ") : undefined}><section className="acompanhamentos-planejamento" aria-label="Planejar acompanhamentos faltantes">{!naFicha && <h3 className="font-semibold">Planejar acompanhamentos faltantes</h3>}<div className="space-y-3">{naFicha && <ErrorBox erro={erro}/>}<label>Regra para os acompanhamentos novos<SelectCampo className={classeInput} value={politica} onValueChange={valor=>{setPolitica(valor);geracaoPrevia.current++;setOcupado(false);setPrevia(null);}}><option value="">Selecione</option>{politicas.map(p=><option key={p.id} value={p.id}>Versão {p.versao} · {formatBRDateISO(p.vigenteDesde)}</option>)}</SelectCampo></label>{!naFicha && verPrevia}{previa&&<>{naFicha ? <ul aria-label="Prévia dos acompanhamentos" className="grid gap-2">
    {previa.propostas.map((p, indice) => <li key={indice} className="rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <strong>{p.finalidade === "DIAGNOSTICO" ? "Diagnóstico" : `Reconfirmação ${p.ocorrencia}`}</strong>
        <Pill tone={p.acao === "CRIAR" ? "amber" : "green"}>{p.acao === "CRIAR" ? "Criar acompanhamento" : "Preservar regra existente"}</Pill>
      </div>
      <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Origem</dt><dd>{p.tentativaId
          ? `Tentativa de ${formatBRDateISO(painel.tentativas.find(t => t.id === p.tentativaId)?.data ?? "") || "data não informada"}`
          : "Gestação confirmada"}</dd></div>
        <div><dt className="text-muted-foreground">Previsão</dt><dd>{formatBRDateISO(p.previstaPara)}</dd></div>
      </dl>
    </li>)}
  </ul> : <TabelaFinanceira compacta rotulo="Prévia dos acompanhamentos" itens={previa.propostas.map((p, i) => ({ p, i }))} chaveDe={({ i }) => i} colunas={[
    { chave: "origem", titulo: "Origem", larguraMinima: 200, celula: ({ p }) => <>{p.tentativaId ? `Tentativa de ${formatBRDateISO(painel.tentativas.find(t=>t.id===p.tentativaId)?.data??"")}` : "Gestação confirmada"}</> },
    { chave: "acompanhamento", titulo: "Acompanhamento", principal: true, celula: ({ p }) => <>{p.finalidade==="DIAGNOSTICO"?"Diagnóstico":`Reconfirmação ${p.ocorrencia}`}</> },
    { chave: "previsao", titulo: "Previsão", resumo: true, celula: ({ p }) => <>{formatBRDateISO(p.previstaPara)}</> },
    { chave: "tratamento", titulo: "Tratamento", noTitulo: true, larguraMinima: 200, celula: ({ p }) => <><Pill tone={p.acao==="CRIAR"?"amber":"green"}>{p.acao==="CRIAR"?"Criar acompanhamento":"Preservar regra existente"}</Pill></> },
  ]} />}{!previa.propostas.some(p=>p.acao==="CRIAR")&&<p role="status">Nenhum acompanhamento novo</p>}<label>Motivo obrigatório<Textarea className={classeInput} minLength={5} maxLength={1000} value={motivo} onChange={e=>setMotivo(e.target.value)}/></label>{!naFicha && confirmarCriacao}</>}</div></section></PainelPlanejamento>}</section>;
 return naFicha ? <SecaoReproducaoAnimal principal id="acompanhamentos-reproducao-animal" titulo="Avaliações e retornos" icon={CalendarDays} acao={podeLancar&&politicas.length>0?<Button onClick={()=>setPlanejando(true)}>Planejar avaliações</Button>:undefined}>{conteudo}</SecaoReproducaoAnimal> : conteudo;
}

function PainelPlanejamento({ emModal, aberto, onFechar, ocupado, alterado, etapa, animal, rodape, children }: {
  emModal: boolean;
  aberto: boolean;
  onFechar: () => void;
  ocupado: boolean;
  animal?: string;
  alterado: boolean;
  etapa: "previa" | "politica";
  rodape: (fechar: () => void) => ReactNode;
  children: ReactNode;
}) {
  if (!emModal) return children;
  if (!aberto) return null;
  return <ModalAjusteReprodutivo acao="avaliacao" rodape={rodape} alterado={alterado} etapa={etapa} titulo="Planejar avaliações"
    onFechar={onFechar} bloqueado={ocupado} animal={animal}>{children}</ModalAjusteReprodutivo>;
}

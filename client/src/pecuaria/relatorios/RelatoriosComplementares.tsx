import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import {BarraRelatorio,PeriodoRelatorio,AcoesRelatorio} from "./ConsultaRelatorioUI";
import { TabelaFinanceira } from "@/financeiro/financeiro-ui";
import {DatePicker} from "@/components/DatePicker";
import {PainelFiltrosRelatorio} from './PainelFiltrosRelatorio';
import {useFiltrosRelatorio} from './useFiltrosRelatorio';
import {useEffect,useId,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Checkbox} from '@/components/ui/checkbox';
import {AjudaCampo} from '@/components/Dica';
import { Columns3, FileText, Search, ListChecks } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import {getHojeISO,formatBRDateISO} from '@/lib/hoje';
import {usePeriodoConsulta} from '../rebanho/reproducao/periodo-consulta';
import {dateFromIso} from '@/components/DateRangePicker';
import {fontesAcompanhamento,criteriosAcompanhamento,type FonteAcompanhamento} from './acompanhamento';
import {csvPersonalizado,formatarCelula} from './catalogo';
import {consultarFonte,type ResultadoConsulta,type ConsultaPersonalizavel} from './fontes';
import './complementares.css';
import { Esqueleto, EsqueletoMetricasCorpo, EsqueletoTabelaCorpo } from "../../components/Esqueleto";

type Props={/** null = Todos os sítios. */propriedadeId:number|null;fonte:FonteAcompanhamento;selecionar:(fonte:FonteAcompanhamento)=>void;personalizar?:(consulta:ConsultaPersonalizavel)=>void;podeExportar:boolean};
export function RelatoriosComplementares({propriedadeId,fonte,selecionar,personalizar,podeExportar}:Props){
 const periodoUrl=usePeriodoConsulta('indicadores');
 const inicioId=useId();
 const [inicio,setInicio]=useState(periodoUrl.inicio),[fim,setFim]=useState(periodoUrl.fim);
 const filtros=useFiltrosRelatorio(fonte,propriedadeId);
 const [consulta,setConsulta]=useState(()=>({inicio:periodoUrl.inicio,fim:periodoUrl.fim}));
 const [dados,setDados]=useState<(ResultadoConsulta&{chave:string})|null>(null),[erro,setErro]=useState(''),[ocupado,setOcupado]=useState(true),[revisao,setRevisao]=useState(0);
 const [porPagina, setPorPagina] = useState(12);
 const [busca,setBusca]=useState(''),[pagina,setPagina]=useState(1),[dialogo,setDialogo]=useState(false);
 const [selecao,setSelecao]=useState<{fonte:FonteAcompanhamento;ids:string[]}|null>(null);
 const opcoes=filtros.config;
 const comFiltros=Object.keys(filtros.config).length>0;
 const assinatura=JSON.stringify([propriedadeId,fonte,consulta,opcoes,comFiltros?pagina:1,porPagina]);
 const definicao=fontesAcompanhamento[fonte];
 const campos=selecao?.fonte===fonte?selecao.ids:definicao.padrao;
 const selecionados=[...(dados?.escopoConsolidado?[{id:'sitioConsulta',nome:'Sítio',grupo:'Identificação',ajuda:'Sítio de cada linha em Todos os sítios.'}]:[]),...definicao.campos.filter(c=>campos.includes(c.id))];
 const resultado=dados?.chave===assinatura?dados:null;
 useEffect(()=>{setInicio(periodoUrl.inicio);setFim(periodoUrl.fim);setConsulta(v=>v.inicio===periodoUrl.inicio&&v.fim===periodoUrl.fim?v:{...v,inicio:periodoUrl.inicio,fim:periodoUrl.fim});setPagina(1)},[periodoUrl.inicio,periodoUrl.fim]);
 useEffect(()=>{let ativo=true;setOcupado(true);setErro('');setDados(null);void consultarFonte(fonte,propriedadeId,consulta.inicio,consulta.fim,comFiltros?pagina:1,opcoes,porPagina).then(r=>{if(ativo)setDados({...r,chave:assinatura})}).catch(e=>{if(ativo)setErro(e instanceof Error?e.message:'Não foi possível consultar o relatório.')}).finally(()=>{if(ativo)setOcupado(false)});return()=>{ativo=false}},[assinatura,revisao]);
 useEffect(()=>{setBusca('');setPagina(1);setDialogo(false)},[fonte,propriedadeId]);
 const linhas=(resultado?.linhas??[]).filter(l=>String(l.animal??'').toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR')));
 const paginado=resultado?.paginado??false;
 const totalPaginas=Math.max(1,Math.ceil((paginado?resultado?.total??0:linhas.length)/porPagina)),paginaAtual=Math.min(pagina,totalPaginas),exibidas=paginado?linhas:linhas.slice((paginaAtual-1)*porPagina,paginaAtual*porPagina);
 const exportavel=!!resultado&&!!campos.length&&!ocupado&&!erro;
 function baixar(){if(!podeExportar||!exportavel)return;const url=URL.createObjectURL(new Blob([csvPersonalizado(selecionados,linhas)],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=`${fonte}-${consulta.inicio}-${consulta.fim}${paginado?`-pagina-${paginaAtual}`:''}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 const [periodoAberto,setPeriodoAberto]=useState(false);
 const mostrar=(id:string,valor:typeof exibidas[number][string],unidade?:string)=>id==='animal'&&typeof valor==='string'?valor:formatarCelula(valor,unidade);
 return <div className="rel-complementares"><nav aria-label="Relatórios reprodutivos"><h2>Relatórios prontos</h2>{(Object.keys(fontesAcompanhamento) as FonteAcompanhamento[]).map(id=><Button key={id} variant={id===fonte?'secondary':'ghost'} aria-current={id===fonte?'page':undefined} onClick={()=>selecionar(id)}><FileText size={16}/><span>{fontesAcompanhamento[id].nome}</span></Button>)}{personalizar&&<Button variant="outline" className="rel-personalizar" onClick={()=>personalizar({
    ...consulta,
    campos:definicao.campos.filter(c=>campos.includes(c.id)).map(c=>c.id),
    filtros:filtros.config,
    busca,
  })}><Columns3 size={16}/>Personalizar</Button>}</nav>
 <section className="rel-superficie rel-complementar-resultado" aria-label={definicao.nome}><BarraRelatorio acoes={<AcoesRelatorio imprimir={podeExportar?()=>window.print():undefined} impressaoDesabilitada={!exportavel} acoes={podeExportar?[{rotulo:paginado?'Exportar página CSV':'Exportar CSV',executar:baixar,desabilitado:!exportavel}]:[]}/>}> <PeriodoRelatorio periodo={`${formatBRDateISO(consulta.inicio)} a ${formatBRDateISO(consulta.fim)}`} aberto={periodoAberto} onOpenChange={setPeriodoAberto}><form className="rel-complementar-periodo" onSubmit={e=>{e.preventDefault();setPeriodoAberto(false);periodoUrl.alterar({start:dateFromIso(inicio),end:dateFromIso(fim)});setConsulta({inicio,fim});setPagina(1);setRevisao(v=>v+1)}}><label>Início<DatePicker id={inicioId}  required max={fim} value={inicio} onChange={setInicio}/></label><label>Fim<DatePicker  required min={inicio} max={getHojeISO()} value={fim} onChange={setFim}/></label><Button type="submit" size="sm" disabled={ocupado}>Consultar período</Button></form></PeriodoRelatorio><PainelFiltrosRelatorio key={`${fonte}:${propriedadeId}`} fonte={fonte} propriedadeId={propriedadeId} fim={consulta.fim} valor={filtros.config} onAplicar={config=>{setPagina(1);setBusca('');filtros.aplicar(config)}}/><Button variant="outline" size="sm" onClick={()=>setDialogo(true)}><Columns3 size={16}/>Personalizar campos</Button></BarraRelatorio><div className="hidden print:block rel-identificacao-impressao">Sítio {propriedadeId} · {formatBRDateISO(consulta.inicio)} a {formatBRDateISO(consulta.fim)}</div><header className="rel-resultado-topo"><h2>{definicao.nome}<AjudaCampo rotulo={`Critérios de ${definicao.nome}`} texto={`${criteriosAcompanhamento[fonte]}${resultado?.resumoEscopo==='POPULACAO'?' O resumo considera a população do motor; os critérios dos registros refinam a lista sem recalcular taxas.':''}`}/></h2></header>

 {ocupado||(!resultado&&!erro)?<Esqueleto label="Carregando relatório" className="rel-complementar-estado"><EsqueletoMetricasCorpo/><EsqueletoTabelaCorpo/></Esqueleto>:erro?<div className="rel-complementar-estado" role="alert"><p>{erro}</p><Button variant="outline" onClick={()=>setRevisao(v=>v+1)}>Tentar novamente</Button></div>:<>
 <dl className="rel-complementar-resumo">{resultado?.resumo?.map(m=><div key={m.nome}><dt>{m.nome}</dt><dd className={m.valor==null?"rel-valor-ausente":undefined}>{formatarCelula(m.valor,m.unidade)}</dd></div>)}</dl>
 {!!resultado?.avisos?.length&&<div className="rel-complementar-avisos"><AjudaCampo rotulo="Pendências e cobertura da consulta" texto={resultado.avisos.join(' ')}/>Cobertura parcial</div>}
 <div className="rel-leitura"><label className="rel-complementar-busca"><Search size={16}/><Input aria-label={paginado?'Buscar nesta página':'Buscar animal ou brinco'} placeholder={paginado?'Buscar nesta página':'Buscar animal ou brinco'} value={busca} onChange={e=>{setBusca(e.target.value);if(!paginado)setPagina(1)}}/></label></div>
 {!campos.length?<div className="rel-complementar-estado">Selecione ao menos uma variável.</div>:!linhas.length?<div className="rel-complementar-estado"><h3>Nenhum registro neste recorte</h3><Button variant="outline" size="sm" onClick={()=>busca?setBusca(''):setPeriodoAberto(true)}>{busca?'Limpar busca':'Ajustar período'}</Button></div>:<TabelaFinanceira<(typeof exibidas)[number]> compacta rotulo={definicao.nome} itens={exibidas} chaveDe={l=>String(l.id)} colunas={selecionados.map((c,j)=>({chave:c.id,titulo:c.unidade?`${c.nome} (${c.unidade})`:c.nome,cabecalho:<>{c.nome}{c.unidade&&` (${c.unidade})`}<AjudaCampo rotulo={`Sobre ${c.nome}`} texto={c.ajuda}/></>,principal:j===0,celula:l=>mostrar(c.id,l[c.id],c.unidade)}))} />}
 <footer className="rel-rodape"><span>{linhas.length} registros{paginado?` nesta página · ${resultado?.total??0} na consulta`:''}{busca?` de ${resultado?.total??0}`:''}</span><PaginacaoTerrano pagina={paginaAtual} totalPaginas={totalPaginas} total={paginado ? resultado?.total ?? 0 : linhas.length} porPagina={porPagina} rotulo="Paginação dos registros do relatório" substantivo="registros" onPagina={setPagina} onPorPagina={valor => { setPorPagina(valor); setPagina(1); }} /></footer></>}
 </section><ModalTerrano aberto={dialogo} titulo={<>Variáveis de {definicao.nome}</>} icone={ListChecks} className="rel-detalhe-dialog" onFechar={()=>setDialogo(false)} rodape={<Button onClick={()=>setDialogo(false)}>Concluir seleção</Button>}><div className="rel-complementar-campos">{definicao.campos.map(c=><label key={c.id}><Checkbox checked={campos.includes(c.id)} onCheckedChange={v=>setSelecao({fonte,ids:v?[...campos,c.id]:campos.filter(id=>id!==c.id)})}/><span>{c.nome}{c.unidade&&` (${c.unidade})`}</span><AjudaCampo rotulo={`Ajuda de ${c.nome}`} texto={c.ajuda}/></label>)}</div></ModalTerrano></div>;
}

import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import {BarraRelatorio,PeriodoRelatorio,AcoesRelatorio} from "./ConsultaRelatorioUI";
import {DatePicker} from "@/components/DatePicker";
import {PainelFiltrosRelatorio} from './PainelFiltrosRelatorio';
import {useFiltrosRelatorio} from './useFiltrosRelatorio';
import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Checkbox} from '@/components/ui/checkbox';
import {Badge} from '@/components/ui/badge';
import {Table,TableHeader,TableBody,TableRow,TableHead,TableCell} from '@/components/ui/table';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {AjudaCampo} from '@/components/Dica';
import {SelectCampo} from '@/financeiro/SelectCampo';
import {Columns3,FileText,Search} from 'lucide-react';
import {getHojeISO,formatBRDateISO} from '@/lib/hoje';
import {dateFromIso} from '@/components/DateRangePicker';
import {usePeriodoConsulta} from '../rebanho/reproducao/periodo-consulta';
import {fontesRelatorio,csvPersonalizado,formatarCelula} from './catalogo';
import {fontesOperacionais,type FonteCatalogoId} from './catalogo-operacional';
import type {DefinicaoFonteOperacional} from './tipos-operacionais';
import {consultarFonte,type ResultadoBuilder} from './fontes';
import {ContextoRelatorio} from './ContextoRelatorio';
import './complementares.css';
import './catalogo-operacional.css';
import { EsqueletoTabela } from "../../components/Esqueleto";

type Props={/** null = Consolidado: linhas de todos os sítios com a coluna Sítio. */propriedadeId:number|null;fonte:FonteCatalogoId;selecionar:(id:FonteCatalogoId)=>void;personalizar:()=>void;podeExportar:boolean};
export function CatalogoRelatorios({propriedadeId,fonte,selecionar,personalizar,podeExportar}:Props){
 const catalogo:Record<FonteCatalogoId,DefinicaoFonteOperacional>={...fontesOperacionais,tentativas:{...fontesRelatorio.tentativas,area:'Reprodução',referencia:'PERIODO',criterio:'Uma tentativa factual por linha; situação atual do animal não comprova resultado.'}};
 const filtros=useFiltrosRelatorio(fonte,propriedadeId);
 const def=catalogo[fonte],periodoUrl=usePeriodoConsulta('indicadores');
 const [inicio,setInicio]=useState(periodoUrl.inicio),[fim,setFim]=useState(periodoUrl.fim),[periodo,setPeriodo]=useState({inicio,fim});
 const [contexto,setContexto]=useState(()=>new URLSearchParams(window.location.search).get(def.contexto==='lote'?'loteId':'animalId')??'');
 const [porPagina, setPorPagina] = useState(12);
 const [busca,setBusca]=useState(''),[pagina,setPagina]=useState(1),[selecao,setSelecao]=useState<string[]>([...def.padrao]);
 const [camposAbertos,setCamposAbertos]=useState(false),[dados,setDados]=useState<(ResultadoBuilder&{chave:string})|null>(null),[erro,setErro]=useState(''),[ocupado,setOcupado]=useState(true),[revisao,setRevisao]=useState(0);
 const contextoPendente=!!def.contexto&&(!contexto||propriedadeId==null);
 const contextoOpcoes=def.contexto==='animal'?{animalId:contexto||undefined}:def.contexto==='lote'?{loteId:contexto||undefined}:{};
 const opcoes={...contextoOpcoes,...filtros.config};
 const assinatura=JSON.stringify([fonte,propriedadeId,periodo,pagina,opcoes,porPagina]);
 const resultado=dados?.chave===assinatura?dados:null;
 useEffect(()=>{setInicio(periodoUrl.inicio);setFim(periodoUrl.fim);setPeriodo(v=>v.inicio===periodoUrl.inicio&&v.fim===periodoUrl.fim?v:{inicio:periodoUrl.inicio,fim:periodoUrl.fim});setPagina(1)},[periodoUrl.inicio,periodoUrl.fim]);
 useEffect(()=>{setSelecao([...catalogo[fonte].padrao]);setPagina(1);setBusca('');setCamposAbertos(false);setContexto(new URLSearchParams(window.location.search).get(catalogo[fonte].contexto==='lote'?'loteId':'animalId')??'')},[fonte,propriedadeId]);
 useEffect(()=>{let ativo=true;setDados(null);setErro('');if(contextoPendente){setOcupado(false);return()=>{ativo=false}}setOcupado(true);void consultarFonte(fonte,propriedadeId,def.referencia==='DATA'?periodo.fim:periodo.inicio,periodo.fim,pagina,opcoes,porPagina).then(r=>{if(ativo)setDados({...r,chave:assinatura})}).catch(e=>{if(ativo)setErro(e instanceof Error?e.message:'Não foi possível consultar o relatório.')}).finally(()=>{if(ativo)setOcupado(false)});return()=>{ativo=false}},[assinatura,revisao,contextoPendente]);
 const escolhidos=selecao.map(id=>def.campos.find(c=>c.id===id)).filter((c):c is typeof def.campos[number]=>!!c);
 // Consolidado: coluna do sítio de cada linha, salvo quando o relatório já mostra o sítio.
 const selecionados=[...(resultado?.escopoConsolidado&&!escolhidos.some(c=>c.nome==='Sítio')?[{id:'sitioConsulta',nome:'Sítio',ajuda:'Sítio de cada linha no Consolidado.'} as typeof def.campos[number]]:[]),...escolhidos];
 const linhas=(resultado?.linhas??[]).filter(l=>!busca||selecionados.some(c=>formatarCelula(l[c.id],c.unidade).toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR'))));
 const paginado=resultado?.paginado??true,total=resultado?.total??0,totalPaginas=Math.max(1,Math.ceil((paginado?total:linhas.length)/porPagina)),paginaAtual=Math.min(pagina,totalPaginas);
 const exibidas=paginado?linhas:linhas.slice((paginaAtual-1)*porPagina,paginaAtual*porPagina);
 const carregando=!contextoPendente&&(ocupado||!resultado&&!erro);
 function baixar(){if(!podeExportar||!resultado||!selecionados.length||carregando)return;const url=URL.createObjectURL(new Blob([csvPersonalizado(selecionados,paginado?exibidas:linhas)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`${fonte}${paginado?`-pagina-${paginaAtual}`:''}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 function aplicarContexto(id:string){setContexto(id);setPagina(1);const url=new URL(window.location.href);url.searchParams.delete('animalId');url.searchParams.delete('loteId');if(id)url.searchParams.set(def.contexto==='lote'?'loteId':'animalId',id);window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash)}
 const [periodoAberto,setPeriodoAberto]=useState(false);
 const areas=[...new Set(Object.values(catalogo).map(f=>f.area))];
 return <div className="rel-complementares rel-catalogo"><nav className="rel-catalogo-escolha" aria-label="Escolher relatório"><div className="rel-catalogo-seletores"><label className="rel-catalogo-area">Área<SelectCampo value={def.area} onValueChange={area=>selecionar((Object.keys(catalogo) as FonteCatalogoId[]).find(id=>catalogo[id].area===area)!)}>{areas.map(a=><option key={a} value={a}>{a}</option>)}</SelectCampo></label><label className="rel-catalogo-fonte">Relatório<SelectCampo value={fonte} onValueChange={id=>selecionar(id as FonteCatalogoId)}>{(Object.keys(catalogo) as FonteCatalogoId[]).filter(id=>catalogo[id].area===def.area).map(id=><option key={id} value={id}>{catalogo[id].nome}</option>)}</SelectCampo></label><Button variant="outline" className="rel-abrir-builder" onClick={personalizar}><Columns3 size={16}/>Abrir no builder</Button></div><div className="rel-catalogo-definicao"><FileText size={19} aria-hidden/><p>{def.linha}</p></div></nav>
 <section className="rel-superficie rel-complementar-resultado" aria-label={def.nome}><BarraRelatorio acoes={<AcoesRelatorio imprimir={podeExportar?()=>window.print():undefined} impressaoDesabilitada={!resultado||!selecionados.length||carregando} acoes={podeExportar?[{rotulo:paginado?'Exportar página CSV':'Exportar CSV',executar:baixar,desabilitado:!resultado||!selecionados.length||carregando}]:[]}/>}>
  {def.referencia!=='ATUAL'&&<PeriodoRelatorio referencia={def.referencia==='DATA'} periodo={`${def.referencia==='PERIODO'?`${formatBRDateISO(periodo.inicio)} a `:''}${formatBRDateISO(periodo.fim)}`} aberto={periodoAberto} onOpenChange={setPeriodoAberto}><form className="rel-complementar-periodo" onSubmit={e=>{e.preventDefault();setPeriodoAberto(false);periodoUrl.alterar({start:dateFromIso(def.referencia==='DATA'?fim:inicio),end:dateFromIso(fim)});setPeriodo({inicio:def.referencia==='DATA'?fim:inicio,fim});setPagina(1);setRevisao(v=>v+1)}}>{def.referencia==='PERIODO'&&<label>Início<DatePicker  required max={fim} value={inicio} onChange={setInicio}/></label>}<label>{def.referencia==='DATA'?'Data de referência':'Fim'}<DatePicker  required min={def.referencia==='PERIODO'?inicio:undefined} max={getHojeISO()} value={fim} onChange={setFim}/></label><Button size="sm" type="submit" disabled={carregando}>{def.referencia==='DATA'?'Consultar data':'Consultar período'}</Button></form></PeriodoRelatorio>}{propriedadeId!=null&&<PainelFiltrosRelatorio key={`${fonte}:${propriedadeId}`} fonte={fonte} propriedadeId={propriedadeId} fim={periodo.fim} valor={filtros.config} onAplicar={config=>{setPagina(1);setBusca('');filtros.aplicar(config)}}/>}<Button size="sm" variant="outline" onClick={()=>setCamposAbertos(true)}><Columns3 size={15}/>Personalizar campos</Button></BarraRelatorio><div className="hidden print:block rel-identificacao-impressao">Sítio {propriedadeId} · {def.referencia==='ATUAL'?'Posição atual':`${def.referencia==='PERIODO'?`${formatBRDateISO(periodo.inicio)} a `:''}${formatBRDateISO(periodo.fim)}`}</div><header className="rel-resultado-topo"><div><h2>{def.nome}<AjudaCampo rotulo={`Critérios de ${def.nome}`} texto={def.criterio??def.linha}/></h2>{!carregando && resultado && <span className="rel-catalogo-total">{total.toLocaleString('pt-BR')} registros{!!resultado.avisos?.length&&<AjudaCampo rotulo="Cobertura e limites do resultado" texto={resultado.avisos.join(' ')}/>}</span>}</div>{def.referencia==='ATUAL'&&<div className="rel-catalogo-referencia"><Badge variant="outline">{def.escopo==='GLOBAL'?'Cadastro compartilhado':'Posição atual'}</Badge><Button size="sm" variant="ghost" disabled={carregando} onClick={()=>setRevisao(v=>v+1)}>Atualizar</Button></div>}</header>

 {def.contexto&&propriedadeId!=null&&<ContextoRelatorio key={`${fonte}:${propriedadeId}`} tipo={def.contexto} historico={fonte==='custos'} propriedadeId={propriedadeId} valor={contexto} onChange={aplicarContexto}/>}
 {contextoPendente?<div className="rel-complementar-estado"><h3>{propriedadeId==null?`Este relatório é por ${def.contexto==='animal'?'animal':'lote'}: escolha um sítio na barra lateral`:`Selecione ${def.contexto==='animal'?'um animal':'um lote'} para consultar`}</h3></div>:carregando?<EsqueletoTabela label="Carregando relatório" className="rel-complementar-estado"/>:erro?<div className="rel-complementar-estado" role="alert"><p>{erro}</p><Button variant="outline" onClick={()=>setRevisao(v=>v+1)}>Tentar novamente</Button></div>:<>

 <div className="rel-leitura"><label className="rel-complementar-busca"><Search size={16}/><Input aria-label={paginado?'Buscar nesta página':'Buscar registro'} placeholder={paginado?'Buscar nesta página':'Buscar registro'} value={busca} onChange={e=>setBusca(e.target.value)}/></label><div className="rel-modo"></div></div>
 {!selecionados.length?<div className="rel-complementar-estado">Selecione ao menos uma variável.</div>:!linhas.length?<div className="rel-complementar-estado"><h3>Nenhum registro neste recorte</h3>{busca&&<Button size="sm" variant="outline" onClick={()=>setBusca('')}>Limpar busca</Button>}</div>:<Table containerLabel={def.nome}><TableHeader><TableRow>{selecionados.map(c=><TableHead key={c.id}>{c.nome}{c.unidade&&` (${c.unidade})`}<AjudaCampo rotulo={`Sobre ${c.nome}`} texto={c.ajuda}/></TableHead>)}</TableRow></TableHeader><TableBody>{exibidas.map((l,i)=><TableRow key={`${l.id??'registro'}:${l.campo??''}:${i}`}>{selecionados.map(c=><TableCell key={c.id}>{formatarCelula(l[c.id],c.unidade)}</TableCell>)}</TableRow>)}</TableBody></Table>}
 <footer className="rel-rodape"><span>{exibidas.length} registros exibidos{paginado?' nesta página':''}<AjudaCampo rotulo="Sobre a página e a exportação" texto={paginado?'A busca e o CSV usam somente a página carregada. Navegue para consultar as demais páginas.':'A busca filtra esta consulta; o CSV inclui as linhas correspondentes, sem recalcular indicadores.'}/></span><PaginacaoTerrano pagina={paginaAtual} totalPaginas={totalPaginas} total={paginado ? resultado?.total ?? 0 : linhas.length} porPagina={porPagina} rotulo="Paginação dos registros do relatório" substantivo="registros" onPagina={valor => { setPagina(valor); setBusca(''); }} onPorPagina={valor => { setPorPagina(valor); setPagina(1); setBusca(''); }} /></footer></>}
 </section><Dialog open={camposAbertos} onOpenChange={setCamposAbertos}><DialogContent className="rel-detalhe-dialog" aria-describedby={undefined}><DialogHeader><DialogTitle>Variáveis de {def.nome}</DialogTitle></DialogHeader><div className="rel-complementar-campos">{def.campos.map(c=><label key={c.id}><Checkbox checked={selecao.includes(c.id)} onCheckedChange={v=>setSelecao(ids=>v?[...ids,c.id]:ids.filter(id=>id!==c.id))}/><span>{c.nome}{c.unidade&&` (${c.unidade})`}</span><AjudaCampo rotulo={`Ajuda de ${c.nome}`} texto={c.ajuda}/></label>)}</div><Button onClick={()=>setCamposAbertos(false)}>Concluir seleção</Button></DialogContent></Dialog></div>;
}

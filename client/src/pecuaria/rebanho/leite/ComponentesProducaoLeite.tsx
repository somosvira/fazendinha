import { DistribuicaoConsumoLeite } from './DistribuicaoConsumoLeite';
import {Card}from'@/components/ui/card';
import{Button}from'@/components/ui/button';
import{Badge}from'@/components/ui/badge';
import{AjudaCampo}from'@/components/Dica';
import{Skeleton}from'@/components/ui/skeleton';
import{Milk,GlassWater,Truck,ArrowUpRight}from'lucide-react';
import{formatarLitros}from'./modelo';
import type{DiaOperacionalLeite,GrupoProducaoLeite}from'./resumo-producao';
import'./componentes-producao.css';
const litros=(v:string|null|undefined)=>formatarLitros(v==null?null:Number(v));
const SEM_VOLUME='Nenhum volume registrado';
function Campo({rotulo,valor,ajuda}:{rotulo:string;valor:React.ReactNode;ajuda?:string}){return <div><dt><span>{rotulo}</span>{ajuda&&<AjudaCampo rotulo={`Sobre ${rotulo.toLocaleLowerCase('pt-BR')}`} texto={ajuda}/>}</dt><dd>{valor}</dd></div>}
function Total({rotulo,valor,ajuda}:{rotulo:string;valor:React.ReactNode;ajuda?:string}){return <div className="producao-componente-total"><span>{rotulo}{ajuda&&<AjudaCampo rotulo={`Sobre ${rotulo.toLocaleLowerCase('pt-BR')}`} texto={ajuda}/>}</span><strong>{valor}</strong></div>}
export function ComponentesProducaoLeite({grupo,ordenhas,operacional,carregando,erro,onRecarregar,onDetalhar}:{grupo:GrupoProducaoLeite;ordenhas:{posicaoId:string;nome:string}[];operacional:DiaOperacionalLeite|null;carregando:boolean;erro:string;onRecarregar:()=>void;onDetalhar:(grupo:'producao'|'consumo'|'vendas')=>void}){
 const consumo=operacional?.consumo,vendas=operacional?.vendas;
 const apenasDeclarado = grupo.litros == null && grupo.litrosDeclarados != null;
 const somaTurnos=grupo.turnos.reduce((s,t)=>s+(t.litros??0),0);
 const espera=carregando?<Skeleton className="h-5 w-20"/>:null;
 const valor=(v:string|null|undefined)=>espera??(erro?'Indisponível':v==null?SEM_VOLUME:litros(v));
 const populacao = grupo.periodo.length === 10
   ? grupo.vacasLactantes == null ? "Não apurado" : String(grupo.vacasLactantes)
   : grupo.plantel ? grupo.plantel.vacasDia + " vacas-dia" : "Não apurado";
 const cobertura = grupo.plantel
   ? [grupo.plantel.emRevisao && "Revisão pendente", grupo.plantel.horarioEstimado && "Horário estimado",
      grupo.periodo.length === 7 && (grupo.plantel.diasValidos + " de " + grupo.plantel.diasConsultados + " dias")].filter(Boolean).join(" · ")
   : "";
 const mediaVendida=grupo.completa&&grupo.periodo.length===10&&grupo.vacasOrdenhadas&&vendas?.totalLitros!=null?Number(vendas.totalLitros)/grupo.vacasOrdenhadas:null;
 return <div className="producao-tres-componentes">
 <Card asChild className="producao-componente"><article aria-label="Leite produzido"><header><Milk size={19} aria-hidden/><h3>Leite produzido</h3><Badge variant="secondary">{apenasDeclarado ? 'Total declarado' : grupo.litros==null?'Sem registros':grupo.completa?'Completo':'Parcial'}</Badge></header>
 {apenasDeclarado
   ? <Total rotulo="Volume declarado" valor={formatarLitros(grupo.litrosDeclarados ?? null)} ajuda="Volume da planilha sem colostro, incluindo a parcela do bezerreiro. A declaração não movimenta estoque."/>
   : <Total rotulo="Volume registrado" valor={grupo.litros==null?SEM_VOLUME:formatarLitros(grupo.litros)} ajuda="Volume das medições no período selecionado, pela fonte geral ou individual vigente. Consumo e venda não acrescentam litros à produção."/>}
 {somaTurnos>0&&<div className="producao-componente-barra" aria-hidden>{grupo.turnos.map((t,i)=><span key={t.posicaoId} style={{flexGrow:t.litros??0,background:`var(--producao-turno-${i%3})`}}/>)}</div>}
 <dl className="producao-componente-campos turnos">{grupo.turnos.map(t=>{const nome=ordenhas.find(o=>o.posicaoId===t.posicaoId)?.nome??t.nome??'Ordenha';return <Campo key={t.posicaoId} rotulo={nome} valor={t.litros==null?'Sem medição':formatarLitros(t.litros)} ajuda={`Litros registrados para ${nome.toLocaleLowerCase('pt-BR')}. Ausência de medição não significa zero.`}/>})}</dl>
 <dl className="producao-componente-campos divisor">
  {!apenasDeclarado && grupo.litrosDeclarados != null && <Campo rotulo="Volume declarado" valor={formatarLitros(grupo.litrosDeclarados)}
    ajuda="A média usa o declarado em cada sítio e dia, quando disponível. As medições desses dias continuam separadas para conferência."/>}
  {grupo.plantel?.litrosPlantel != null && grupo.plantel.litrosPlantel !== (apenasDeclarado ? grupo.litrosDeclarados : grupo.litros) &&
    <Campo rotulo="Volume usado na média" valor={formatarLitros(grupo.plantel.litrosPlantel)} ajuda="Soma dos dias válidos, com prioridade para o total declarado em cada sítio e dia."/>}
  <Campo rotulo={grupo.periodo.length === 10 ? "Vacas em lactação" : "Plantel nos dias válidos"} valor={populacao}
    ajuda="Vacas de finalidade Leite em lactação às 12h. No mês, somam-se as contagens dos dias válidos."/>
  <Campo rotulo="Média por vaca em lactação" valor={<>{grupo.mediaPorVaca == null ? "Não apurada" : grupo.mediaPorVaca.toLocaleString("pt-BR",{maximumFractionDigits:3}) + " L/vaca/dia"}{cobertura && <small> · {cobertura}</small>}</>}
    ajuda="Litros sem colostro, incluindo leite não comercial destinado ao bezerreiro, divididos pelo plantel em lactação. Só entram os dias válidos do período."/>
 </dl>
 <Button variant="outline" onClick={()=>onDetalhar('producao')}>Consultar produção<ArrowUpRight size={14} aria-hidden/></Button></article></Card>
 <Card asChild className="producao-componente"><article aria-label="Leite consumido"><header><GlassWater size={19} aria-hidden/><h3>Leite consumido</h3></header><Total rotulo="Volume destinado" valor={valor(consumo?.totalLitros)} ajuda="Destinos aos animais, alimentação nutricional e retiradas para Casa/Funcionários confirmados no período. Estornos ficam fora da soma. Descartes são apresentados à parte e não se somam à alimentação."/>
 <DistribuicaoConsumoLeite dados={operacional} compacto carregando={carregando} erro={!!erro}/>
 {erro&&<div role="alert" className="producao-componente-erro">{erro}<Button variant="outline" size="sm" onClick={onRecarregar}>Tentar novamente</Button></div>}
 <Button variant="outline" onClick={()=>onDetalhar('consumo')} disabled={carregando||!!erro}>Consultar consumo<ArrowUpRight size={14} aria-hidden/></Button></article></Card>
 <Card asChild className="producao-componente"><article aria-label="Leite vendido"><header><Truck size={19} aria-hidden/><h3>Leite vendido</h3></header><Total rotulo="Volume retirado para venda" valor={valor(vendas?.totalLitros)}/>
 <dl className="producao-componente-campos">{vendas?.compradores.length?vendas.compradores.map(c=><Campo key={c.id??c.nome} rotulo={c.nome} valor={litros(c.litros)} ajuda={`Volume físico confirmado para ${c.nome} no período selecionado.`}/>):<Campo rotulo="Compradores" valor={espera??(erro?'Indisponível':'Sem retirada registrada')}/>}</dl>
 <dl className="producao-componente-campos divisor"><Campo rotulo="Média vendida por vaca" valor={mediaVendida==null?'Não apurada':`${mediaVendida.toLocaleString('pt-BR',{maximumFractionDigits:3})} L/vaca`}/></dl>
 {!!vendas?.coletasSemPreco&&<Badge variant="secondary">{vendas.coletasSemPreco} {vendas.coletasSemPreco===1?'retirada com preço pendente':'retiradas com preço pendente'}</Badge>}
 <Button variant="outline" onClick={()=>onDetalhar('vendas')} disabled={carregando||!!erro}>Consultar vendas<ArrowUpRight size={14} aria-hidden/></Button></article></Card>
 </div>
}

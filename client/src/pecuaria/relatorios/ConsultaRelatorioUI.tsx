import "./relatorios.css";
import "./consulta-relatorio-ui.css";
import type {ReactNode} from 'react';
import {CalendarDays,Download,History,Printer,SlidersHorizontal} from 'lucide-react';
import {Button} from '@/components/ui/button';
import { ModalTerrano } from "@/components/ModalTerrano";
import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from '@/components/ui/dropdown-menu';

export function BarraRelatorio({children,acoes}:{children:ReactNode;acoes?:ReactNode}){
 return <div className="rel-consulta-toolbar print:hidden"><div className="rel-consulta-contexto">{children}</div>{acoes}</div>;
}
export function PeriodoRelatorio({periodo,titulo='Período',aberto,onOpenChange,children,referencia=false}:{periodo:string;titulo?:string;aberto:boolean;onOpenChange:(v:boolean)=>void;children:ReactNode;referencia?:boolean}){
 return <><Button className="rel-periodo-botao" variant="outline" aria-haspopup="dialog" aria-label={`${referencia?'Data':'Período'}: ${periodo}`} onClick={()=>onOpenChange(true)}><CalendarDays size={18} aria-hidden/>{periodo}</Button><ModalTerrano aberto={aberto} titulo={titulo} icone={SlidersHorizontal} className="rel-detalhe-dialog" onFechar={()=>onOpenChange(false)}>{children}</ModalTerrano></>;
}
export type AcaoRelatorio={rotulo:string;executar:()=>void;desabilitado?:boolean;icone?:ReactNode};
export function AcoesRelatorio({somenteEmissoes=false,imprimir,rotuloImprimir='Imprimir relatório',impressaoDesabilitada=false,acoes=[]}:{somenteEmissoes?:boolean;imprimir?:()=>void;rotuloImprimir?:string;impressaoDesabilitada?:boolean;acoes?:AcaoRelatorio[]}){
 const rotulo=somenteEmissoes?"Gerenciar emissões":"Exportar e gerenciar relatório";
 return <div className="rel-acoes-icones">{imprimir&&<Button variant="outline" size="icon" aria-label={rotuloImprimir} title={rotuloImprimir} disabled={impressaoDesabilitada} onClick={imprimir}><Printer size={18}/></Button>}{acoes.length>0&&<DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label={rotulo} title={rotulo}>{somenteEmissoes?<History size={18}/>:<Download size={18}/>}</Button></DropdownMenuTrigger><DropdownMenuContent align="end">{acoes.map(a=><DropdownMenuItem key={a.rotulo} disabled={a.desabilitado} onSelect={a.executar}>{a.icone}{a.rotulo}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}</div>;
}

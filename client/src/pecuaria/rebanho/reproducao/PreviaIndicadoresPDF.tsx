import {useMemo,useRef,useState} from 'react';
import {FileText,Printer} from 'lucide-react';
import { ModalTerrano } from "@/components/ModalTerrano";
import {SelectCampo} from '@/financeiro/SelectCampo';
import {Button} from '@/components/ui/button';
import type {EmissaoIndicadores,SnapshotIndicadoresReprodutivos} from './indicadores-api';
import {htmlDocumentoIndicadores} from './DocumentoIndicadores';
import './previa-indicadores.css';
export default function PreviaIndicadoresPDF({snapshot,emissao,fechar,preservar,ocupado}:{snapshot:SnapshotIndicadoresReprodutivos;emissao:EmissaoIndicadores|null;fechar:()=>void;preservar?:()=>void;ocupado:boolean}){
 const documento=useMemo(()=>htmlDocumentoIndicadores(snapshot,emissao),[snapshot,emissao]);const secoes=documento.paginas.flatMap((p,i)=>i===0||documento.paginas[i-1].titulo!==p.titulo?[{titulo:p.titulo,inicio:i}]:[]);const frame=useRef<HTMLIFrameElement>(null);const[pronto,setPronto]=useState(false);const[pagina,setPagina]=useState(0);const[erro,setErro]=useState('');
 function imprimir(){try{const janela=frame.current?.contentWindow;if(!janela||!pronto||!emissao)return;janela.focus();janela.print()}catch{setErro('Não foi possível abrir a impressão. Feche a prévia e tente novamente.')}}
 function ir(i:number){setPagina(i);frame.current?.contentDocument?.getElementById(`pagina-${i+1}`)?.scrollIntoView({block:'start'})}
 return <ModalTerrano titulo="Prévia do PDF" contexto={`A4 · retrato · ${documento.paginas.length} páginas`} icone={FileText} largura="maxima" corpoLivre className="indicadores-pdf-dialog" onFechar={fechar} rodape={<><SelectCampo className="mr-auto" aria-label="Ir para a página do PDF" value={String(pagina)} onValueChange={v=>ir(Number(v))}>{documento.paginas.map((_,i)=><option key={i} value={String(i)}>Página {i+1} de {documento.paginas.length}</option>)}</SelectCampo>{!emissao&&preservar&&<Button variant="outline" disabled={ocupado} onClick={preservar}>{ocupado?'Preservando…':'Preservar emissão'}</Button>}<Button disabled={!emissao||!pronto||ocupado} title={!emissao?'Preserve uma emissão para imprimir':undefined} onClick={imprimir}><Printer size={16}/>Imprimir / salvar PDF</Button></>}>{!emissao&&<div className="indicadores-pdf-aviso" role="status">Prévia</div>}{erro&&<p role="alert" className="p-4 text-destructive">{erro}</p>}<div className="indicadores-pdf-corpo"><nav aria-label="Páginas do PDF">{secoes.map(p=><Button key={p.inicio} variant={documento.paginas[pagina]?.titulo===p.titulo?'secondary':'ghost'} onClick={()=>ir(p.inicio)}><span>{p.inicio+1}</span>{p.titulo}</Button>)}</nav><iframe ref={frame} title="Documento completo para impressão" sandbox="allow-same-origin allow-modals" srcDoc={documento.html} onLoad={()=>setPronto(true)}/></div></ModalTerrano>
}

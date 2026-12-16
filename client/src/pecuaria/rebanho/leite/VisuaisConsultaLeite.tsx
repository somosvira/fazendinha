import { Badge } from '@/components/ui/badge';
import { formatarLitros } from './modelo';
import { naturezasVisuais, segmentosNatureza } from './visuais-leite';
import './visuais-consulta-leite.css';

export function EstadoLeite({ texto, pendente = false, anulado = false }: {texto:string;pendente?:boolean;anulado?:boolean}) {
  return <Badge variant="outline" className={`leite-estado-visual ${anulado?'anulado':pendente?'pendente':'neutro'}`}>{texto}</Badge>;
}
export function ComposicaoNaturezas({ itens, rotulo = 'Composição do volume' }: {itens: {natureza:string;litros:number|null}[];rotulo?:string}) {
  const segmentos = segmentosNatureza(itens);
  if (!segmentos.length && !itens.some(p => p.litros != null)) return <p className="leite-composicao-vazia">Sem volume aferido para distribuir entre comercial, não comercial e colostro.</p>;
  return <div className="leite-composicao-visual">
    {!!segmentos.length && <div className="leite-barra-naturezas" role="img" aria-label={`${rotulo}: ${segmentos.map(s=>`${s.nome??s.natureza}: ${formatarLitros(s.litros)}`).join('; ')}`}>
      {segmentos.map(s=><span key={s.natureza} className={s.cor??'pendente'} style={{flexGrow:s.litros}} />)}
    </div>}
    <dl className="leite-naturezas-legenda">{itens.map(p=>{const n=naturezasVisuais.find(n=>n.natureza===p.natureza);return <div key={p.natureza}><dt><i className={n?.cor??'pendente'} aria-hidden/>{n?.nome??p.natureza}</dt><dd>{formatarLitros(p.litros)}</dd></div>})}</dl>
  </div>;
}

import {useState, type ReactNode} from 'react';
import { ModalTerrano } from "@/components/ModalTerrano";
import {History, SlidersHorizontal} from 'lucide-react';

export function ControleRelatorio({tipo,children,gatilho}:{
  tipo:'filtros'|'emissoes';
  children:ReactNode;
  gatilho:(abrir:()=>void)=>ReactNode;
}){
  const [aberto,setAberto] = useState(false);
  const titulo = tipo==='filtros' ? 'Período e filtros' : 'Emissões anteriores';
  return <div className="rel-controle print:hidden">
    {gatilho(()=>setAberto(true))}
    <ModalTerrano aberto={aberto} titulo={titulo} icone={tipo==='filtros'?SlidersHorizontal:History} largura="ampla" className="rel-detalhe-dialog" onFechar={()=>setAberto(false)}>
      <div onSubmit={()=>setAberto(false)}>{children}</div>
    </ModalTerrano>
  </div>;
}

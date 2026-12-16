import { useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { DatePicker } from "@/components/DatePicker";
import { ROTULO_APTIDAO, ROTULO_PAPEL_REPRODUTIVO, ROTULO_TIPO_BAIXA } from "../lib/rotulos";
import type { Catalogos, CategoriaRef, ListarFiltros } from "../types";
import { FILTROS_AVANCADOS_VAZIOS, contarFiltrosAvancados, validarFiltrosAvancados, type FiltrosAvancadosAnimais } from "./busca-animais-filtros";

type Props = {
  aberto:boolean; onAbertoChange:(aberto:boolean)=>void; valor:FiltrosAvancadosAnimais;
  onAplicar:(valor:FiltrosAvancadosAnimais)=>void; catalogos:Catalogos|null; categorias:CategoriaRef[];
  sitioDoShell:number|null; situacao:NonNullable<ListarFiltros["situacao"]>;
};
export function FiltrosBuscaAnimais({aberto,onAbertoChange,valor,onAplicar,catalogos,categorias,sitioDoShell,situacao}:Props) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const acionador = useRef<HTMLButtonElement>(null);
  const [rascunho,setRascunho] = useState(valor);
  const [erro,setErro] = useState<string|null>(null);
  const alterar = <K extends keyof FiltrosAvancadosAnimais>(chave:K,valor:FiltrosAvancadosAnimais[K]) => {setRascunho(f=>({...f,[chave]:valor}));setErro(null)};
  const mudarAbertura = (aberto:boolean) => {if(aberto){setRascunho(valor);setErro(null)}onAbertoChange(aberto)};
  const quantidade = contarFiltrosAvancados(valor,situacao);
  const propriedades = (catalogos?.propriedades??[]).filter(p=>sitioDoShell==null||p.id===sitioDoShell);
  return <ModalTerrano aberto={aberto} titulo="Mais filtros" icone={SlidersHorizontal} refTitulo={titulo}
    gatilho={<Button ref={acionador} variant="outline" className="busca-animais-mais" aria-haspopup="dialog"><SlidersHorizontal aria-hidden/>Mais filtros{quantidade>0?` (${quantidade})`:""}</Button>}
    onAbrir={()=>mudarAbertura(true)} onFechar={()=>mudarAbertura(false)} onOpenAutoFocus={e=>{e.preventDefault();titulo.current?.focus()}}
    onCloseAutoFocus={e=>{if(acionador.current?.isConnected){e.preventDefault();acionador.current.focus({preventScroll:true})}}}
    rodape={<><Button type="button" variant="ghost" className="mr-auto" onClick={()=>{setRascunho({...FILTROS_AVANCADOS_VAZIOS});setErro(null)}}>Limpar filtros</Button><Button type="submit" form="form-filtros-busca-animais">Aplicar filtros</Button></>}>
      <form id="form-filtros-busca-animais" className="busca-animais-filtros-corpo" noValidate onSubmit={e=>{e.preventDefault();const erro=validarFiltrosAvancados(rascunho,situacao);setErro(erro);if(!erro){onAplicar(rascunho);onAbertoChange(false)}}}>
          <section><h3>Localização e classificação</h3><div className="busca-animais-filtros-grade">
            <label>Categoria<SelectCampo aria-label="Categoria" value={rascunho.categoriaId} onValueChange={v=>alterar("categoriaId",v)} disabled={!catalogos}><option value="">Todas</option>{categorias.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}<option value="__sem_categoria__">Sem categoria</option><option value="__manual__">Categoria definida manualmente</option></SelectCampo></label>
            <label>Finalidade<SelectCampo aria-label="Finalidade" value={rascunho.aptidao} onValueChange={v=>alterar("aptidao",v as FiltrosAvancadosAnimais["aptidao"])}><option value="">Todas</option>{Object.entries(ROTULO_APTIDAO).map(([v,r])=><option key={v} value={v}>{r}</option>)}</SelectCampo></label>
            <label>Raça na composição<SelectCampo aria-label="Raça na composição" value={rascunho.racaId} onValueChange={v=>alterar("racaId",v)} disabled={!catalogos}><option value="">Todas</option>{catalogos?.racas.map(r=><option key={r.id} value={r.id}>{r.nome}</option>)}</SelectCampo></label>
            <label>Origem<SelectCampo aria-label="Origem" value={rascunho.origem} onValueChange={v=>alterar("origem",v as FiltrosAvancadosAnimais["origem"])}><option value="">Todas</option><option value="NASCIDO">Nascido na fazenda</option><option value="COMPRADO">Comprado</option></SelectCampo></label>
            <label>Papel reprodutivo<SelectCampo aria-label="Papel reprodutivo" value={rascunho.papelReprodutivo} onValueChange={v=>alterar("papelReprodutivo",v as FiltrosAvancadosAnimais["papelReprodutivo"])}><option value="">Todos</option>{Object.entries(ROTULO_PAPEL_REPRODUTIVO).map(([v,r])=><option key={v} value={v}>{v==="NENHUM"?"Nenhum":r}</option>)}</SelectCampo></label>
          </div></section>
          <section><h3>Idade</h3><div className="busca-animais-filtros-grade">
            <label>Mínima, em meses<input type="number" min="0" max="600" step="1" value={rascunho.idadeMin} onChange={e=>alterar("idadeMin",e.target.value)} placeholder="Sem mínimo"/></label>
            <label>Máxima, em meses<input type="number" min="0" max="600" step="1" value={rascunho.idadeMax} onChange={e=>alterar("idadeMax",e.target.value)} placeholder="Sem máximo"/></label>
          </div></section>
          <details><summary>Baixa</summary><div className="busca-animais-filtros-grade">
            <label>Tipo de baixa<SelectCampo aria-label="Tipo de baixa" value={rascunho.tipoBaixa} onValueChange={v=>alterar("tipoBaixa",v as FiltrosAvancadosAnimais["tipoBaixa"])} disabled={situacao==="ATIVO"}><option value="">Todos</option>{Object.entries(ROTULO_TIPO_BAIXA).filter(([v])=>v!=="CADASTRO_INDEVIDO").map(([v,r])=><option key={v} value={v}>{r}</option>)}</SelectCampo></label>
            <span aria-hidden/>
            <label>Data inicial<DatePicker aria-label="Data inicial da baixa" value={rascunho.baixaDe} max={rascunho.baixaAte || undefined} onChange={v=>alterar("baixaDe",v)} disabled={situacao==="ATIVO"}/></label>
            <label>Data final<DatePicker aria-label="Data final da baixa" value={rascunho.baixaAte} min={rascunho.baixaDe || undefined} onChange={v=>alterar("baixaAte",v)} disabled={situacao==="ATIVO"}/></label>
          </div></details>
          {erro&&<p className="busca-animais-filtros-erro" role="alert">{erro}</p>}
      </form>
  </ModalTerrano>;
}

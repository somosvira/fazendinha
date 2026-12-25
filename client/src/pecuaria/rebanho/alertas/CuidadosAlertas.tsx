import { Button, TabelaFinanceira, Pill, type ColunaTabela } from "@/financeiro/financeiro-ui";
import type { GrupoAlerta } from "./api";
import { rotuloSituacao, situacoesDoGrupo } from "./consulta";
import { formatBRDateISO } from "@/lib/hoje";
import "./alertas.css";
import { iconeDoCuidado } from "@/components/iconesTabela";
export function CuidadosAlertas({grupos,onAbrir,individual=false}:{grupos:GrupoAlerta[];onAbrir:(g:GrupoAlerta)=>void;individual?:boolean}){
 const publico=(g:GrupoAlerta)=>individual?"Este animal":g.animais?`${g.animais} ${g.animais===1?"animal":"animais"}`:`${g.necessidades} cuidados`;
 const semRepeticao=(m:string)=>m.replace(/\s*[·;,.—-]*\s*Sem atendimento registrado\.?/gi,"").trim();
 const situacao=(g:GrupoAlerta)=>{const estados=Object.keys(g.situacoes);return estados.length===1&&(individual||g.situacoes[estados[0]]===(g.animais||g.necessidades))?rotuloSituacao(estados[0]):situacoesDoGrupo(g);};
 const desde=(g:GrupoAlerta)=>[g.produtoNome,g.primeiraData?`desde ${formatBRDateISO(g.primeiraData.slice(0,10))}`:""].filter(Boolean).join(" · ");
 const colunas:ColunaTabela<GrupoAlerta>[]=[
  {chave:"cuidado",titulo:"Cuidado / produto",principal:true,larguraMinima:260,celula:g=><><strong>{g.titulo}</strong>{desde(g)&&<div className="text-sm text-muted-foreground">{desde(g)}</div>}</>},
  {chave:"origem",titulo:"Origem",larguraMinima:100,celula:g=> <Pill>{g.produtor==="reproducao"?"Reprodução":"Sanidade"}</Pill>},
  ...(grupos.some(g=>semRepeticao(g.motivo))?[{chave:"programacao",titulo:"Programação / motivo",larguraMinima:220,larguraFlexivel:true,celula:(g:GrupoAlerta)=>semRepeticao(g.motivo)||"—"}]:[]),
  {chave:"publico",titulo:"Público",larguraMinima:100,celula:publico},
  {chave:"situacao",titulo:"Situação",larguraMinima:150,celula:situacao},
  {chave:"acoes",titulo:"Ações",larguraMinima:130,alinhamento:"direita",acoes:true,celula:g=><Button secondary onClick={()=>onAbrir(g)}>{individual?"Ver cuidado":"Ver animais"}</Button>},
 ];
 return <TabelaFinanceira iconeDe={g=>iconeDoCuidado(g.produtor,g.tipo)} colunas={colunas} onAbrir={onAbrir} itens={grupos} chaveDe={g=>g.chave} rotulo="Cuidados agrupados"/>;
}

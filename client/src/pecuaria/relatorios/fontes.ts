import { descreverColunasCompostas } from "./dadosCompostos";
import type{ConfigFiltrosRelatorio}from'./filtros-templates';
import{reqV4,obterReproducao}from'../rebanho/reproducao/api';
import{consultarIndicadores}from'../rebanho/reproducao/indicadores-api';
import{listarPropriedades}from'../../api/propriedades';
import type{LinhaRelatorio}from'./catalogo';
import{formatBRDateISO}from'../../lib/hoje';
import{ehFonteAcompanhamento,prepararAcompanhamento,type MedidaRelatorio,type FonteAcompanhamento}from'./acompanhamento';
import{ehFonteOperacional,type FonteCatalogoId}from'./catalogo-operacional';
export type ConsultaPersonalizavel = {
  inicio:string;
  fim:string;
  campos:string[];
  filtros:ConfigFiltrosRelatorio;
  busca:string;
  animalId?:string;
  loteId?:string;
};
type FonteConsulta=FonteCatalogoId|FonteAcompanhamento;
const rotulos:Record<string,string>={IA:'Inseminação artificial',TE:'Transferência de embrião',COBERTURA:'Cobertura',VALIDO:'Válida',ANULADO:'Anulada',NASCIMENTO:'Nascimento',ABORTO:'Aborto',NORMAL:'Normal',DISTOCICO:'Distócico',EUTOCICO:'Eutócico',CESAREA:'Cesárea',ASSISTIDO:'Assistido'};
export const rotuloRelatorio=(v:string|null|undefined)=>v?rotulos[v]??v.replaceAll('_',' ').toLocaleLowerCase('pt-BR'):null;
export type ResultadoConsulta={escopoConsolidado?:boolean;linhas:LinhaRelatorio[];total:number;pagina:number;porPagina:number;paginado:boolean;consultadoEm:string;resumo?:MedidaRelatorio[];resumoEscopo?:'POPULACAO';avisos?:string[]};
type OpcoesAcompanhamento=ConfigFiltrosRelatorio&{animalId?:string};
// Apenas as consultas locais de acompanhamento e tentativas chegam aqui.
// O resumo de população é por sítio e não deve ser somado.
async function consultarFonteConsolidada(fonte:FonteConsulta,inicio:string,fim:string,pagina:number,opcoes:OpcoesAcompanhamento,porPagina:number):Promise<ResultadoConsulta>{
 const consultadoEm=new Date().toISOString();
 const sitios=(await listarPropriedades()).filter(p=>p.ativo!==false).sort((a,b)=>a.ordem-b.ordem||a.nome.localeCompare(b.nome,'pt-BR'));
 const resultados=await Promise.all(sitios.map(s=>consultarFonte(fonte,s.id,inicio,fim,1,opcoes,porPagina)));
 const linhas=resultados.flatMap((r,i)=>{const nome=sitios[i].apelido||sitios[i].nome;return r.linhas.map(l=>({...l,id:`${sitios[i].id}:${String(l.id)}`,sitioConsulta:nome}))});
 const avisos=resultados.flatMap((r,i)=>(r.avisos??[]).map(a=>`${sitios[i].apelido||sitios[i].nome}: ${a}`));
 return {escopoConsolidado:true,pagina,porPagina,paginado:false,consultadoEm,linhas,total:linhas.length,...(avisos.length?{avisos}:{})};
}
export async function consultarFonte(fonte:FonteConsulta,propriedadeId:number|null,inicio:string,fim:string,pagina=1,opcoes:OpcoesAcompanhamento={},porPagina=12):Promise<ResultadoConsulta>{
 const base={pagina,porPagina,paginado:false,consultadoEm:new Date().toISOString()};
 if(ehFonteOperacional(fonte)||opcoes.filtros!==undefined||opcoes.tiposTentativa||opcoes.papeis||opcoes.corte||opcoes.loteId||opcoes.deslocamentoTeDias!==undefined||opcoes.concepcaoEstimada!==undefined){const params=new URLSearchParams({fonte,...(propriedadeId!=null?{propriedadeId:String(propriedadeId)}:{}),inicio,fim,pagina:String(pagina),porPagina:String(porPagina)});if(opcoes.animalId)params.set('animalId',opcoes.animalId);if(opcoes.loteId)params.set('loteId',opcoes.loteId);if(opcoes.filtros!==undefined)params.set('filtros',JSON.stringify(opcoes.filtros));for(const campo of ['corte','tiposTentativa','papeis','deslocamentoTeDias','concepcaoEstimada','janelaPerdaDias','iepModo'] as const){const v=opcoes[campo];if(v!==undefined)params.set(campo,Array.isArray(v)?v.join(','):String(v))}const r=await reqV4<ResultadoConsulta&{propriedadeId:number|null}>(`/relatorios/consulta?${params}`,undefined,'GET',propriedadeId??undefined);if(r.propriedadeId!==propriedadeId)throw Error('O resultado não pertence ao sítio da consulta.');return fonte === "protocolos" || fonte === "gestacoes" ? { ...r, linhas: r.linhas.map(descreverColunasCompostas) } : r;}
 if(propriedadeId==null)return consultarFonteConsolidada(fonte,inicio,fim,pagina,opcoes,porPagina);
 if(ehFonteAcompanhamento(fonte)){const s=await consultarIndicadores({propriedadeId,inicio,fim,corte:fim,deslocamentoTeDias:7,...opcoes});if(s.filtros.propriedadeId!==propriedadeId)throw Error('O resultado não pertence ao sítio da consulta.');const leitura=prepararAcompanhamento(fonte,s.acompanhamento);return {...base,...leitura,resumoEscopo:'POPULACAO',total:leitura.linhas.length};}
 const p=await obterReproducao(undefined,propriedadeId);const linhas=p.tentativas.filter(t=>t.data.slice(0,10)>=inicio&&t.data.slice(0,10)<=fim).sort((a,b)=>b.data.localeCompare(a.data)).map(t=>{const a=p.animais.find(a=>a.animalId===t.animalId);return {id:t.id,animal:a?`${a.brinco}${a.nome?` · ${a.nome}`:''}`:t.animalId,data:formatBRDateISO(t.data.slice(0,10)),tipo:rotuloRelatorio(t.tipo),situacao:rotuloRelatorio(t.status),ciclo:t.ciclo??null,ordem:t.ordem??null,origem:rotuloRelatorio(t.origem),responsavel:t.responsavel??null,observacao:t.observacao??null}});return {...base,linhas,total:linhas.length};
}

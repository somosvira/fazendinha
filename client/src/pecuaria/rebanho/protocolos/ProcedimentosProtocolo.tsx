import { AjudaCampo } from "../../../components/Dica";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "../../../components/ui/table";
import { useEffect, useState } from "react";
import { LinkInterno } from "../../../components/LinkInterno";
import { linkOperacaoFinanceira } from "../../../financeiro/navegacao";
import { Button, ErrorBox, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { SecaoRecolhivel } from "../components/SecaoRecolhivel";
import { Paginacao } from "../ui";
import { caminhoContexto, consultaProtocolo, reqProtocolo, type ContextoProtocolo } from "./api";
import { horarioIatf } from "../reproducao/CampoDataIatf";
import { DetalheManejoProtocolar } from "./DetalheManejoProtocolar";
import { Empty } from "@/financeiro/financeiro-ui";
type Componente = {chave:string;natureza:string;valor:string|null;estado:string;origemId:string|null};
type Procedimento = { chave: string; fonteId: string; tipoFonte: string; animalId: string | null; data: string; descricao: string; situacao?:string; componentesPendentes?:number; valor: string | null; componentes?:Componente[] };
type Referencia = {descricao?:string;animal?:{id:string;brinco:string;nome:string|null}|null;tarefaId:string;participacaoId:string;natureza:string;origem:string;data:string|null;unidade:string;valorUnitario:string|null;quantidade:string|null;valor:string|null};
type ProdutoUtilizado = { id:string; produto:string; unidade:string|null; quantidade:string|null; animais:number; atendimentos:number; custo:string|null; parcial:boolean };
type Dados = { produtosUtilizados?: {itens:ProdutoUtilizado[];total:number;pagina:number;porPagina:number}; itens: Procedimento[]; total: number; pagina: number; porPagina: number; resumo: { situacao: string; totalConhecido: string | null; componentesPendentes: number; limitacoes: string[] }; estimativa: { situacao: string; total: string | null; totalConhecido?: string | null; referencia?: string; escopo?:{participacoes:number;animais:number;acoes:number};referencias?:{itens:Referencia[];total:number;pagina:number;porPagina:number} } };
const dinheiro = (v: string | null) => v == null ? "Não apurado" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function linkFatoProcedimento(p:Pick<Procedimento,"tipoFonte"|"fonteId"|"animalId">,propriedadeId?:number) {
  if(p.tipoFonte === "MANEJO") return `/pecuaria/rebanho/animais/${encodeURIComponent(p.animalId??"")}`;
  if(p.tipoFonte === "TENTATIVA") return `/pecuaria/reproducao?animalId=${encodeURIComponent(p.animalId??"")}&fatoId=${encodeURIComponent(p.fonteId)}&sitio=${propriedadeId??""}`;
  return `/pecuaria/sanidade?detalheTipo=${p.tipoFonte === "APLICACAO" ? "aplicacao" : p.tipoFonte === "EXAME" ? "exame" : "execucao"}&detalheId=${encodeURIComponent(p.fonteId)}&propriedadeId=${propriedadeId??""}`;
}
export function ProcedimentosProtocolo({ contexto, propriedadeId, revisao }: { contexto: ContextoProtocolo; propriedadeId?: number; revisao: number }) {
  const [referenciasAbertas,setReferenciasAbertas] = useState(false);
  const [produtosPagina,setProdutosPagina] = useState(1);
  const [detalhes, setDetalhes] = useState(false);
  const [dados, setDados] = useState<Dados | null>(null), [pagina, setPagina] = useState(1), [referenciasPagina,setReferenciasPagina]=useState(1),[expandido,setExpandido]=useState<string|null>(null);
  const [erro, setErro] = useState<string | null>(null), [tentativa, setTentativa] = useState(0);
  const id = contexto.programacaoId ?? contexto.participacaoId;
  useEffect(()=>{setPagina(1);setReferenciasPagina(1);setProdutosPagina(1);setExpandido(null);},[id,propriedadeId]);
  useEffect(() => { let vivo = true; setDados(null); setErro(null); reqProtocolo<Dados>(`${caminhoContexto(contexto)}/procedimentos${consultaProtocolo({ pagina,referenciasPagina,produtosPagina })}`, propriedadeId).then(d => { if (vivo) setDados(d); }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, [id, propriedadeId, pagina,referenciasPagina,produtosPagina, revisao, tentativa]);
  const oculto=dados?.resumo.situacao === "OCULTO";
  return <SecaoRecolhivel className="protocolo-procedimentos" titulo="Custos por etapa" resumo="Participantes e valores conhecidos de todo o protocolo" abertaInicial>
    {erro && <><ErrorBox erro={erro} /><Button secondary onClick={() => setTentativa(v => v + 1)}>Tentar novamente</Button></>}
    {!dados && !erro && <p role="status">Consultando procedimentos e custos…</p>}
    {dados && <div className="grid gap-4">
      <div className="protocolo-custos-resumo"><div><span>Custo previsto </span><strong>{oculto ? "Valores ocultos" : dinheiro(dados.estimativa.total ?? dados.estimativa.totalConhecido ?? null)}</strong>{dados.estimativa.situacao === "PARCIAL" && <span className="text-sm">Parcial</span>}</div><div><span>Custo realizado <AjudaCampo rotulo="Como o custo realizado é calculado" texto={<>Custos atribuídos aos atendimentos registrados. Inclui consumo mantido após anulação; não inclui material devolvido.{dados.resumo.limitacoes.map((l,i)=><p key={i}>{l}</p>)}</>}/></span><strong>{oculto ? "Valores ocultos" : dinheiro(dados.resumo.totalConhecido)}</strong>{dados.resumo.componentesPendentes > 0 && <span className="text-sm">Parcial · {dados.resumo.componentesPendentes} não apurados</span>}</div></div>
      <CustosEtapas contexto={contexto} propriedadeId={propriedadeId} revisao={revisao} /><Button secondary aria-expanded={detalhes} onClick={() => setDetalhes(v => !v)}>{detalhes ? "Ocultar registros individuais" : "Consultar registros individuais e composição"}</Button>{detalhes && <><h3 className="font-semibold">Procedimentos realizados</h3><div className="protocolo-tabela-padrao"><TabelaFinanceira compacta rotulo="Procedimentos deste protocolo" itens={dados.itens} chaveDe={p => p.chave}
        detalhe={{ conteudo: p => <div className="grid gap-3 p-3">{p.tipoFonte==="MANEJO"&&propriedadeId!=null?<DetalheManejoProtocolar id={p.fonteId} propriedadeId={propriedadeId} podeLancar={false} onSalvo={()=>setTentativa(v=>v+1)}/>:<LinkInterno aparencia="botao-secundario" area="pecuaria" href={linkFatoProcedimento(p,propriedadeId)}>Ver fato de origem</LinkInterno>}
      {(p.componentes??[]).map(c=><p key={c.chave}>{c.natureza==="MATERIAL"?"Material":"Serviço/procedimento"}: {oculto?"Valores ocultos":c.valor!=null?dinheiro(c.valor):c.estado==="NAO_APLICAVEL"?"Não aplicável":c.estado==="INCLUIDO_PACOTE"?"Incluído no pacote":"Não apurado"} {c.origemId&&!oculto&&<LinkInterno aparencia="botao-secundario" area={c.natureza==="SERVICO"?"financeiro":"estoque"} href={c.natureza==="SERVICO"?linkOperacaoFinanceira(c.origemId):`/estoque?movimentoId=${encodeURIComponent(c.origemId)}&propriedadeId=${propriedadeId??""}`}>{c.natureza==="SERVICO"?"Ver serviço":"Ver movimento"}</LinkInterno>}</p>)}</div>, aberto: p => expandido === p.chave, onAlternar: p => setExpandido(v => v === p.chave ? null : p.chave), rotulo: () => "Ver composição e origem" }}
        colunas={[
        { chave: "data", titulo: "Data", resumo: true, celula: p => horarioIatf(p.data, "DIA") },
        { chave: "procedimento", titulo: "Procedimento", principal: true, celula: p => p.descricao },
        { chave: "animal", titulo: "Animal", celula: p => p.animalId ? <a href={`/pecuaria/rebanho/animais/${encodeURIComponent(p.animalId)}`}>Ver animal</a> : "Coletivo" },
        { chave: "custo", titulo: "Custo real", alinhamento: "direita", celula: p => <>{oculto ? "Valores ocultos" : dinheiro(p.valor)}{!!p.componentesPendentes&&<p className="text-sm">Parcial · {p.componentesPendentes} pendentes</p>}</> },
      ]} /></div>
      {!dados.total && <Empty>Nenhum procedimento atribuído a este protocolo.</Empty>}<Paginacao paginaAtual={dados.pagina} totalPaginas={Math.max(1, Math.ceil(dados.total / dados.porPagina))} totalItens={dados.total} itensPorPagina={dados.porPagina} onPaginaChange={p=>{setPagina(p);setExpandido(null);}} rotulo="procedimentos" idSelect="protocolo-pagina-procedimentos" /></>}
      <h3 className="font-semibold">Produtos utilizados</h3>
      <div className="protocolo-tabela-padrao"><TabelaFinanceira compacta rotulo="Produtos utilizados" itens={(dados.produtosUtilizados?.itens??[])} chaveDe={(p) => p.id} colunas={[
  { chave: "produto", titulo: "Produto", principal: true, celula: (p) => <>{p.produto}</> },
  { chave: "quantidadeapl", titulo: "Quantidade aplicada", alinhamento: "direita", celula: (p) => <>{p.quantidade == null ? "Não informada" : `${Number(p.quantidade).toLocaleString("pt-BR")} ${p.unidade ?? ""}`}</> },
  { chave: "animais", titulo: "Animais", celula: (p) => <>{p.animais}</> },
  { chave: "atendimentos", titulo: "Atendimentos", celula: (p) => <>{p.atendimentos}</> },
  { chave: "custodomater", titulo: "Custo do material", celula: (p) => <>{oculto ? "Valores ocultos" : dinheiro(p.custo)}{p.parcial && <span className="block">Parcial</span>}</> },
]} /></div>
      {!dados.produtosUtilizados?.total && <Empty>Nenhum produto registrado nos atendimentos.</Empty>}
      {(dados.produtosUtilizados?.total??0)>10 && <Paginacao paginaAtual={dados.produtosUtilizados!.pagina} totalPaginas={Math.ceil(dados.produtosUtilizados!.total/10)} totalItens={dados.produtosUtilizados!.total} itensPorPagina={10} onPaginaChange={setProdutosPagina} rotulo="produtos" idSelect="produtos-utilizados-pagina"/>}
      {dados.estimativa.referencias&&!oculto&&<><Button secondary aria-expanded={referenciasAbertas} onClick={()=>setReferenciasAbertas(v=>!v)}>Referências do custo previsto</Button>{referenciasAbertas && <><div className="protocolo-tabela-padrao"><TabelaFinanceira compacta rotulo="Referências da estimativa" itens={dados.estimativa.referencias.itens.map((r, i) => ({ r, i }))} chaveDe={({ r, i }) => `${r.tarefaId}:${r.natureza}:${i}`} colunas={[
  { chave: "componente", titulo: "Componente", principal: true, celula: ({ r }) => <>{r.natureza==="MATERIAL"?"Material":"Serviço"}<p className="text-sm">{r.descricao??"Ação planejada"}{r.animal&&<> · <a href={`/pecuaria/rebanho/animais/${encodeURIComponent(r.animal.id)}`}>{r.animal.brinco}{r.animal.nome?` · ${r.animal.nome}`:""}</a></>}</p></> },
  { chave: "origemedata", titulo: "Origem e data", celula: ({ r }) => <>{r.origem}<p>{r.data ? `${r.origem === "Saldo valorizado atual do sítio" ? "Consultado em " : "Referência de "}${r.data.slice(0,10).split("-").reverse().join("/")}` : "Data de referência não informada"}</p></> },
  { chave: "preoequanti", titulo: "Preço e quantidade", celula: ({ r }) => <>{dinheiro(r.valorUnitario)} / {r.unidade} × {r.quantidade??"Não informada"}</> },
  { chave: "custoprevisto", titulo: "Custo previsto", alinhamento: "direita", celula: ({ r }) => <>{dinheiro(r.valor)}</> },
]} /></div><Paginacao paginaAtual={dados.estimativa.referencias.pagina} totalPaginas={Math.max(1,Math.ceil(dados.estimativa.referencias.total/10))} totalItens={dados.estimativa.referencias.total} itensPorPagina={10} onPaginaChange={setReferenciasPagina} rotulo="referências" idSelect="protocolo-referencias-custos"/></>}</>}
    </div>}
  </SecaoRecolhivel>;
}

type CustoEtapa = { id: string; nome: string; participantes: number; atendidos: number; procedimentos: number; totalConhecido: string | null; situacao: string; componentesPendentes: number };
function CustosEtapas({ contexto, propriedadeId, revisao }: { contexto: ContextoProtocolo; propriedadeId?: number; revisao: number }) {
  const [pagina, setPagina] = useState(1), [dados, setDados] = useState<{ itens: CustoEtapa[]; total: number; pagina: number; porPagina: number } | null>(null), [erro, setErro] = useState<string | null>(null), [tentativa, setTentativa] = useState(0);
  const id = contexto.programacaoId ?? contexto.participacaoId;
  useEffect(() => { let vivo = true; setDados(null); setErro(null); reqProtocolo<{ itens: CustoEtapa[]; total: number; pagina: number; porPagina: number }>(`${caminhoContexto(contexto)}/custos-etapas${consultaProtocolo({ pagina })}`, propriedadeId).then(d => { if (vivo) setDados(d); }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, [id, propriedadeId, pagina, revisao, tentativa]);
  if (erro) return <div><ErrorBox erro={erro} /><Button secondary onClick={() => setTentativa(v => v + 1)}>Recarregar custos por etapa</Button></div>;
  if (!dados) return <p role="status">Consultando custos por etapa…</p>;
  return <><div className="protocolo-tabela-padrao"><TabelaFinanceira compacta rotulo="Custos por etapa" itens={dados.itens} chaveDe={(e) => e.id} colunas={[
  { chave: "etapa", titulo: "Etapa", principal: true, celula: (e) => <>{e.nome}</> },
  { chave: "animaispartic", titulo: "Animais participantes", alinhamento: "direita", celula: (e) => <>{e.participantes}</> },
  { chave: "atendidos", titulo: "Atendidos", alinhamento: "direita", celula: (e) => <>{e.atendidos}</> },
  { chave: "custoconhecid", titulo: "Custo conhecido", alinhamento: "direita", celula: (e) => <>{e.situacao === "OCULTO" ? "Valores ocultos" : dinheiro(e.totalConhecido)}{e.situacao !== "OCULTO" && e.componentesPendentes > 0 && <span className="block text-sm">Parcial · {e.componentesPendentes} componentes não apurados</span>}</> },
]} /></div>{!dados.total && <Empty>Nenhuma etapa com procedimentos neste protocolo.</Empty>}<Paginacao paginaAtual={dados.pagina} totalPaginas={Math.max(1, Math.ceil(dados.total / dados.porPagina))} totalItens={dados.total} itensPorPagina={dados.porPagina} onPaginaChange={setPagina} rotulo="etapas" idSelect="custos-etapas-pagina" /></>;
}

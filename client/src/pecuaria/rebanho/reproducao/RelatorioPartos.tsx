import { descreverDados } from "../../relatorios/dadosCompostos";
import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import {BarraRelatorio,AcoesRelatorio} from "../../relatorios/ConsultaRelatorioUI";
import { CalendarDays } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import {DatePicker} from "@/components/DatePicker";
import { PartosVisual } from "../../relatorios/PartosVisual";
import { Badge } from "@/components/ui/badge";
import { History, Download, Archive } from "lucide-react";
import { formatBRDateISO } from "@/lib/hoje";
import { AjudaCampo } from "../../../components/Dica";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../components/ui/button";
import { TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { reqV4 } from "./api";
import { periodoPadrao } from "./periodo-consulta";
import { registro, textoPreservado } from "./folha-regras";
import { Empty } from "@/financeiro/financeiro-ui";
import { EsqueletoTabela } from "../../../components/Esqueleto";

export type CriaRelatorio = {
  id: string; animalId: string | null; ordem: number; sexo: string; viva: boolean;
  filiacaoSnapshot: unknown;
  pesos: Array<{ id: string; data: string; pesoKg: string }>;
  colostro: Array<{
    id: string; data: string; ocorridoEm: string | null; horarioEstimado: boolean;
    quantidadeLitros: string | null; unidadeInformada: string | null;
    metodoQualidade: string | null; qualidadeBrix: string | null; qualidadeClassificacao: string | null;
    tipo: string | null; forma: string | null; responsavel: string | null; observacao: string | null;
  }>;
};
export type PartoRelatorio = {
  id: string; versao: number; matriz: { id: string; brinco: string; nome: string | null };
  data: string; ocorridoEm: string | null; horarioEstimado: boolean;
  desfecho: string | null; tipo: string; induzido: boolean | null;
  dificuldade: boolean | null; assistenciaDescricao: string | null; retencaoPlacenta: boolean | null; grauRetencaoPlacenta?: number | null;
  responsavel: string | null; observacao: string | null;
  lancador: { id: number; nome: string | null } | null; criadoEm: string;
  ocorrenciasRetencaoPlacenta: Array<{ id: string; inicio: string; fim: string | null }>;
  pesosMatriz: Array<{ id: string; data: string; pesoKg: string }>;
  escoresMatriz: Array<{ id: string; data: string; responsavel: string | null; resultados: Array<{ campo: string; valor: unknown }> }>;
  crias: CriaRelatorio[];
};
export type SnapshotRelatorioPartos = {
  versao: number; emitidoEm: string; propriedadeId: number | null; escopoConsolidado?: boolean;
  periodo: { inicio: string; fim: string }; totalPartos: number; partos: (PartoRelatorio & { propriedadeId?: number; sitio?: string })[];
};
export function linhasCriasPartos(snapshot: SnapshotRelatorioPartos) {
  return snapshot.partos.flatMap<{ parto: PartoRelatorio; cria: CriaRelatorio | null; contarParto: number }>(parto => parto.crias.length
    ? parto.crias.map((cria, i) => ({ parto, cria, contarParto: i === 0 ? 1 : 0 }))
    : [{ parto, cria: null, contarParto: 1 }]);
}
export function horarioRelatorio(data: string, instante: string | null, estimado: boolean): string {
  return `${data} · ${instante ? `${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(instante))} (${estimado ? "estimado" : "informado"}; São Paulo)` : "horário não informado"}`;
}
function rp(valor: boolean | null) { return valor === null ? "Não informado" : valor ? "Sim" : "Não"; }
function pesos(itens: Array<{ data: string; pesoKg: string }>) {
  return itens.length ? itens.map(p => `${p.data}: ${p.pesoKg} kg`).join("; ") : "Não informado";
}
export function csvRelatorioPartos(snapshot: SnapshotRelatorioPartos): string {
  const escape = (v: unknown) => `"${typeof v === "string" && /^\s*[=+@-]/.test(v) ? "'" : ""}${String(v ?? "").replaceAll('"', '""')}"`;
  const linhas: unknown[][] = [["Emissão", "Versão relatório", "Sítio", "Início inclusivo", "Fim inclusivo", "Total partos", "ID parto", "Versão parto", "Contagem parto", "Matriz", "Data/hora", "Desfecho", "Tipo", "Induzido", "Dificuldade", "Assistência", "RP", "Grau de RP", "Responsável parto", "Lançador", "Observação parto", "Pesos matriz datados", "Escore de condição corporal (ECC) da matriz datado/escala", "ID cria", "Ordem cria", "Identificação preservada cria", "Sexo", "Viva", "Peso informado no nascimento", "Pesos cria datados", "Colostro por evento"]];
  for (const { parto: p, cria: c, contarParto } of linhasCriasPartos(snapshot)) linhas.push([
    snapshot.emitidoEm, snapshot.versao, snapshot.propriedadeId, snapshot.periodo.inicio, snapshot.periodo.fim, snapshot.totalPartos,
    p.id, p.versao, contarParto, `${p.matriz.brinco} ${p.matriz.nome ?? ""}`, horarioRelatorio(p.data, p.ocorridoEm, p.horarioEstimado),
    p.desfecho, p.tipo, textoPreservado(p.induzido), textoPreservado(p.dificuldade), p.assistenciaDescricao, rp(p.retencaoPlacenta), p.grauRetencaoPlacenta ?? null, p.responsavel,
    p.lancador?.nome ?? p.lancador?.id, textoIdeagri(p.observacao), pesos(p.pesosMatriz), descreverDados(p.escoresMatriz),
    c?.id, c?.ordem, c ? descreverDados(c.filiacaoSnapshot) : "Sem cria registrada", c?.sexo, c ? textoPreservado(c.viva) : "", c ? textoPreservado(registro(c.filiacaoSnapshot).pesoKg) : "", c ? pesos(c.pesos) : "", c ? descreverDados(c.colostro) : "",
  ]);
  return "\uFEFF" + linhas.map(l => l.map(escape).join(";")).join("\r\n");
}
function exportar(snapshot: SnapshotRelatorioPartos) {
  const url = URL.createObjectURL(new Blob([csvRelatorioPartos(snapshot)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `partos-${snapshot.periodo.inicio}-${snapshot.periodo.fim}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
export function RelatorioPartos({ propriedadeId, podeLancar, podeExportar = false }: { propriedadeId: number; podeLancar: boolean; podeExportar?: boolean }) {
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const [inicio, setInicio] = useState(() => periodoPadrao("partos").inicio);
  const [fim, setFim] = useState(() => periodoPadrao("partos").fim);
  const [snapshot, setSnapshot] = useState<SnapshotRelatorioPartos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [emissoes, setEmissoes] = useState<Array<{ id: string; criadoEm: string; versao?: number }>>([]);
  const [emissaoId, setEmissaoId] = useState<string | null>(null);
  const propriedadeAtual = useRef(propriedadeId);
  propriedadeAtual.current = propriedadeId;
  const consultaAtual = useRef(0);
  const ultimaOperacao = useRef<(() => void) | null>(null);
  const requisicao = useRef<{ assinatura: string; chave: string } | null>(null);
  useEffect(() => {
    let ativo = true;
    consultaAtual.current++;
    setErro("");
    setEmissoes([]);
    setEmissaoId(null);
    setSnapshot(null);
    setOcupado(false);
    requisicao.current = null;
    void reqV4<Array<{ id: string; criadoEm: string; versao?: number }>>(
      `/reproducao/relatorios/emissoes?tipo=PARTOS&propriedadeId=${propriedadeId}`, undefined, "GET", propriedadeId,
    ).then(lista => { if (ativo) setEmissoes(lista); })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível consultar as emissões"); });
    return () => { ativo = false; consultaAtual.current++; };
  }, [propriedadeId]);
  const visivel = snapshot?.propriedadeId === propriedadeId ? snapshot : null;
  const periodoAlterado = !!visivel && (inicio !== visivel.periodo.inicio || fim !== visivel.periodo.fim);
  async function consultar() {
    ultimaOperacao.current = () => { void consultar(); };
    const sequencia = ++consultaAtual.current;
    setOcupado(true);
    setErro("");
    try {
      const filtros = new URLSearchParams({ propriedadeId: String(propriedadeId), inicio, fim });
      const resultado = await reqV4<SnapshotRelatorioPartos>(`/reproducao/relatorios/partos?${filtros}`, undefined, "GET", propriedadeId);
      if (consultaAtual.current !== sequencia || propriedadeAtual.current !== propriedadeId) return;
      setSnapshot(resultado);
      setEmissaoId(null);
    } catch (e) {
      if (consultaAtual.current === sequencia) setErro(e instanceof Error ? e.message : "Não foi possível consultar os partos");
    } finally { if (consultaAtual.current === sequencia) setOcupado(false); }
  }
  async function salvarEmissao() {
    if (!podeLancar || !visivel) return;
    ultimaOperacao.current = () => { void salvarEmissao(); };
    const sequencia = ++consultaAtual.current;
    setOcupado(true);
    setErro("");
    try {
      const filtros = visivel.periodo;
      const assinatura = JSON.stringify({ propriedadeId, ...filtros });
      if (requisicao.current?.assinatura !== assinatura) requisicao.current = { assinatura, chave: crypto.randomUUID() };
      const emissao = await reqV4<{ id: string; criadoEm: string; versao?: number; snapshot: SnapshotRelatorioPartos }>(
        "/reproducao/relatorios/emissoes", { chave: requisicao.current.chave, propriedadeId, tipo: "PARTOS", filtros }, "POST", propriedadeId,
      );
      if (consultaAtual.current !== sequencia || propriedadeAtual.current !== propriedadeId) return;
      setSnapshot(emissao.snapshot);
      setEmissaoId(emissao.id);
      setEmissoes(anteriores => [emissao, ...anteriores.filter(e => e.id !== emissao.id)]);
      requisicao.current = null;
    } catch (e) {
      if (consultaAtual.current === sequencia) setErro(e instanceof Error ? e.message : "Não foi possível salvar a emissão");
    } finally { if (consultaAtual.current === sequencia) setOcupado(false); }
  }
  async function abrir(id: string) {
    ultimaOperacao.current = () => { void abrir(id); };
    const sequencia = ++consultaAtual.current;
    setOcupado(true);
    setErro("");
    try {
      const emissao = await reqV4<{ id: string; snapshot: SnapshotRelatorioPartos }>(
        `/reproducao/relatorios/emissoes/${id}?propriedadeId=${propriedadeId}`, undefined, "GET", propriedadeId,
      );
      if (consultaAtual.current !== sequencia || propriedadeAtual.current !== propriedadeId) return;
      setSnapshot(emissao.snapshot);
      setInicio(emissao.snapshot.periodo.inicio);
      setFim(emissao.snapshot.periodo.fim);
      setEmissaoId(emissao.id);
    } catch (e) {
      if (consultaAtual.current === sequencia) setErro(e instanceof Error ? e.message : "Não foi possível abrir a emissão");
    } finally { if (consultaAtual.current === sequencia) setOcupado(false); }
  }
  useEffect(() => { void consultar(); }, [propriedadeId]);
  const periodoVisivel = `${formatBRDateISO(visivel?.periodo.inicio ?? inicio)} a ${formatBRDateISO(visivel?.periodo.fim ?? fim)}`;
  return <div className="rel-partos">
    <BarraRelatorio acoes={<AcoesRelatorio somenteEmissoes={!podeExportar} imprimir={podeExportar?()=>window.print():undefined} rotuloImprimir="Imprimir ficha" impressaoDesabilitada={!visivel} acoes={[
      ...(podeExportar?[{rotulo:'Exportar CSV',executar:()=>{if(visivel)exportar(visivel)},desabilitado:!visivel,icone:<Download size={16}/>}]:[]),
      ...(podeLancar&&!emissaoId?[{rotulo:'Preservar emissão',executar:()=>{void salvarEmissao()},desabilitado:ocupado||!visivel,icone:<Archive size={16}/>}]:[]),
      {rotulo:'Emissões anteriores',executar:()=>setHistoricoAberto(true),icone:<History size={16}/>},
      ...(emissaoId?[{rotulo:'Voltar à consulta atual',executar:()=>{void consultar()},desabilitado:ocupado}]:[]),
    ]}/>}><Button className="rel-periodo-botao" variant="outline" aria-haspopup="dialog" aria-label={`Período e filtros: ${periodoVisivel}`} onClick={()=>setFiltrosAbertos(true)}><CalendarDays size={18} aria-hidden/>{periodoVisivel}</Button>{emissaoId&&<Badge variant="outline">Emissão preservada</Badge>}</BarraRelatorio>
    {erro && <div role="alert" className="rel-erro print:hidden">{erro}<Button variant="outline" onClick={() => ultimaOperacao.current?.()}>Tentar novamente</Button></div>}
    {ocupado && !visivel && <EsqueletoTabela label="Carregando ficha de partos" className="p-5 print:hidden"/>}
    {visivel && <><section className="rel-superficie print:hidden"><header className="rel-resultado-topo"><h2>Partos e acompanhamento</h2></header><PartosVisual key={`${visivel.emitidoEm}:${emissaoId??'atual'}`} snapshot={visivel}/></section>{podeExportar&&<div className="hidden print:block"><FolhaRelatorioPartos snapshot={visivel}/></div>}</>}
    <ModalTerrano aberto={filtrosAbertos} titulo="Período da ficha de partos" icone={CalendarDays} largura="compacta" className="rel-detalhe-dialog" onFechar={() => setFiltrosAbertos(false)}><form className="rel-form" onSubmit={e => {e.preventDefault();setFiltrosAbertos(false);void consultar();}}><label>Início (inclusive)<DatePicker  required max={fim} value={inicio} onChange={setInicio}/></label><label>Fim (inclusive)<DatePicker  required min={inicio} value={fim} onChange={setFim}/></label><Button disabled={ocupado}>Consultar ficha de partos</Button></form></ModalTerrano>
    <ModalTerrano aberto={historicoAberto} titulo="Emissões anteriores de partos" icone={History} className="rel-detalhe-dialog" onFechar={() => setHistoricoAberto(false)}><div className="rel-emissoes">{emissoes.length ? emissoes.map(e => <Button variant="outline" key={e.id} disabled={ocupado} onClick={() => {setHistoricoAberto(false);void abrir(e.id);}}><History size={18}/><span><strong>Partos e pós-parto · Sítio {propriedadeId}</strong><small>Emitido em {new Date(e.criadoEm).toLocaleString("pt-BR")}</small></span></Button>) : <Empty>Nenhuma emissão preservada neste sítio.</Empty>}</div></ModalTerrano>
  </div>;
}

export function FolhaRelatorioPartos({ snapshot, operacional = false }: { snapshot: SnapshotRelatorioPartos; operacional?: boolean }) {
  return <article className="space-y-5 text-sm print:text-sm">
    <header>
      <h2 className="text-lg font-semibold">Ficha de partos e pós-parto <AjudaCampo rotulo="Ajuda sobre a ficha de partos" texto="RP: retenção de placenta. Um parto pode ter várias crias."/></h2>
      <p>Sítio {snapshot.propriedadeId} · {snapshot.periodo.inicio} a {snapshot.periodo.fim} (ambas inclusive) · {snapshot.totalPartos} partos</p>
      {!operacional && <p>Emissão: {snapshot.emitidoEm} · Versão do relatório: {snapshot.versao} · Ordem: data e ID do parto crescentes.</p>}

    </header>
    {snapshot.partos.length === 0 && <Empty>Nenhum parto válido neste período.</Empty>}
    {snapshot.partos.map(p => <section key={p.id} className="rounded-md border p-3 print:rounded-none">
      <h3 className="font-semibold">Matriz {p.matriz.brinco} {p.matriz.nome} · {horarioRelatorio(p.data, p.ocorridoEm, p.horarioEstimado)}</h3>
      <p>Parto {p.id} · Versão {p.versao} · Desfecho: {p.desfecho ?? "Não informado"} · Tipo registrado: {p.tipo}</p>
      <p>Induzido: {textoPreservado(p.induzido)} · Dificuldade: {textoPreservado(p.dificuldade)} · Assistência: {p.assistenciaDescricao ?? "Não informada"}</p>
      <p>RP: {rp(p.retencaoPlacenta)}{p.grauRetencaoPlacenta != null ? ` · Grau: ${p.grauRetencaoPlacenta}` : ""} · Acompanhamentos vinculados: {p.ocorrenciasRetencaoPlacenta.length ? p.ocorrenciasRetencaoPlacenta.map(o => `${o.inicio.slice(0, 10)} a ${o.fim?.slice(0, 10) ?? "em aberto"}`).join("; ") : "Nenhum"}</p>
      <p>Responsável pelo parto: {p.responsavel ?? "Não informado"} · Lançador: {p.lancador?.nome ?? p.lancador?.id ?? "Não informado"} · Registro: {p.criadoEm}</p>
      <p>Observações: {textoIdeagri(p.observacao) ?? "—"}</p>
      <p>Pesagens da matriz: {pesos(p.pesosMatriz)}</p>
      <p>Escore de condição corporal (ECC) da matriz: {p.escoresMatriz.length ? p.escoresMatriz.map(e => `${e.data}: ${e.resultados.map(r => `${({ ESCORE: "Escore", ESCALA_MIN: "Mínimo da escala", ESCALA_MAX: "Máximo da escala", ESCALA_DESCRICAO: "Descrição da escala" } as Record<string, string>)[r.campo] ?? r.campo}: ${textoPreservado(r.valor)}`).join("; ")}; responsável: ${e.responsavel ?? "não informado"}`).join(" · ") : "Não informados"}</p>
      <div className="mt-3"><TabelaFinanceira documento rotulo={`Crias do parto ${p.id}`} vazio="Sem cria registrada." itens={p.crias} chaveDe={c => c.id} classeLinha={() => "break-inside-avoid"} colunas={[
        { chave: "cria", titulo: "Cria", principal: true, larguraMinima: 200, celula: c => <>{c.ordem} · {textoPreservado(registro(c.filiacaoSnapshot).brincoInformado ?? c.animalId)}<p>Sexo: {c.sexo} · {c.viva ? "Viva" : "Sem vida"}</p>{operacional && c.animalId && <a className="font-semibold underline" href={`/pecuaria/rebanho/animais/${c.animalId}#reproducao`}>Abrir ficha da cria {c.ordem}</a>}</> },
        { chave: "pesos", titulo: "Pesos da cria", larguraMinima: 220, celula: c => <><p>Peso informado no nascimento: {registro(c.filiacaoSnapshot).pesoKg == null ? "Não informado" : `${textoPreservado(registro(c.filiacaoSnapshot).pesoKg)} kg`}</p><p>Pesagens vinculadas: {pesos(c.pesos)}</p></> },
        { chave: "colostro", titulo: "Fornecimentos de colostro", larguraMinima: 320, celula: c => <>{c.colostro.length ? c.colostro.map(f => <p key={f.id}>{horarioRelatorio(f.data, f.ocorridoEm, f.horarioEstimado)} · Quantidade: {f.quantidadeLitros == null ? "Não informada" : `${f.quantidadeLitros} L`} · Unidade informada: {f.unidadeInformada ?? "—"} · Método: {f.metodoQualidade ?? "—"} · Brix: {f.qualidadeBrix ?? "—"} · Qualidade: {f.qualidadeClassificacao ?? "—"} · Tipo: {f.tipo ?? "—"} · Forma: {f.forma ?? "—"} · Responsável: {f.responsavel ?? "—"} · Obs.: {f.observacao ?? "—"}</p>) : "Sem fornecimento registrado"}</> },
      ]} /></div>
    </section>)}
  </article>;
}

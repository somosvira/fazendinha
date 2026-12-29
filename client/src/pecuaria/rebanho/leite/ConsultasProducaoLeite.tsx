import { Esqueleto, EsqueletoGraficoCorpo, EsqueletoMetricasCorpo, EsqueletoTabelaCorpo } from "@/components/Esqueleto";
import { DatePicker } from "../../../components/DatePicker";
import type { GrupoProducaoLeite } from "./resumo-producao";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GraficoProducaoLeite } from "./GraficoProducaoLeite";
import { PeriodoFinanceiroControl } from "../../../financeiro/PeriodoFinanceiroControl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { TabelaFinanceira, Paginacao } from "../../../financeiro/financeiro-ui";
import { BarraConsulta } from "../../../financeiro/BarraConsulta";
import { CampoFiltro } from "../../../financeiro/PainelFiltros";
import { useRascunhoConsulta } from "../../../financeiro/useRascunhoConsulta";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { consultarLeite } from "./operacoes-api";
import { formatarLitros, hojeOperacional } from "./modelo";
import { CustosLeite } from "./CustosLeite";
import { HistoricoColetivoLeite } from "./HistoricoColetivoLeite";
import "./consultas-leite.css";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { RegistroVisualProducaoLeite } from "./RegistroVisualProducaoLeite";
type Grupo = GrupoProducaoLeite;
interface ProducaoSitio { propriedadeId: number; nome: string; litros: number | null; completa: boolean; pendentes: number }
function situacaoProducao(s: ProducaoSitio) {
  if (s.completa) return "Completa";
  if (s.litros == null) return "Sem registro";
  if (!s.pendentes) return "Parcial";
  return s.pendentes === 1 ? "Parcial · 1 pendente" : `Parcial · ${s.pendentes} pendentes`;
}
interface Consulta { grupos: Grupo[]; ordenhas: { posicaoId: string; nome: string }[]; consolidado?: boolean; porSitio?: ProducaoSitio[] }
const fimDoMes = (data: string) => new Date(Date.UTC(Number(data.slice(0, 4)), Number(data.slice(5, 7)), 0)).toISOString().slice(0, 10);

// O atalho de mês completo não deve gerar folhas ausentes para dias ainda futuros.
function periodoProducao(periodo: { inicio: string; fim: string }) {
  const hoje = hojeOperacional();
  return periodo.inicio === `${hoje.slice(0, 7)}-01` && periodo.fim === fimDoMes(hoje)
    ? { ...periodo, fim: hoje }
    : periodo;
}
const datasVisao = (data: string, visao: string) => visao === "dia"
  ? { inicio: data, fim: data }
  : periodoProducao({ inicio: `${data.slice(0, 7)}-01`, fim: fimDoMes(data) });
const iniciais = () => { const q = new URLSearchParams(location.search); const hoje = hojeOperacional(); const valor = q.get("producaoData") ?? hoje; const data = /^\d{4}-\d{2}-\d{2}$/.test(valor) && Number.isFinite(Date.parse(valor)) ? valor : hoje; const visao = q.get("producaoVisao") === "mes" ? "mes" : "dia"; const periodo = datasVisao(data, q.has("producaoVisao") ? visao : "mes"); return { visao, data, natureza: q.get("natureza") ?? "", inicio: q.get("inicio") || periodo.inicio, fim: q.get("fim") || periodo.fim }; };

export function ConsultasProducaoLeite({ podeExportar: _podeExportar = false }: { podeExportar?: boolean }) {
  const [filtros, setFiltros] = useState(iniciais);
  const [dados, setDados] = useState<Consulta | null>(null), [erro, setErro] = useState(""), [revisao, setRevisao] = useState(0);
  const [pagina, setPagina] = useState(1);
  const aplicar = (v: typeof filtros) => { setFiltros(v); setPagina(1); };
  const draft = useRascunhoConsulta(filtros, { visao: "dia", data: hojeOperacional(), natureza: "", ...datasVisao(hojeOperacional(), "mes") }, aplicar);
  const sitio = getPropriedadeAtiva();
  const { data, visao, natureza, inicio, fim } = filtros;
  const periodoInvalido = !inicio || !fim || inicio > fim || !Number.isFinite(Date.parse(inicio)) || !Number.isFinite(Date.parse(fim)) || (Date.parse(fim) - Date.parse(inicio)) / 86400000 >= 366;
  const grupos = dados?.grupos ?? [];
  // Preserva os turnos para conferência. Períodos só com planilha podem
  // alimentar a consulta mesmo antes da primeira ordenha informatizada.
  const grafico = grupos.every(g => g.litros == null) && grupos.some(g => g.litrosDeclarados != null)
    ? grupos.map(g => ({
      periodo: g.periodo, litros: g.litrosDeclarados ?? null,
      completa: !!g.plantel && g.plantel.diasValidos === g.plantel.diasConsultados,
    }))
    : grupos;
  const comRegistro = grupos.filter(g => g.litros != null || g.litrosDeclarados != null);
  const totalPaginas = Math.max(1, Math.ceil(comRegistro.length / 15));
  const paginaAtual = Math.min(pagina, totalPaginas);
  useEffect(() => { const atualizar = () => setFiltros(iniciais()); window.addEventListener("popstate", atualizar); return () => window.removeEventListener("popstate", atualizar); }, []);
  useEffect(() => {
    let ativa = true; setDados(null); setErro("");
    if (periodoInvalido) { setErro("Consulte até 366 dias, com início anterior ao fim."); return; }
    const url = new URL(location.href); url.searchParams.set("producaoVisao", visao); url.searchParams.set("producaoData", data); url.searchParams.set("inicio", inicio); url.searchParams.set("fim", fim); if (natureza) url.searchParams.set("natureza", natureza); else url.searchParams.delete("natureza"); history.replaceState(null, "", url);
    const query = new URLSearchParams({ inicio, fim, agrupamento: visao === "dia" ? "DIA" : "MES", ...(natureza ? { natureza } : {}) });
    void consultarLeite<Consulta>(`/consultas-producao?${query}`, sitio).then(r => { if (ativa) setDados(r); }).catch(e => { if (ativa) setErro(e instanceof Error ? e.message : "Não foi possível consultar a produção."); });
    return () => { ativa = false; };
  }, [inicio, fim, natureza, visao, data, sitio, revisao, periodoInvalido]);
  return <section className="leite-operacoes leite-consultas">
    <BarraConsulta acao={<div className="leite-agrupamento-producao">
      <span>Agrupar por</span>
      <Tabs value={visao} onValueChange={v => aplicar({ ...filtros, visao: v })}>
        <TabsList variant="default" aria-label="Agrupamento da produção">
          <TabsTrigger value="dia">Dia</TabsTrigger>
          <TabsTrigger value="mes">Mês</TabsTrigger>
        </TabsList>
      </Tabs>
    </div>} edicaoFiltros={draft} adicionais={<>
      <CampoFiltro rotulo="Consultar produção por"><SelectCampo value={draft.rascunho.visao} onValueChange={v => draft.editar("visao", v)}><option value="dia">Dia</option><option value="mes">Mês</option></SelectCampo></CampoFiltro>
      <CampoFiltro rotulo="Data de produção"><DatePicker value={draft.rascunho.data} onChange={(valor) => { if(valor) { draft.editar("data", valor); const periodo = datasVisao(valor, draft.rascunho.visao); draft.editar("inicio", periodo.inicio); draft.editar("fim", periodo.fim); } }} /></CampoFiltro>
      <CampoFiltro rotulo="Natureza"><SelectCampo value={draft.rascunho.natureza === "A_CLASSIFICAR" ? "" : draft.rascunho.natureza} onValueChange={v => draft.editar("natureza", v)}><option value="">Todas</option><option value="COMERCIAL">Comercial</option><option value="NAO_COMERCIAL">Não comercial</option><option value="COLOSTRO">Colostro</option></SelectCampo></CampoFiltro>
      <CampoFiltro rotulo="Classificação"><span className="leite-checkbox"><input type="checkbox" checked={draft.rascunho.natureza === "A_CLASSIFICAR"} onChange={e => draft.editar("natureza", e.target.checked ? "A_CLASSIFICAR" : "")} />Sem classificação</span></CampoFiltro>
    </>}>
      <PeriodoFinanceiroControl showIcon inicio={inicio} fim={fim} rascunho={draft.rascunho} label="Período da produção" onChange={v => {
        const periodo = periodoProducao(v);
        draft.editar("inicio", periodo.inicio);
        draft.editar("fim", periodo.fim);
        draft.editar("data", periodo.inicio || data);
      }} />
    </BarraConsulta>
    {erro ? <p role="alert">{erro} <Button variant="outline" onClick={() => setRevisao(r => r + 1)}>Tentar novamente</Button></p> : !dados ? <Esqueleto label="Consultando produção">
      <EsqueletoGraficoCorpo />
      <EsqueletoMetricasCorpo />
      <EsqueletoTabelaCorpo linhas={5} />
    </Esqueleto> : <>
      <div className="leite-producao-painel"><div className="leite-producao-evolucao"><GraficoProducaoLeite grupos={grafico} /></div><section className="leite-producao-registro" aria-label="Consulta dos registros de produção">
      {grupos.length > 0 && <RegistroVisualProducaoLeite sitio={sitio} inicio={inicio} fim={fim} grupos={grupos} ordenhas={dados.ordenhas ?? []} data={data} />}
      {comRegistro.length > 0 && <>
      <div className="producao-registro-cabecalho"><h3>Registro da produção</h3></div>
      <TabelaFinanceira icone={ICONES_TABELA.ordenha} barraRolagemSuperior rotulo="Volumes de produção" itens={comRegistro.slice((paginaAtual - 1) * 15, paginaAtual * 15)} chaveDe={g => g.periodo} colunas={[
        { chave: "periodo", titulo: visao === "dia" ? "Dia" : "Mês", principal: true, celula: g => g.periodo.split("-").reverse().join("/") },
        ...(dados.ordenhas ?? []).map(o => ({ chave: o.posicaoId, titulo: o.nome, alinhamento: "direita" as const, celula: (g: Grupo) => { const l = g.turnos.find(t => t.posicaoId === o.posicaoId)?.litros ?? null; return l == null ? "—" : formatarLitros(l); } })),
        { chave: "total", titulo: "Total", alinhamento: "direita", celula: g => g.litros == null && g.litrosDeclarados == null ? "Sem registro" : <strong>{formatarLitros(g.litros ?? g.litrosDeclarados ?? null)}</strong> },
        { chave: "cobertura", titulo: "Situação", celula: g => g.litros == null ? g.litrosDeclarados != null ? "Total declarado" : "Sem registros" : g.completa ? "Completa" : "Parcial" },
      ]} />
      <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={comRegistro.length} porPagina={15} rotulo="Paginação da produção" substantivo="períodos" idSelect="pagina-producao-leite" onPagina={setPagina} />
      </>}
      </section></div>
    </>}
    {dados?.consolidado && dados.porSitio && <section className="leite-producao-sitios" aria-labelledby="producao-por-sitio">
      <h3 id="producao-por-sitio">Produção por sítio</h3>
      <TabelaFinanceira icone={ICONES_TABELA.sitio} rotulo="Produção por sítio" itens={dados.porSitio} chaveDe={s => s.propriedadeId} colunas={[
        { chave: "sitio", titulo: "Sítio", principal: true, celula: s => s.nome },
        { chave: "litros", titulo: "Volume registrado", alinhamento: "direita", celula: s => formatarLitros(s.litros) },
        { chave: "situacao", titulo: "Situação", celula: situacaoProducao },
      ]} />
    </section>}
    {!periodoInvalido && <HistoricoColetivoLeite key={`${sitio}:${inicio}:${fim}`} propriedadeId={sitio} inicio={inicio} fim={fim} />}
    {!periodoInvalido && <CustosLeite periodo={{ inicio, fim, natureza }} />}
  </section>;
}

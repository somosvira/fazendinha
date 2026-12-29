import { contasVisiveis, revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { limparCachePendenteContexto } from "./cacheCadastroAnimal";
import { AtualizandoFinanceiro } from "./CarregamentoFinanceiro";
import { useTelaPequena } from "./useTelaPequena";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import "./dashboard-grid.css";
import { lazy, useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowDownRight, ArrowUpRight, ArrowUpDown, CalendarDays, Plus, ClipboardCheck } from "lucide-react";
import type { Tab } from "../components/Shell";
import { RankingCategorias } from "./RankingCategorias";
import { descartarRascunhoOperacao, obterConfiguracoesFinanceiras, obterDashboardFinanceiro, obterRascunhoOperacao, type CoberturaModosFinanceiros, type Compromisso, type ConfiguracaoVisaoGeral, type ResumoDashboardFinanceiro } from "./novo-api";
import { brl, Empty, ErrorBox, mesAtual, PageHeader, PaginaCarregando, PaginaFinanceira } from "./financeiro-ui";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { abrirRotaNovaOperacao, navegarPara } from "../router";
import { IndicadorFinanceiro, ContasDisponibilidade, resumoVencidos } from "./DashboardResumo";
import type { TipoListaDashboard } from "./DashboardListaModal";
import { DashboardCalendario } from "./DashboardCalendario";
import { DashboardCompromissos } from "./DashboardCompromissos";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PainelCadastroSobDemanda } from "./PainelCadastroSobDemanda";
import { ChartTypeControl, GraficoFluxo, type ChartType } from "../components/GraficoFluxo";
import { PeriodoFinanceiroControl } from "./PeriodoFinanceiroControl";
import { periodoDoAnoAtual, periodoInicial } from "./lib/periodo";

const DashboardListaModal = lazy(() => import("./DashboardListaModal").then(m => ({ default: m.DashboardListaModal })));
const LiquidarCompromissoModal = lazy(() => import("./LiquidarCompromissoModal").then(m => ({ default: m.LiquidarCompromissoModal })));

export function VisaoGeralFinanceira({ onNav, podeLancar = true, mostraContas = true, cobertura }: { onNav: (tab: Tab) => void; podeLancar?: boolean; mostraContas?: boolean; cobertura?: CoberturaModosFinanceiros }) {
  const privacidade = usePrivacidadeFinanceira();
  const sitio = getPropriedadeAtiva();
  const revisaoModo = revisaoFinanceira(privacidade, sitio);
  const [revisaoDados, setRevisaoDados] = useState(0);
  const [inicioPeriodo, setInicioPeriodo] = useState(() => periodoInicial(periodoDoAnoAtual()).inicio);
  const [fimPeriodo, setFimPeriodo] = useState(() => periodoInicial(periodoDoAnoAtual()).fim);
  const [dados, setDados] = useState<ResumoDashboardFinanceiro | null>(null);
  const [config, setConfig] = useState<ConfiguracaoVisaoGeral | null>(null);
  const [abaMovel, setAbaMovel] = useState("agenda");
  const [listaAberta, setListaAberta] = useState<TipoListaDashboard | null>(null);
  const [liquidando, setLiquidando] = useState<Compromisso | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [erroConfig, setErroConfig] = useState<string | null>(null);
  const [mesCalendario, setMesCalendario] = useState(mesAtual());
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  const [periodoDados, setPeriodoDados] = useState("");
  const [tipoGraficoFluxo, setTipoGraficoFluxo] = useState<ChartType>("line");
  const [substituirRascunho, setSubstituirRascunho] = useState(false);
  const [preparando, setPreparando] = useState(false);

  useEffect(() => {
    const sincronizar = () => {
      if (window.location.pathname !== "/financeiro") return;
      const periodo = periodoInicial(periodoDoAnoAtual());
      setInicioPeriodo(periodo.inicio); setFimPeriodo(periodo.fim); setMesCalendario(periodo.inicio.slice(0, 7));
    };
    window.addEventListener("popstate", sincronizar);
    return () => window.removeEventListener("popstate", sincronizar);
  }, []);

  // Mesmo cuidado de Compromissos: um rascunho em andamento só é descartado
  // depois de confirmação, e "Ver rascunho atual" é a saída segura.
  const abrirFormulario = () => { abrirRotaNovaOperacao(); onNav("lancar"); };
  const iniciarNovaOperacao = async () => {
    setPreparando(true); setErro(null);
    try {
      if (await obterRascunhoOperacao()) setSubstituirRascunho(true);
      else { limparCachePendenteContexto(); abrirFormulario(); }
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    finally { setPreparando(false); }
  };
  const descartarEIniciar = async () => {
    setPreparando(true); setErro(null);
    try { await descartarRascunhoOperacao(); limparCachePendenteContexto(); setSubstituirRascunho(false); abrirFormulario(); }
    catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    finally { setPreparando(false); }
  };
  const verRascunhoAtual = () => { setSubstituirRascunho(false); abrirFormulario(); };

  useEffect(() => {
    let vigente = true;
    setCarregando(true); setErro(null);
    obterDashboardFinanceiro(inicioPeriodo, fimPeriodo, { base: false })
      .then(d => { if (vigente) { setDados(d); setRevisaoDados(revisaoModo); setPeriodoDados(`${inicioPeriodo}/${fimPeriodo}`); } })
      .catch(e => { if (vigente) setErro(e.message); })
      .finally(() => { if (vigente) setCarregando(false); });
    return () => { vigente = false; };
  }, [inicioPeriodo, fimPeriodo, revisao, revisaoModo]);
  useEffect(() => {
    const controle = new AbortController();
    setConfig(null);
    setErroConfig(null);
    // A indisponibilidade do filtro não bloqueia o resumo nem a liquidação.
    obterConfiguracoesFinanceiras(undefined, controle.signal, "visao-geral")
      .then(cfg => { if (!controle.signal.aborted) setConfig(cfg); })
      .catch(e => { if (!controle.signal.aborted) setErroConfig(e instanceof Error ? e.message : String(e)); });
    return () => controle.abort();
  }, [sitio]);
  const dadosAtuais = (periodoDados === `${inicioPeriodo}/${fimPeriodo}` || carregando) ? dados : null;
  const pendentes = useMemo(() => (dadosAtuais?.proximosCompromissos ?? []).filter(c => ["PENDENTE", "PARCIAL"].includes(c.status))
    .sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento) || a.seq - b.seq), [dadosAtuais]);
  const recarregar = async () => { setRevisao(value => value + 1); };
  // Preserva o período do topo ao abrir a lista completa.
  const pequena = useTelaPequena();
  const hrefCompromissos = `/financeiro/compromissos?${new URLSearchParams({ inicio: inicioPeriodo, fim: fimPeriodo })}`;
  if (!periodoDados && carregando && !erro) return <PaginaCarregando label="Carregando financeiro" estrutura="dashboard" />;

  const modos = (cobertura ?? config)?.modosPorPropriedade ?? {};
  const incluiGastos = (sitio == null ? Object.values(modos).includes("GASTOS") : modos[sitio] === "GASTOS") || dadosAtuais?.saldoGeral === null;
  const contasAtuais = contasVisiveis(dadosAtuais?.contas ?? [], privacidade, sitio, revisaoDados);
  // O resumo traz todas as contas ativas, até as fora do saldo geral.
  // Depois de uma troca de modo o modal reconsulta as ativas do sítio da parcela.
  const contasLiquidacao = dadosAtuais && !revisaoModo ? contasAtuais : undefined;
  const contasDisponiveis = mostraContas && dadosAtuais?.saldoGeral !== null;
  const abaVisivel = abaMovel === "contas" && !contasDisponiveis ? "agenda" : abaMovel;
  const atualizandoModo = revisaoDados !== revisaoModo;
  const painelAgenda = dadosAtuais && (<DashboardCompromissos integrado resumo={<div className="grid grid-cols-2 gap-2"><IndicadorFinanceiro label="A pagar" valor={dadosAtuais.compromissos.aPagar} detalhe={resumoVencidos(pendentes, "PAGAR", pequena)} alerta={pendentes.some(item => item.vencido && item.tipo === "PAGAR")} icon={ArrowUpRight} onClick={() => setListaAberta("pagar")} /><IndicadorFinanceiro label="A receber" valor={dadosAtuais.compromissos.aReceber} detalhe={resumoVencidos(pendentes, "RECEBER", pequena)} alerta={pendentes.some(item => item.vencido && item.tipo === "RECEBER")} icon={ArrowDownLeft} onClick={() => setListaAberta("receber")} /></div>} itens={pendentes} href={hrefCompromissos} onLiquidar={podeLancar ? setLiquidando : undefined} />);
  const painelCalendario = dadosAtuais && <DashboardCalendario integrado itens={pendentes} href={hrefCompromissos} mes={mesCalendario} onChangeMes={setMesCalendario} onLiquidar={podeLancar ? setLiquidando : undefined} />;
  const painelCompromissos = dadosAtuais && <Card className="fin-painel dashboard-compromissos min-w-0 gap-0 overflow-hidden rounded-lg py-0 shadow-none"><h2 className="flex items-center gap-2 px-4 pt-4"><span className="fin-section-icon"><CalendarDays aria-hidden="true" /></span>Compromissos</h2><div className="grid min-w-0 items-start min-[1680px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">{painelAgenda}{painelCalendario}</div></Card>;
  const painelContas = contasDisponiveis && dadosAtuais && (<ContasDisponibilidade contas={contasAtuais} coberturaParcial={sitio == null && incluiGastos} onAbrirConta={conta => navegarPara(`/financeiro/contas/${conta.id}?${new URLSearchParams({ inicio: inicioPeriodo, fim: fimPeriodo })}`)} onAbrir={() => onNav("caixinha")} />);
  const mostraGrafico = dadosAtuais?.fluxo.some(ponto => Number(ponto.entradas) !== 0 || Number(ponto.saidas) !== 0);
  const painelFluxo = dadosAtuais && (<Card data-fin-tom="info" className="fin-painel min-w-0 gap-0 overflow-hidden rounded-lg border-border py-0 shadow-none">
          <div className="fin-cabecalho flex flex-wrap items-center justify-between gap-2 p-4 pb-2"><div className="flex items-center gap-3"><span className="fin-section-icon"><ArrowUpDown aria-hidden="true" /></span><div><h2 className="font-sans text-xl">Recebimentos e pagamentos</h2></div></div><div className="fin-tipo-grafico flex flex-wrap items-center gap-3" data-sem-grafico={!mostraGrafico || undefined}><ChartTypeControl value={tipoGraficoFluxo} onChange={setTipoGraficoFluxo} label="Tipo do gráfico de receitas e despesas" />          <div className="dashboard-resultado flex flex-col items-end gap-0 border-l border-border pl-3"><span className="text-xs text-muted-foreground">{incluiGastos ? "Resultado dos pagamentos e recebimentos" : "Resultado de caixa"}</span><strong className={`font-sans text-2xl tabular-nums ${Number(dadosAtuais.realizado.resultado) < 0 ? "text-destructive" : "text-[var(--pos)]"}`}>{Number(dadosAtuais.realizado.resultado) > 0 ? "+" : ""}{brl(dadosAtuais.realizado.resultado)}</strong><p className="sr-only">{incluiGastos ? "Recebimentos menos pagamentos" : "Recebimentos menos pagamentos"}</p></div></div></div>

          {mostraGrafico
            ? <div className="p-3"><GraficoFluxo compacto tipo={tipoGraficoFluxo} data={dadosAtuais.fluxo.map(ponto => ({ data: ponto.data, entradas: Number(ponto.entradas), saidas: Number(ponto.saidas) }))} /></div>
            : <Empty>Nenhum recebimento ou pagamento realizado no período.</Empty>}
        </Card>);
  const painelCategorias = dadosAtuais && (<RankingCategorias inicio={inicioPeriodo} fim={fimPeriodo} despesas={dadosAtuais.despesasPorCategoria} categorias={config?.categorias ?? []} />);

  return <PaginaFinanceira colorida><div className="dashboard-financeiro">
    <PageHeader titulo="Visão geral financeira" extra={<PeriodoFinanceiroControl inicio={inicioPeriodo} fim={fimPeriodo} onChange={periodo => { setInicioPeriodo(periodo.inicio); setFimPeriodo(periodo.fim); setMesCalendario(periodo.inicio.slice(0, 7)); }} />} acao={podeLancar && <Button disabled={preparando} onClick={() => { void iniciarNovaOperacao(); }}><Plus />Nova operação</Button>} />
    <ErrorBox erro={erro} />
    {(carregando || (!dadosAtuais && !erro)) && <div className="mt-3"><AtualizandoFinanceiro label={atualizandoModo ? "Atualizando dados financeiros…" : "Atualizando… Os dados anteriores permanecem visíveis."} /></div>}
    {erro && !dadosAtuais && <Button variant="outline" onClick={() => setRevisao(value => value + 1)}>Tentar novamente</Button>}
    {dadosAtuais && <div className="dashboard-conteudo" aria-busy={carregando} {...(carregando && !atualizandoModo ? { inert: "" } : {})}>
      <div className="dashboard-indicadores">
        {incluiGastos && dadosAtuais.gastosContratados != null && <IndicadorFinanceiro label="Gastos contratados" valor={dadosAtuais.gastosContratados} detalhe="Compras e serviços confirmados no período" icon={ClipboardCheck} tom="saida" className="dashboard-gastos" />}
        <IndicadorFinanceiro label="Recebimentos" valor={dadosAtuais.realizado.entradas} icon={ArrowUpRight} onClick={() => setListaAberta("recebimentos")} />
        <IndicadorFinanceiro label="Pagamentos" valor={dadosAtuais.realizado.saidas} icon={ArrowDownRight} onClick={() => setListaAberta("pagamentos")} />
      </div>
      {pequena ? <Tabs value={abaVisivel} onValueChange={setAbaMovel} className="dashboard-secoes min-w-0">
        <TabsList variant="default" aria-label="Seções da visão geral" className="fin-abas w-full">
          <TabsTrigger value="agenda">Agenda</TabsTrigger>
          <TabsTrigger value="analises">Análises</TabsTrigger>
          {contasDisponiveis && <TabsTrigger value="contas">Contas</TabsTrigger>}
        </TabsList>
        <TabsContent value="agenda">{painelCompromissos}</TabsContent>
        <TabsContent value="analises">
          <div className="dashboard-analises grid min-w-0">
            {painelFluxo}
            {painelCategorias}
          </div>
        </TabsContent>
        {contasDisponiveis && <TabsContent value="contas">{painelContas}</TabsContent>}
      </Tabs> : <>
        <div className={`dashboard-principal grid min-w-0 items-stretch ${contasDisponiveis ? "lg:grid-cols-[minmax(280px,1fr)_minmax(0,2.2fr)]" : ""}`}>
          {painelContas}
          {painelFluxo}
        </div>
        <div className="dashboard-analises grid min-w-0">
          {painelCompromissos}
          {painelCategorias}
        </div>
      </>}
      <ErrorBox erro={erroConfig} />
    </div>}
    {listaAberta && <PainelCadastroSobDemanda titulo="Detalhes do período" onFechar={() => setListaAberta(null)}>
      <DashboardListaModal tipo={listaAberta} inicio={inicioPeriodo} fim={fimPeriodo} pendentes={pendentes} onClose={() => setListaAberta(null)} />
    </PainelCadastroSobDemanda>}
    {podeLancar && liquidando && <PainelCadastroSobDemanda titulo="Liquidação" onFechar={() => setLiquidando(null)}>
      <LiquidarCompromissoModal key={liquidando.id} compromisso={liquidando} contas={contasLiquidacao} cobertura={cobertura ?? config ?? undefined} onClose={() => setLiquidando(null)} onLiquidado={recarregar} onErro={setErro} />
    </PainelCadastroSobDemanda>}
    <ConfirmDialog
      open={substituirRascunho}
      title="Criar uma nova operação?"
      message={<><p>Você já tem um rascunho de operação em andamento.</p><p className="mt-2">Para iniciar uma nova operação, o rascunho atual será descartado. Os dados preenchidos e documentos anexados serão excluídos permanentemente.</p></>}
      confirmLabel="Criar mesmo assim"
      cancelLabel="Ver rascunho atual"
      cancelTone="safe"
      tone="danger"
      processando={preparando}
      onCancel={verRascunhoAtual}
      onDismiss={() => setSubstituirRascunho(false)}
      onConfirm={() => { void descartarEIniciar(); }}
    />
  </div></PaginaFinanceira>;
}

import { chaveNomeBanco } from "./lib/bancoReferencia";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarClock, ChevronRight, Landmark, List, Receipt } from "lucide-react";
import { BuscaLista } from "../components/BuscaLista";
import { ChartTypeControl, EntradaSaidaChart, type ChartType } from "../components/charts";
import { Button } from "../components/ui/button";
import { getHoje } from "../lib/hoje";
import { listarPropriedades } from "../api/propriedades";
import { navegarPara } from "../router";
import {
  chaveBanco, descricaoLancamento, efeitoLancamento, formatarTotalBalanco, moedaComSinal,
  periodoEmDias, rotuloBanco, rotuloParcela, serieBalanco, TIPOS_BALANCO, tituloLancamento, totalEmCentavos,
} from "./balanco-calculos";
import { BarraConsulta } from "./BarraConsulta";
import { SkeletonListaFinanceira } from "./CarregamentoFinanceiro";
import { brl, CabecalhoTabela, dataBR, Empty, ErrorBox, PageHeader, PaginaFinanceira, Paginacao, Panel, TabelaFinanceira, type ColunaTabela } from "./financeiro-ui";
import { filtrosDasColunas, type CampoConsulta } from "./FiltroColunaConsulta";
import { TIPOS_TRANSACAO } from "./lib/parceiros";
import { periodoInicial } from "./lib/periodo";
import { periodoMes } from "./lib/relatorios";
import { OperacoesConciliadasFolha } from "./folha/OperacoesConciliadasFolha";
import { linkOperacaoFinanceira } from "./navegacao";
import { listarLancamentosBalanco, obterDetalheLancamentoBalanco, type LancamentoBalanco, type OrdemBalanco } from "./novo-api";
import type { CampoOrdenacao, ControleOrdenacao, EstadoOrdenacao } from "./OrdenarConsulta";
import { CampoFiltro } from "./PainelFiltros";
import { PeriodoFinanceiroControl } from "./PeriodoFinanceiroControl";
import { SelectCampo } from "./SelectCampo";
import { useRascunhoConsulta } from "./useRascunhoConsulta";
import { useTelaPequena } from "./useTelaPequena";
import { IndicadorFinanceiro } from "./DashboardResumo";
import "./dashboard-grid.css";
import "./balanco.css";

const ROTA_BALANCO = "/financeiro/balanco";
const FILTROS_INICIAIS = { banco: "", tipo: "" };
const ATRASO_BUSCA_MS = 300;
const LIMITE_BUSCA = 240;
const ORDENAVEIS: (CampoOrdenacao & { chave: OrdemBalanco })[] = [
  { chave: "data", rotulo: "Data", tipo: "data" },
  { chave: "valor", rotulo: "Valor", tipo: "numero" },
  { chave: "operacao", rotulo: "Lançamento", tipo: "texto" },
];

function atualizarUrl(alteracoes: Record<string, string | null>): string {
  const url = new URL(window.location.href);
  for (const [chave, valor] of Object.entries(alteracoes)) {
    if (valor) url.searchParams.set(chave, valor);
    else url.searchParams.delete(chave);
  }
  return ROTA_BALANCO + url.search;
}

function estadoDaUrl() {
  const mes = periodoMes(getHoje());
  const periodo = periodoInicial({ inicio: mes.dataInicio, fim: mes.dataFim });
  const parametros = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const tipo = TIPOS_BALANCO.find(valor => valor === parametros.get("tipo"));
  const banco = parametros.get("banco") ?? "";
  const pagina = Number(parametros.get("pagina"));
  const ordem = ORDENAVEIS.find(campo => campo.chave === parametros.get("balancoOrdemCampo"))?.chave;
  const direcao = parametros.get("balancoOrdemDirecao") === "desc" ? "desc" as const : "asc" as const;
  const grafico: ChartType = parametros.get("grafico") === "bar" ? "bar" : "line";
  return {
    periodo, tipo, banco, grafico, ordem, direcao, busca: (parametros.get("busca") ?? "").slice(0, LIMITE_BUSCA),
    pagina: Number.isSafeInteger(pagina) && pagina > 0 ? pagina : 1,
    lancamento: parametros.get("lancamento"), foco: parametros.get("linha"),
  };
}

function useEstadoBalanco() {
  const [estado, setEstado] = useState(estadoDaUrl);
  useEffect(() => {
    const atualizar = () => {
      if (window.location.pathname.replace(/\/$/, "") === ROTA_BALANCO) setEstado(estadoDaUrl());
    };
    window.addEventListener("popstate", atualizar);
    return () => window.removeEventListener("popstate", atualizar);
  }, []);
  const editar = (alteracoes: Record<string, string | null>) => {
    const url = atualizarUrl(alteracoes);
    window.history.replaceState(window.history.state, "", url);
    setEstado(estadoDaUrl());
    return url;
  };
  return { estado, editar };
}

function useDadosBalanco<T>(chave: string | null, carregar: (signal: AbortSignal) => Promise<T>, periodo = chave, filtros = chave) {
  const [resultado, setResultado] = useState<
    { consulta: string; periodo: string | null; filtros: string | null; dados: T; erro?: never } |
    { consulta: string; erro: string; periodo?: never; filtros?: never; dados?: never } | null
  >(null);
  const [tentativa, setTentativa] = useState(0);
  const consulta = chave == null ? null : `${chave}:${tentativa}`;
  useEffect(() => {
    if (consulta == null) return;
    const controle = new AbortController();
    carregar(controle.signal).then(dados => {
      if (!controle.signal.aborted) setResultado({ consulta, periodo, filtros, dados });
    }).catch(erro => {
      if (!controle.signal.aborted) setResultado({ consulta, erro: erro instanceof Error ? erro.message : String(erro) });
    });
    return () => controle.abort();
  }, [consulta, carregar, periodo, filtros]);
  const atual = resultado?.consulta === consulta ? resultado : null;
  return {
    dados: atual?.dados,
    dadosPeriodo: resultado?.periodo === periodo ? resultado.dados : undefined,
    dadosFiltrados: resultado?.filtros === filtros ? resultado.dados : undefined,
    erro: atual?.erro,
    tentar: () => setTentativa(valor => valor + 1),
  };
}

function useBuscaEstavel(busca: string) {
  const normalizada = busca.trim();
  const [estavel, setEstavel] = useState(normalizada);
  useEffect(() => {
    if (estavel === normalizada) return;
    const espera = window.setTimeout(() => setEstavel(normalizada), ATRASO_BUSCA_MS);
    return () => window.clearTimeout(espera);
  }, [estavel, normalizada]);
  return estavel === normalizada ? estavel : null;
}

function useFiltrosBalanco({ bancos, busca, banco, tipo, aoEditar, ordenacao }: {
  bancos: string[];
  busca: string;
  banco: string;
  tipo: string;
  aoEditar: (filtros: Record<string, string | null>) => void;
  ordenacao: ControleOrdenacao;
}) {
  const buscaCompacta = useTelaPequena(639);
  const porChave = new Map<string, string>();
  for (const valor of bancos) if (valor && !porChave.has(chaveNomeBanco(valor))) porChave.set(chaveNomeBanco(valor), valor);
  const bancosDisponiveis = [...porChave.values()]
    .sort((a, b) => rotuloBanco(a).localeCompare(rotuloBanco(b), "pt-BR"));
  const bancoSelecionado = bancosDisponiveis.find(valor => chaveNomeBanco(valor) === chaveNomeBanco(banco)) ?? banco;
  const edicao = useRascunhoConsulta({ banco: bancoSelecionado, tipo }, FILTROS_INICIAIS, novos => aoEditar(novos));
  const campos: CampoConsulta[] = [
    { chave: "banco", ativo: !!banco, limpar: () => edicao.editar("banco", ""), conteudo:
      <CampoFiltro rotulo="Banco"><SelectCampo aria-label="Filtrar por banco de referência" value={edicao.rascunho.banco} onValueChange={valor => edicao.editar("banco", valor)}>
        <option value="">Todos os bancos</option>
        {bancosDisponiveis.map(valor => <option key={valor} value={valor}>{rotuloBanco(valor)}</option>)}
      </SelectCampo></CampoFiltro> },
    { chave: "tipo", colunas: ["operacao"], ativo: !!tipo, limpar: () => edicao.editar("tipo", ""), conteudo:
      <CampoFiltro rotulo="Tipo de lançamento"><SelectCampo aria-label="Filtrar por tipo de lançamento" value={edicao.rascunho.tipo} onValueChange={valor => edicao.editar("tipo", valor)}>
        <option value="">Todos os tipos</option>
        {TIPOS_BALANCO.map(valor => <option key={valor} value={valor}>{TIPOS_TRANSACAO[valor]}</option>)}
      </SelectCampo></CampoFiltro> },
  ];
  const criterios = [
    ...(banco ? [{ id: "banco", rotulo: `Banco: ${rotuloBanco(bancoSelecionado)}`, limpar: () => aoEditar({ banco: null }) }] : []),
    ...(tipo ? [{ id: "tipo", rotulo: `Tipo de lançamento: ${TIPOS_TRANSACAO[tipo]}`, limpar: () => aoEditar({ tipo: null }) }] : []),
  ];
  return {
    secao: <section aria-label="Consulta do balanço" className="balanco-consulta">
      <BarraConsulta ordenacao={ordenacao} campos={campos} edicaoFiltros={edicao} criterios={criterios}
        onLimpar={() => aoEditar({ banco: null, tipo: null, busca: null })}>
        <BuscaLista rotulo="Buscar no balanço" placeholder={buscaCompacta ? "Buscar" : "Buscar lançamento, banco ou data"} valor={busca}
          maxLength={LIMITE_BUSCA} onChange={valor => aoEditar({ busca: valor })} />
      </BarraConsulta>
    </section>,
    colunas: filtrosDasColunas(campos, edicao),
  };
}

const bancoDoItem = (item: LancamentoBalanco) => rotuloBanco(chaveBanco(item.bancoReferencia));

function ValorLancamento({ item }: { item: LancamentoBalanco }) {
  const valor = efeitoLancamento(item);
  return <strong className={valor > 0 ? "balanco-valor balanco-entrada" : "balanco-valor"}>{moedaComSinal(valor)}</strong>;
}

const COLUNAS: ColunaTabela<LancamentoBalanco>[] = [
  { chave: "data", titulo: "Data", larguraMinima: 90, celula: item => dataBR(item.data) },
  { chave: "operacao", titulo: "Lançamento", principal: true, larguraMinima: 165, larguraFlexivel: true, celula: item =>
    <><strong>{tituloLancamento(item)}</strong><small className="balanco-sub">{descricaoLancamento(item)}</small></> },
  { chave: "banco", titulo: "Banco", larguraMinima: 120, celula: bancoDoItem },
  { chave: "valor", titulo: "Valor", alinhamento: "direita", larguraMinima: 122, celula: item => <ValorLancamento item={item} /> },
];

const COLUNAS_CELULAR: ColunaTabela<LancamentoBalanco>[] = [
  { ...COLUNAS[1], larguraMinima: 115, celula: item =>
    <><strong>{tituloLancamento(item)}</strong><small className="balanco-sub">{dataBR(item.data)} · {descricaoLancamento(item)}</small></> },
  { ...COLUNAS[3], larguraMinima: 108, celula: item =>
    <><ValorLancamento item={item} /><small className="balanco-sub">{bancoDoItem(item)}</small></> },
];

function navegarPeloLink(evento: MouseEvent<HTMLAnchorElement>) {
  if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
  evento.preventDefault();
  navegarPara(evento.currentTarget.pathname + evento.currentTarget.search + evento.currentTarget.hash);
}

function ConsultaComFalha({ erro, tentar }: { erro: string; tentar: () => void }) {
  return <div><ErrorBox erro={erro} /><Button type="button" variant="outline" className="mt-3" onClick={tentar}>Tentar novamente</Button></div>;
}

function DetalheBalanco({ id, propriedadeId, foco, podeAbrirOperacao, colunas }: {
  id: string;
  propriedadeId: number | null;
  foco: string | null;
  podeAbrirOperacao: boolean;
  colunas: ColunaTabela<LancamentoBalanco>[];
}) {
  const carregar = useCallback((signal: AbortSignal) => obterDetalheLancamentoBalanco(id, propriedadeId, signal), [id, propriedadeId]);
  const { dados, erro, tentar } = useDadosBalanco(`${propriedadeId}:${id}`, carregar);
  const cabecalho = useRef<HTMLDivElement>(null);
  useEffect(() => { cabecalho.current?.focus(); }, [id, dados]);
  const linkVoltar = atualizarUrl({ lancamento: null, linha: foco || id });
  const operacao = dados?.operacao;
  const operacaoId = podeAbrirOperacao ? operacao?.id : undefined;
  useEffect(() => {
    if (!operacaoId || window.location.pathname.replace(/\/$/, "") !== ROTA_BALANCO ||
      new URLSearchParams(window.location.search).get("lancamento") !== id) return;
    // Substitui a ficha antiga para que o botão Voltar não reabra o redirecionamento.
    window.history.replaceState(window.history.state, "", linkOperacaoFinanceira(operacaoId, linkVoltar));
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
  }, [id, linkVoltar, operacaoId]);
  const item = dados?.lancamento;
  const entrada = item?.campo === "entradas";
  const voltar = <nav aria-label="Navegação estrutural" className="fin-breadcrumb mb-4"><ol className="flex flex-wrap items-center gap-2 text-sm">
    <li><a href="/financeiro" onClick={navegarPeloLink}>Financeiro</a></li><li aria-hidden="true"><ChevronRight size={14} /></li>
    <li><a href={linkVoltar} onClick={navegarPeloLink}>Balanço</a></li><li aria-hidden="true"><ChevronRight size={14} /></li>
    <li aria-current="page">{item ? tituloLancamento(item) : "Lançamento"}</li>
  </ol></nav>;

  if (operacaoId || (podeAbrirOperacao && !dados && !erro)) {
    return <>{voltar}<SkeletonListaFinanceira label="Carregando lançamento" /></>;
  }

  return <>
    {voltar}
    <div ref={cabecalho} tabIndex={-1}>
      <PageHeader titulo={item ? tituloLancamento(item) : "Lançamento do balanço"}
        descricao={item ? `${descricaoLancamento(item)} · ${dataBR(item.data)}` : undefined} />
    </div>
    {erro ? <ConsultaComFalha erro={erro} tentar={tentar} /> : !dados || !item ?
      <SkeletonListaFinanceira label="Carregando lançamento" /> : <>
        <div className="dashboard-indicadores balanco-indicadores">
          <IndicadorFinanceiro label="Valor do lançamento" icon={efeitoLancamento(item) > 0 ? ArrowDownLeft : ArrowUpRight} tom={efeitoLancamento(item) > 0 ? "entrada" : "saida"}
            valorFormatado={moedaComSinal(efeitoLancamento(item))} />
          <IndicadorFinanceiro label="Banco" icon={Landmark} tom="neutro" valorFormatado={bancoDoItem(item)} />
        </div>
        {podeAbrirOperacao && <OperacoesConciliadasFolha itens={item.operacoesFolha} origem={item.operacao?.id} propriedadeId={item.propriedadeId} retorno={linkVoltar} />}
        {((item.descricao && item.descricao !== tituloLancamento(item)) || !!item.parcelas.length) && <Panel className="fin-painel balanco-detalhe">
          {item.descricao && item.descricao !== tituloLancamento(item) && <p className="balanco-descricao">{item.descricao}</p>}
          {!!item.parcelas.length && <dl className="balanco-parcelas">{item.parcelas.map(parcela =>
            <div key={parcela.id}><dt>{rotuloParcela(parcela)}</dt><dd>{brl(parcela.valorLiquidado)}{item.tipo === "REVERSAO" ? " estornados" : ""} de {brl(parcela.valorOriginal)}</dd></div>
          )}</dl>}
        </Panel>}
        {operacao && <div className="dashboard-indicadores balanco-indicadores">
          <IndicadorFinanceiro label="Valor da operação" icon={Receipt} tom="neutro" valorFormatado={brl(operacao.valorTotal)} />
          <IndicadorFinanceiro label={entrada ? "Recebido na operação" : "Pago na operação"} icon={entrada ? ArrowDownLeft : ArrowUpRight} tom={entrada ? "entrada" : "saida"} valorFormatado={brl(operacao.valorRealizado)} />
          <IndicadorFinanceiro label={entrada ? "A receber" : "A pagar"} icon={CalendarClock} tom="pendente" valorFormatado={brl(operacao.saldoPendente)} />
        </div>}
        <Panel className="fin-painel balanco-tabela">
          <CabecalhoTabela titulo={operacao ? "Lançamentos da operação" : "Histórico do lançamento avulso"} icon={List} />
          <TabelaFinanceira compacta movel={false} rotulo={operacao ? "Lançamentos da operação" : "Histórico do lançamento avulso"}
            itens={dados.historico} colunas={colunas} chaveDe={linha => linha.id}
            classeLinha={linha => linha.id === item.id ? "balanco-linha-selecionada" : ""}
            podeAbrir={linha => linha.id !== item.id}
            onAbrir={linha => navegarPara(atualizarUrl({ lancamento: linha.id, linha: foco || id }))} />
        </Panel>
      </>}
  </>;
}

function ListaBalanco({ propriedadeId, podeAbrirOperacao, colunas, estado, editar }: {
  propriedadeId: number | null;
  podeAbrirOperacao: boolean;
  colunas: ColunaTabela<LancamentoBalanco>[];
  estado: ReturnType<typeof estadoDaUrl>;
  editar: ReturnType<typeof useEstadoBalanco>["editar"];
}) {
  const { periodo: { inicio, fim }, grafico, busca, banco, tipo, foco, pagina, ordem, direcao } = estado;
  const buscaEstavel = useBuscaEstavel(busca);
  const periodoConsulta = JSON.stringify([propriedadeId, inicio, fim]);
  const filtroConsulta = JSON.stringify([periodoConsulta, busca.trim(), banco, tipo]);
  const consulta = buscaEstavel === null ? null : JSON.stringify([filtroConsulta, pagina, ordem, direcao, foco]);
  const carregar = useCallback((signal: AbortSignal) => listarLancamentosBalanco(inicio, fim, propriedadeId, {
    pagina, busca: buscaEstavel || undefined, banco: banco || undefined, tipo,
    ordem, direcao: ordem ? direcao : undefined, linha: foco || undefined,
  }, signal), [inicio, fim, propriedadeId, pagina, buscaEstavel, banco, tipo, ordem, direcao, foco]);
  const { dados, dadosPeriodo, dadosFiltrados, erro, tentar } = useDadosBalanco(consulta, carregar, periodoConsulta, filtroConsulta);
  const aplicarFiltros = (filtros: Record<string, string | null>) => editar({ ...filtros, pagina: null, linha: null });
  const mudarOrdem = ({ campo, direcao }: EstadoOrdenacao) => aplicarFiltros({
    balancoOrdemCampo: campo || null, balancoOrdemDirecao: campo ? direcao : null,
  });
  const ordenacao: ControleOrdenacao = {
    campo: ordem ?? "", direcao, campos: ORDENAVEIS, mudar: mudarOrdem,
    restaurar: () => mudarOrdem({ campo: "", direcao: "asc" }),
  };
  const bancos = erro ? [] : [...(dadosPeriodo?.bancos ?? []), banco];
  const filtros = useFiltrosBalanco({ bancos, busca, banco, tipo: tipo ?? "", aoEditar: aplicarFiltros, ordenacao });
  const resumo = dados ?? dadosFiltrados;
  const pontos = resumo?.serie;
  const serie = useMemo(() => pontos ? serieBalanco(pontos, inicio, fim) : [], [pontos, inicio, fim]);
  const recebido = resumo ? totalEmCentavos(resumo.totais.entradas) : 0n;
  const pago = resumo ? totalEmCentavos(resumo.totais.saidas) : 0n;
  const resultadoCaixa = recebido - pago;
  const tabela = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!foco || !dados) return;
    const elementos = tabela.current?.querySelectorAll<HTMLElement>("[data-ancora]");
    const alvo = Array.from(elementos ?? []).find(elemento => elemento.dataset.ancora === foco);
    alvo?.focus();
  }, [foco, dados]);

  const abrir = (item: LancamentoBalanco) => {
    if (!dados) return;
    const alteracoes: Record<string, string> = { inicio, fim, linha: item.id };
    if (dados.pagina !== pagina) alteracoes.pagina = String(dados.pagina);
    const retorno = editar(alteracoes);
    navegarPara(podeAbrirOperacao && item.operacao
      ? linkOperacaoFinanceira(item.operacao.id, retorno)
      : atualizarUrl({ lancamento: item.id }));
  };

  return <>
    <PageHeader titulo="Balanço" acao={<PeriodoFinanceiroControl inicio={inicio} fim={fim} label="Período do balanço"
      onChange={periodo => aplicarFiltros(periodo)} />} />
    {filtros.secao}
    {erro ? <ConsultaComFalha erro={erro} tentar={tentar} /> : !resumo ?
      <SkeletonListaFinanceira label="Carregando lançamentos do balanço" /> : <>
        <div className="dashboard-indicadores balanco-indicadores balanco-totais" aria-label="Totais do período" aria-live="polite">
          <IndicadorFinanceiro label="Recebido" valorFormatado={formatarTotalBalanco(recebido)} tom="entrada" icon={ArrowDownLeft} />
          <IndicadorFinanceiro label="Pago" valorFormatado={formatarTotalBalanco(pago)} tom="saida" icon={ArrowUpRight} />
          <IndicadorFinanceiro label="Resultado de caixa" valorFormatado={formatarTotalBalanco(resultadoCaixa, true)} tom={resultadoCaixa < 0n ? "alerta" : "info"} icon={ArrowLeftRight} />
        </div>
        {!!serie.length && <Panel className="fin-painel balanco-grafico">
          <div className="balanco-grafico-head">
            <h2>{grafico === "line" ? "Entradas e saídas acumuladas" : `Entradas e saídas por ${periodoEmDias(inicio, fim) ? "dia" : "mês"}`}</h2>
            <ChartTypeControl value={grafico} onChange={tipoGrafico => editar({ grafico: tipoGrafico === "line" ? null : tipoGrafico })} label="Tipo de gráfico" />
          </div>
          <EntradaSaidaChart compacto data={serie} tipo={grafico} vocabulario="entradas-saidas" />
        </Panel>}
        {!dados && <span className="sr-only" role="status">Atualizando lançamentos do balanço…</span>}
        <div ref={tabela} aria-busy={!dados || undefined}>
          <Panel className="fin-painel balanco-tabela">
            <CabecalhoTabela titulo="Lançamentos do período" icon={List} />
            {resumo.itens.length ? <>
              <TabelaFinanceira compacta movel={false} rotulo="Lançamentos do balanço" itens={resumo.itens} colunas={colunas}
                chaveDe={item => item.id} ancoraDe={item => item.id} onAbrir={abrir} podeAbrir={() => !!dados}
                ordenacao={ordenacao} filtrosColunas={filtros.colunas} />
              <Paginacao pagina={resumo.pagina} totalPaginas={Math.max(1, Math.ceil(resumo.total / resumo.porPagina))}
                total={resumo.total} porPagina={resumo.porPagina}
                onPagina={nova => editar({ pagina: String(nova), linha: null })} rotulo="Paginação do balanço"
                idSelect="pagina-balanco" substantivo="lançamentos" limiteOpcoes={100} />
            </> : <Empty>{resumo.totalPeriodo
              ? "Nenhum lançamento corresponde à busca e aos filtros selecionados."
              : "Nenhum lançamento no período selecionado."}</Empty>}
          </Panel>
        </div>
      </>}
  </>;
}

function useNomesSitios(ativo: boolean) {
  const [nomes, setNomes] = useState<Map<number, string> | null>(null);
  useEffect(() => {
    if (!ativo) { setNomes(null); return; }
    let vivo = true;
    void listarPropriedades().then(lista => { if (vivo) setNomes(new Map(lista.map(p => [p.id, p.apelido || p.nome]))); }).catch(() => { if (vivo) setNomes(new Map()); });
    return () => { vivo = false; };
  }, [ativo]);
  return nomes;
}

export default function Balanco({ propriedadeId, podeAbrirOperacao }: {
  propriedadeId: number | null;
  podeAbrirOperacao: boolean;
}) {
  const pequena = useTelaPequena(620);
  const sitios = useNomesSitios(propriedadeId == null);
  // Todos os sítios: cada linha mostra o sítio do lançamento.
  const base = useMemo(() => {
    const base = pequena ? COLUNAS_CELULAR : COLUNAS;
    if (!sitios) return base;
    const sitio: ColunaTabela<LancamentoBalanco> = { chave: "sitio", titulo: "Sítio", larguraMinima: 100, celula: item => sitios.get(item.propriedadeId) ?? "Não informado" };
    return pequena ? base : [base[0], sitio, ...base.slice(1)];
  }, [pequena, sitios]);
  const colunas = podeAbrirOperacao ? base.map(coluna => coluna.chave === "operacao" ? {
    ...coluna, celula: (item: LancamentoBalanco) => <>{coluna.celula(item)}
      <OperacoesConciliadasFolha itens={item.operacoesFolha} origem={item.operacao?.id} propriedadeId={item.propriedadeId}
        retorno={atualizarUrl({ linha: item.id, lancamento: null })} />
    </>,
  } : coluna) : base;
  const { estado, editar } = useEstadoBalanco();
  return <PaginaFinanceira colorida>
    {estado.lancamento ? <DetalheBalanco id={estado.lancamento} foco={estado.foco} propriedadeId={propriedadeId} podeAbrirOperacao={podeAbrirOperacao} colunas={colunas} /> :
      <ListaBalanco propriedadeId={propriedadeId} podeAbrirOperacao={podeAbrirOperacao} estado={estado} editar={editar} colunas={colunas} />}
  </PaginaFinanceira>;
}

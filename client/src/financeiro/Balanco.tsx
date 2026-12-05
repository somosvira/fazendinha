import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, List } from "lucide-react";
import { BuscaLista } from "../components/BuscaLista";
import { ChartTypeControl, EntradaSaidaChart, type ChartType } from "../components/charts";
import { Button } from "../components/ui/button";
import { getHoje } from "../lib/hoje";
import { navegarPara } from "../router";
import {
  chaveBanco, descricaoLancamento, efeitoLancamento, filtrarLancamentos, moedaComSinal,
  periodoEmDias, rotuloBanco, rotuloParcela, serieBalanco, TIPOS_BALANCO, tituloLancamento, totaisBalanco,
} from "./balanco-calculos";
import { BarraConsulta } from "./BarraConsulta";
import { SkeletonListaFinanceira } from "./CarregamentoFinanceiro";
import { brl, CabecalhoTabela, dataBR, Destaques, Empty, ErrorBox, Metric, PageHeader, PaginaFinanceira, Paginacao, Panel, TabelaFinanceira, type ColunaTabela } from "./financeiro-ui";
import { filtrosDasColunas, type CampoConsulta } from "./FiltroColunaConsulta";
import { TIPOS_TRANSACAO } from "./lib/parceiros";
import { periodoInicial } from "./lib/periodo";
import { periodoMes } from "./lib/relatorios";
import { linkOperacaoFinanceira } from "./navegacao";
import { listarLancamentosBalanco, obterDetalheLancamentoBalanco, type LancamentoBalanco } from "./novo-api";
import { useOrdenacaoTabela, type DefinicaoOrdenacao } from "./OrdenarConsulta";
import { CampoFiltro } from "./PainelFiltros";
import { PeriodoFinanceiroControl } from "./PeriodoFinanceiroControl";
import { SelectCampo } from "./SelectCampo";
import { useRascunhoConsulta } from "./useRascunhoConsulta";
import { useTelaPequena } from "./useTelaPequena";
import "./balanco.css";

const ROTA_BALANCO = "/financeiro/balanco";
const POR_PAGINA = 15;
const FILTROS_INICIAIS = { banco: "", tipo: "" };
const ORDENAVEIS: DefinicaoOrdenacao<LancamentoBalanco>[] = [
  { chave: "data", rotulo: "Data", tipo: "data", obter: item => item.data },
  { chave: "valor", rotulo: "Valor", tipo: "numero", obter: efeitoLancamento },
  { chave: "operacao", rotulo: "Lançamento", tipo: "texto", obter: tituloLancamento },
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
  const tipo = TIPOS_BALANCO.find(valor => valor === parametros.get("tipo")) ?? "";
  const banco = parametros.get("banco") ?? "";
  const pagina = Number(parametros.get("pagina"));
  const grafico: ChartType = parametros.get("grafico") === "bar" ? "bar" : "line";
  return {
    periodo, tipo, banco, grafico, busca: parametros.get("busca") ?? "",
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

function useDadosBalanco<T>(chave: string | null, carregar: (signal: AbortSignal) => Promise<T>) {
  const [resultado, setResultado] = useState<{ chave: string; dados: T; erro?: never } |
    { chave: string; erro: string; dados?: never } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const consulta = chave == null ? null : `${chave}:${tentativa}`;
  useEffect(() => {
    if (consulta == null) return;
    const controle = new AbortController();
    carregar(controle.signal).then(dados => {
      if (!controle.signal.aborted) setResultado({ chave: consulta, dados });
    }).catch(erro => {
      if (!controle.signal.aborted) setResultado({ chave: consulta, erro: erro instanceof Error ? erro.message : String(erro) });
    });
    return () => controle.abort();
  }, [consulta, carregar]);
  const atual = resultado?.chave === consulta ? resultado : null;
  return { dados: atual?.dados, erro: atual?.erro, tentar: () => setTentativa(valor => valor + 1) };
}

function useFiltrosBalanco({ itens, busca, banco, tipo, aoEditar, ordenacao }: {
  itens: LancamentoBalanco[];
  busca: string;
  banco: string;
  tipo: string;
  aoEditar: (filtros: Record<string, string | null>) => void;
  ordenacao: ReturnType<typeof useOrdenacaoTabela<LancamentoBalanco>>["controle"];
}) {
  const bancos = Array.from(new Set([...itens.map(item => chaveBanco(item.bancoReferencia)), banco].filter(Boolean)))
    .sort((a, b) => rotuloBanco(a).localeCompare(rotuloBanco(b), "pt-BR"));
  const edicao = useRascunhoConsulta({ banco, tipo }, FILTROS_INICIAIS, novos => aoEditar(novos));
  const campos: CampoConsulta[] = [
    { chave: "banco", ativo: !!banco, limpar: () => edicao.editar("banco", ""), conteudo:
      <CampoFiltro rotulo="Banco"><SelectCampo aria-label="Filtrar por banco de referência" value={edicao.rascunho.banco} onValueChange={valor => edicao.editar("banco", valor)}>
        <option value="">Todos os bancos</option>
        {bancos.map(valor => <option key={valor} value={valor}>{rotuloBanco(valor)}</option>)}
      </SelectCampo></CampoFiltro> },
    { chave: "tipo", colunas: ["operacao"], ativo: !!tipo, limpar: () => edicao.editar("tipo", ""), conteudo:
      <CampoFiltro rotulo="Tipo de lançamento"><SelectCampo aria-label="Filtrar por tipo de lançamento" value={edicao.rascunho.tipo} onValueChange={valor => edicao.editar("tipo", valor)}>
        <option value="">Todos os tipos</option>
        {TIPOS_BALANCO.map(valor => <option key={valor} value={valor}>{TIPOS_TRANSACAO[valor]}</option>)}
      </SelectCampo></CampoFiltro> },
  ];
  const criterios = [
    ...(banco ? [{ id: "banco", rotulo: `Banco: ${rotuloBanco(banco)}`, limpar: () => aoEditar({ banco: null }) }] : []),
    ...(tipo ? [{ id: "tipo", rotulo: `Tipo de lançamento: ${TIPOS_TRANSACAO[tipo]}`, limpar: () => aoEditar({ tipo: null }) }] : []),
  ];
  return {
    secao: <section aria-label="Consulta do balanço" className="balanco-consulta">
      <BarraConsulta ordenacao={ordenacao} campos={campos} edicaoFiltros={edicao} criterios={criterios}
        onLimpar={() => aoEditar({ banco: null, tipo: null, busca: null })}>
        <BuscaLista rotulo="Buscar no balanço" placeholder="Buscar lançamento, banco ou data" valor={busca} onChange={valor => aoEditar({ busca: valor })} />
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
  const voltar = <div className="balanco-voltar"><Button asChild variant="outline"><a href={linkVoltar} onClick={navegarPeloLink}><ArrowLeft size={16} aria-hidden />Voltar ao balanço</a></Button></div>;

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
        <Panel className="fin-painel balanco-detalhe">
          <Destaques itens={[
            { rotulo: "Valor do lançamento", valor: <ValorLancamento item={item} /> },
            { rotulo: "Banco", valor: bancoDoItem(item) },
          ]} />
          {item.descricao && item.descricao !== tituloLancamento(item) && <p className="balanco-descricao">{item.descricao}</p>}
          {!!item.parcelas.length && <dl className="balanco-parcelas">{item.parcelas.map(parcela =>
            <div key={parcela.id}><dt>{rotuloParcela(parcela)}</dt><dd>{brl(parcela.valorLiquidado)}{item.tipo === "REVERSAO" ? " estornados" : ""} de {brl(parcela.valorOriginal)}</dd></div>
          )}</dl>}
        </Panel>
        {operacao && <Panel className="fin-painel balanco-detalhe">
          <Destaques itens={[
            { rotulo: "Valor da operação", valor: brl(operacao.valorTotal) },
            { rotulo: entrada ? "Recebido na operação" : "Pago na operação", valor: brl(operacao.valorRealizado) },
            { rotulo: entrada ? "A receber" : "A pagar", valor: brl(operacao.saldoPendente) },
          ]} />
        </Panel>}
        <Panel className="fin-painel balanco-tabela">
          <CabecalhoTabela titulo={operacao ? "Lançamentos da operação" : "Histórico do lançamento avulso"} icon={List} />
          <TabelaFinanceira compacta rotulo={operacao ? "Lançamentos da operação" : "Histórico do lançamento avulso"}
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
  const { periodo: { inicio, fim }, grafico, busca, banco, tipo, foco } = estado;
  const carregar = useCallback((signal: AbortSignal) => listarLancamentosBalanco(inicio, fim, propriedadeId, signal), [inicio, fim, propriedadeId]);
  const { dados, erro, tentar } = useDadosBalanco(`${propriedadeId}:${inicio}:${fim}`, carregar);
  const ordem = useOrdenacaoTabela(ORDENAVEIS, "balancoOrdem", () => editar({ pagina: null, linha: null }));
  const aplicarFiltros = (filtros: Record<string, string | null>) => editar({ ...filtros, pagina: null, linha: null });
  const filtros = useFiltrosBalanco({ itens: dados ?? [], busca, banco, tipo, aoEditar: aplicarFiltros, ordenacao: ordem.controle });
  const filtrados = useMemo(() => filtrarLancamentos(dados ?? [], { busca, banco, tipo }), [dados, busca, banco, tipo]);
  const totais = useMemo(() => totaisBalanco(filtrados), [filtrados]);
  const serie = useMemo(() => serieBalanco(filtrados, inicio, fim), [filtrados, inicio, fim]);
  const ordenados = ordem.ordenar(filtrados);
  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / POR_PAGINA));
  const pagina = Math.min(estado.pagina, totalPaginas);
  const linhas = ordenados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const tabela = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!foco || !dados) return;
    const elementos = tabela.current?.querySelectorAll<HTMLElement>("[data-ancora]");
    const alvo = Array.from(elementos ?? []).find(elemento => elemento.dataset.ancora === foco);
    alvo?.focus();
  }, [foco, dados]);

  const abrir = (item: LancamentoBalanco) => {
    const retorno = editar({ inicio, fim, linha: item.id });
    navegarPara(podeAbrirOperacao && item.operacao
      ? linkOperacaoFinanceira(item.operacao.id, retorno)
      : atualizarUrl({ lancamento: item.id }));
  };

  return <>
    <PageHeader titulo="Balanço" acao={<PeriodoFinanceiroControl inicio={inicio} fim={fim} label="Período do balanço"
      onChange={periodo => aplicarFiltros(periodo)} />} />
    {filtros.secao}
    {erro ? <ConsultaComFalha erro={erro} tentar={tentar} /> : !dados ?
      <SkeletonListaFinanceira label="Carregando lançamentos do balanço" /> : <>
        <div className="balanco-totais" aria-label="Totais do período" aria-live="polite">
          <Metric compacto label="Recebido" valor={brl(totais.entradas / 100)} tom="entrada" icon={ArrowDownLeft} />
          <Metric compacto label="Pago" valor={brl(totais.saidas / 100)} tom="saida" icon={ArrowUpRight} />
          <Metric compacto label="Resultado de caixa" valor={moedaComSinal(totais.entradas - totais.saidas)}
            tom={totais.entradas < totais.saidas ? "alerta" : "info"} icon={ArrowLeftRight} />
        </div>
        {!!serie.length && <Panel className="fin-painel balanco-grafico">
          <div className="balanco-grafico-head">
            <h2>{grafico === "line" ? "Entradas e saídas acumuladas" : `Entradas e saídas por ${periodoEmDias(inicio, fim) ? "dia" : "mês"}`}</h2>
            <ChartTypeControl value={grafico} onChange={tipoGrafico => editar({ grafico: tipoGrafico === "line" ? null : tipoGrafico })} label="Tipo de gráfico" />
          </div>
          <EntradaSaidaChart compacto data={serie} tipo={grafico} vocabulario="entradas-saidas" />
        </Panel>}
        <div ref={tabela}>
          <Panel className="fin-painel balanco-tabela">
            <CabecalhoTabela titulo="Lançamentos do período" icon={List} />
            {linhas.length ? <>
              <TabelaFinanceira compacta rotulo="Lançamentos do balanço" itens={linhas} colunas={colunas}
                chaveDe={item => item.id} ancoraDe={item => item.id} onAbrir={abrir}
                ordenacao={ordem.controle} filtrosColunas={filtros.colunas} />
              <Paginacao pagina={pagina} totalPaginas={totalPaginas} total={filtrados.length} porPagina={POR_PAGINA}
                onPagina={nova => editar({ pagina: String(nova), linha: null })} rotulo="Paginação do balanço"
                idSelect="pagina-balanco" substantivo="lançamentos" />
            </> : <Empty>{dados.length
              ? "Nenhum lançamento corresponde à busca e aos filtros selecionados."
              : "Nenhum lançamento no período selecionado."}</Empty>}
          </Panel>
        </div>
      </>}
  </>;
}

export default function Balanco({ propriedadeId, podeAbrirOperacao }: {
  propriedadeId: number | null;
  podeAbrirOperacao: boolean;
}) {
  const colunas = useTelaPequena(620) ? COLUNAS_CELULAR : COLUNAS;
  const { estado, editar } = useEstadoBalanco();
  return <PaginaFinanceira colorida>
    {estado.lancamento ? <DetalheBalanco id={estado.lancamento} foco={estado.foco} propriedadeId={propriedadeId} podeAbrirOperacao={podeAbrirOperacao} colunas={colunas} /> :
      <ListaBalanco propriedadeId={propriedadeId} podeAbrirOperacao={podeAbrirOperacao} estado={estado} editar={editar} colunas={colunas} />}
  </PaginaFinanceira>;
}

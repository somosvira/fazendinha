import { useTelaPequena } from "./useTelaPequena";
import { revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";
import { compromissoEmAberto } from "./lib/compromissos";
import { LimiteCarregamentoArea } from "@/components/LimiteCarregamentoArea";
import { EsqueletoFormulario, EsqueletoTabela } from "@/components/Esqueleto";
import { SubTabs } from "../components/SubTabs";
import { modoDoSitio } from "./lib/modo-financeiro";
import { limparCachePendenteContexto } from "./cacheCadastroAnimal";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { useOrdenacaoTabela } from "./OrdenarConsulta";
import { BarraConsulta, type CriterioConsulta } from "@/financeiro/BarraConsulta";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button as UiButton } from "@/components/ui/button";
import { useRascunhoConsulta } from "./useRascunhoConsulta";
import { PainelFiltros } from "./PainelFiltros";
import { CamposFiltroOperacoes, FiltroColunaOperacoes, FILTROS_OPERACOES_VAZIOS, CAMPOS_FILTROS_OPERACOES, IMPACTOS_OPERACAO, limparCampoOperacoes, validarFiltrosOperacoes, atendeValorOperacao, type EfeitoFiltro, type FiltrosOperacoes, type CampoFiltroOperacoes } from "./FiltrosOperacoes";
import { ImpactosOperacao, ParcelasOperacao, ParceiroOperacao } from "./ContextoOperacao";
import "./operacoes-consulta.css";
import { Input } from "@/components/ui/input";
import { podeVerValoresFinanceiros } from "./permissoes";
import { normalizarBuscaFinanceira } from "./ListaCadastroFinanceiro";
import { AtualizandoFinanceiro, SkeletonOperacao } from "./CarregamentoFinanceiro";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MoreHorizontal, FilePenLine, Plus, Search, Settings2 } from "lucide-react";
import { PeriodoFinanceiroControl } from "./PeriodoFinanceiroControl";
import { periodoInicial } from "./lib/periodo";
import { entradaDeNovaOperacao, isNovaOperacaoFinanceira, parseOperacaoFinanceiraId, URL_NOVA_OPERACAO } from "../router";
import { descartarRascunhoOperacao, listarOperacoes, obterConfiguracoesFinanceiras, obterRascunhoOperacao, type ConfiguracoesFinanceiras, type Operacao, type CoberturaModosFinanceiros } from "./novo-api";
import { enfileirarSalvamentoRascunho, useRascunhoAtivo } from "./rascunhoAtivo";
import { GerenciarProcedimentosServico, podeGerenciarProcedimentosServico } from "../pecuaria/rebanho/sanidade/GerenciarProcedimentosServico";
import { codigoOperacao } from "../estoque/navegacao";
import { navegarPara } from "../router";
import { CaminhoOperacoes } from "./CaminhoOperacoes";
import { linkOperacaoFinanceira, validarRetornoInterno } from "./navegacao";
import { useColunaSitio } from "../components/colunaSitio";
import { brl, Button, type ColunaTabela, type LinhaMovel, dataBR, Empty, ErrorBox, PageHeader, PaginaCarregando, PaginaFinanceira, Paginacao, Panel, StatusPill, TabelaFinanceira, TIPO_OPERACAO } from "./financeiro-ui";

const carregarFormulario = () => import("./FormOperacao");
const FormOperacao = lazy(() => carregarFormulario().then(m => ({ default: m.FormOperacao })));
const OperacaoFinanceiraDetalhe = lazy(() => import("./OperacaoFinanceiraDetalhe").then(m => ({ default: m.OperacaoFinanceiraDetalhe })));
const TransacoesAvulsas = lazy(() => import("./TransacoesAvulsas").then(m => ({ default: m.TransacoesAvulsas })));

/** Devolução também liga animais, mas retira do rebanho em vez de cadastrar. */
const temAnimais = (operacao: Operacao) => operacao.tipo !== "DEVOLUCAO" && operacao.itens.some((item) => !!item.animalId);

function possuiEfeito(operacao: Operacao, filtro: EfeitoFiltro) {
  if (filtro === "TODOS") return true;
  const transacoes = operacao.transacoes.filter((item) => item.tipo !== "REVERSAO");
  if (filtro === "ESTOQUE") return operacao.movimentosEstoque.length > 0;
  if (filtro === "PAGAMENTO") return transacoes.some((item) => item.tipo === "PAGAMENTO");
  if (filtro === "RECEBIMENTO") return transacoes.some((item) => item.tipo === "RECEBIMENTO");
  if (filtro === "TRANSFERENCIA") return transacoes.some((item) => item.tipo === "TRANSFERENCIA");
  if (filtro === "A_PAGAR") return operacao.compromissos.some((item) => item.tipo === "PAGAR" && compromissoEmAberto(item));
  if (filtro === "A_RECEBER") return operacao.compromissos.some((item) => item.tipo === "RECEBER" && compromissoEmAberto(item));
  if (filtro === "ANIMAIS") return temAnimais(operacao);
  return !operacao.movimentosEstoque.length && !transacoes.length && !operacao.compromissos.length && !temAnimais(operacao);
}

const inicioMes = () => { const data = new Date(); return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-01`; };
const hojeLocal = () => { const data = new Date(); return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`; };
const EFEITOS_FILTRO = Object.keys(IMPACTOS_OPERACAO);
/** Acesso pela rastreabilidade da Base financeira (?efeito=SEM_EFEITOS). */
const efeitoInicial = (): EfeitoFiltro => {
  const valor = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("efeito");
  return (EFEITOS_FILTRO as string[]).includes(valor ?? "") ? (valor as EfeitoFiltro) : "TODOS";
};
/* Colunas da lista de operações. `alinhamento` vale para o cabeçalho, para a
 * célula e para o valor no cartão — não há como cabeçalho e conteúdo divergirem. */
const COLUNAS: ColunaTabela<Operacao>[] = [
  { chave: "data", titulo: "Data", larguraMinima: 104, celula: (operacao) => <span className="whitespace-nowrap text-ink-3">{dataBR(operacao.data)}</span> },
  { chave: "operacao", titulo: "Operação", larguraMinima: 250, principal: true, celula: (operacao) => <><strong className="break-words">{operacao.descricao || TIPO_OPERACAO[operacao.tipo]}</strong><div className="mt-1 text-xs text-ink-3">{codigoOperacao(operacao.numero)}</div></> },
  { chave: "tipo", titulo: "Tipo de operação", larguraMinima: 180, celula: (operacao) => <span className="break-words text-ink-2">{TIPO_OPERACAO[operacao.tipo] ?? operacao.tipo}</span> },
  { chave: "parceiro", titulo: "Parceiro", larguraMinima: 220, celula: (operacao) => <ParceiroOperacao parceiro={operacao.parceiro} /> },
  { chave: "efeitos", titulo: "Impacto gerado", larguraMinima: 180, celula: (operacao) => <ImpactosOperacao operacao={operacao} /> },
  { chave: "status", titulo: "Status", larguraMinima: 105, celula: (operacao) => <StatusPill status={operacao.status} /> },
  { chave: "valor", titulo: "Valor", alinhamento: "direita", larguraMinima: 112, celula: (operacao) => <strong className="whitespace-nowrap font-semibold">{operacao.valorTotal == null ? "—" : brl(operacao.valorTotal)}</strong> },
];

export function OperacoesFinanceiras({ podeLancar = true, podeVerValores = true, cobertura }: { podeLancar?: boolean; podeVerValores?: boolean; cobertura?: CoberturaModosFinanceiros | null }) {
  const buscaCompacta = useTelaPequena(639);
  const privacidade = usePrivacidadeFinanceira();
  const revisaoModo = revisaoFinanceira(privacidade);
  const revisaoAtual = useRef(revisaoModo);
  revisaoAtual.current = revisaoModo;
  const pedidos = useRef(0);
  const ultimaConsultaRascunho = useRef<{ contexto: string; formulario: boolean } | null>(null);
  const [revisaoDados, setRevisaoDados] = useState(0);
  const podeRascunho = podeVerValoresFinanceiros();
  const [carregou, setCarregou] = useState(false);
  const [itens, setItens] = useState<Operacao[]>([]); const [config, setConfig] = useState<ConfiguracoesFinanceiras | null>(null); const { rascunho, recuperacao } = useRascunhoAtivo(); const [form, setForm] = useState(() => typeof window !== "undefined" && isNovaOperacaoFinanceira(window.location.pathname)); const [operacaoBase, setOperacaoBase] = useState<Operacao | null>(null); const [loading, setLoading] = useState(true); const [erro, setErro] = useState<string | null>(null);
  // Em criação/correção o editor baixa em paralelo com os cadastros e o rascunho.
  // Uma falha de importação é apresentada pelo limite local ao montar o formulário.
  useEffect(() => {
    if (form && podeLancar) void carregarFormulario().catch(() => undefined);
  }, [form, podeLancar]);
  const [configTemCadastro, setConfigTemCadastro] = useState(false);
  const [iniciandoNova, setIniciandoNova] = useState(false);
  const [servicoGerenciado, setServicoGerenciado] = useState<Operacao | null>(null);
  const [busca, setBusca] = useState(""); const [status, setStatus] = useState("TODOS"); const [tipo, setTipo] = useState("TODOS"); const [efeito, setEfeito] = useState<EfeitoFiltro>(efeitoInicial); const [inicio, setInicio] = useState(() => periodoInicial({ inicio: inicioMes(), fim: hojeLocal() }).inicio); const [fim, setFim] = useState(() => periodoInicial({ inicio: inicioMes(), fim: hojeLocal() }).fim);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(15);
  const colunaSitio = useColunaSitio();
  const ordem = useOrdenacaoTabela<Operacao>([{ chave: "data", rotulo: "Data", tipo: "data", obter: o => o.data }, { chave: "operacao", rotulo: "Número da operação", tipo: "numero", obter: o => o.numero }, ...(podeRascunho ? [{ chave: "valor", rotulo: "Valor", tipo: "numero" as const, obter: (o: Operacao) => o.valorTotal }] : [])], "ordemOperacoes", () => setPagina(1));
  const [parceiroId, setParceiroId] = useState("TODOS");
  const [minimo, setMinimo] = useState("");
  const [maximo, setMaximo] = useState("");
  const [modalFiltros, setModalFiltros] = useState(false);
  const filtros: FiltrosOperacoes = { busca, inicio, fim, tipo, efeito, status, parceiroId, minimo, maximo };
  const aplicarFiltros = (valores: FiltrosOperacoes) => {
    setBusca(valores.busca); setInicio(valores.inicio); setFim(valores.fim); setTipo(valores.tipo); setEfeito(valores.efeito);
    setStatus(valores.status); setParceiroId(valores.parceiroId); setMinimo(valores.minimo); setMaximo(valores.maximo); setPagina(1);
  };
  const edicaoFiltros = useRascunhoConsulta(filtros, { ...FILTROS_OPERACOES_VAZIOS, inicio, fim }, aplicarFiltros);
  const erroFiltros = validarFiltrosOperacoes(edicaoFiltros.rascunho);
  const parceiros = useMemo(() => [...new Map(itens.flatMap(op => op.parceiro ? [[op.parceiro.id, op.parceiro] as const] : [])).values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [itens]);
  const limiteValor = useMemo(() => itens.reduce((maior, op) => op.valorTotal != null && Number.isFinite(Number(op.valorTotal)) ? Math.max(maior, Number(op.valorTotal)) : maior, 1), [itens]);
  const ativos: Record<CampoFiltroOperacoes, boolean> = { data: !!inicio || !!fim, operacao: !!busca, tipo: tipo !== "TODOS", efeitos: efeito !== "TODOS", status: status !== "TODOS", parceiro: parceiroId !== "TODOS", valor: !!minimo.trim() || !!maximo.trim() };
  const criterios: CriterioConsulta[] = [
    ...(ativos.tipo ? [{ id: "tipo", rotulo: `Tipo: ${TIPO_OPERACAO[tipo] ?? tipo}`, limpar: () => { setTipo("TODOS"); setPagina(1); } }] : []),
    ...(ativos.parceiro ? [{ id: "parceiro", rotulo: `Parceiro: ${parceiroId === "SEM" ? "Sem parceiro" : parceiros.find(p => p.id === parceiroId)?.nome ?? "Selecionado"}`, limpar: () => { setParceiroId("TODOS"); setPagina(1); } }] : []),
    ...(ativos.efeitos ? [{ id: "impacto", rotulo: `Impacto: ${IMPACTOS_OPERACAO[efeito]}`, limpar: () => { setEfeito("TODOS"); setPagina(1); } }] : []),
    ...(ativos.status ? [{ id: "status", rotulo: `Status: ${status === "CONFIRMADA" ? "Confirmada" : "Cancelada"}`, limpar: () => { setStatus("TODOS"); setPagina(1); } }] : []),
    ...(ativos.valor ? [{ id: "valor", rotulo: `Valor: ${minimo || "0"} a ${maximo || "sem máximo"}`, limpar: () => { setMinimo(""); setMaximo(""); setPagina(1); } }] : []),
  ];

  useEffect(() => {
    if (window.location.pathname !== "/financeiro/operacoes") return;
    const url = new URL(window.location.href);
    efeito === "TODOS" ? url.searchParams.delete("efeito") : url.searchParams.set("efeito", efeito);
    const alvo = url.pathname + url.search + url.hash;
    if (alvo !== window.location.pathname + window.location.search + window.location.hash) window.history.replaceState(window.history.state, "", alvo);
  }, [efeito]);
  const [visao, setVisao] = useState<"operacoes" | "avulsos">(() => new URLSearchParams(window.location.search).get("visao") === "avulsos" ? "avulsos" : "operacoes");
  const [detalheId, setDetalheId] = useState<string | null>(() => typeof window === "undefined" ? null : parseOperacaoFinanceiraId(window.location.pathname));
  const [retorno, setRetorno] = useState(() => validarRetornoInterno(new URLSearchParams(window.location.search).get("returnTo")));
  // O rascunho vem da store compartilhada (a mesma do atalho da sidebar):
  // obterRascunhoOperacao a atualiza, e cada autosave também.
  const carregar = useCallback(async (vigente: () => boolean = () => true) => {
    const pedido = ++pedidos.current;
    const revisao = revisaoAtual.current;
    const atual = () => vigente() && pedido === pedidos.current;
    setLoading(true); setErro(null);
    const carregarConfig = async () => {
      if (!podeLancar) return null;
      const cfg = await obterConfiguracoesFinanceiras(undefined, undefined, form ? "cadastro" : "nenhum");
      if (atual() && podeRascunho && visao === "operacoes" && cfg.propriedadeIdDestino !== null) {
        const contexto = JSON.stringify([revisao, inicio, fim, cfg.propriedadeIdDestino]);
        const anterior = ultimaConsultaRascunho.current;
        // A troca de projeção usa o rascunho já atualizado pela store, inclusive após autosave.
        if (anterior?.contexto !== contexto || anterior.formulario === form) {
          await obterRascunhoOperacao(cfg.propriedadeIdDestino);
        }
        if (atual()) ultimaConsultaRascunho.current = { contexto, formulario: form };
      }
      return cfg;
    };
    try {
      const [ops, cfg] = await Promise.all([
        visao === "operacoes" ? listarOperacoes({ inicio, fim }) : Promise.resolve([]),
        carregarConfig(),
      ]);
      if (atual()) { setItens(ops); setRevisaoDados(revisao); setConfig(cfg); setConfigTemCadastro(form && cfg !== null); }
    } catch (e) { if (atual()) setErro(e instanceof Error ? e.message : String(e)); }
    finally { if (atual()) { setLoading(false); setCarregou(true); } }
  }, [inicio, fim, podeLancar, podeRascunho, visao, form]);
  useEffect(() => { let ativo = true; void carregar(() => ativo); return () => { ativo = false; }; }, [carregar, revisaoModo]);
  useEffect(() => {
    const onPop = (evento: PopStateEvent) => {
      setVisao(new URLSearchParams(window.location.search).get("visao") === "avulsos" ? "avulsos" : "operacoes");
      const abriuFormulario = isNovaOperacaoFinanceira(window.location.pathname);
      setDetalheId(parseOperacaoFinanceiraId(window.location.pathname)); setForm(abriuFormulario);
      setRetorno(validarRetornoInterno(new URLSearchParams(window.location.search).get("returnTo")));
      // Atalhos para o rascunho (sidebar, Compromissos) substituem uma correção em curso.
      if (!abriuFormulario || entradaDeNovaOperacao(evento.state)) setOperacaoBase(null);
    };
    window.addEventListener("popstate", onPop); return () => window.removeEventListener("popstate", onPop);
  }, []);
  const filtradasBase = useMemo(() => itens.filter((operacao) => (status === "TODOS" || operacao.status === status) && (tipo === "TODOS" || operacao.tipo === tipo) && possuiEfeito(operacao, efeito) && (parceiroId === "TODOS" || (parceiroId === "SEM" ? !operacao.parceiro : operacao.parceiro?.id === parceiroId)) && atendeValorOperacao(operacao.valorTotal, minimo, maximo) && `${operacao.descricao} ${operacao.parceiro?.nome} ${operacao.id} ${operacao.numero} ${codigoOperacao(operacao.numero)}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").includes(normalizarBuscaFinanceira(busca))), [itens, busca, status, tipo, efeito, parceiroId, minimo, maximo]);
  const filtradas = ordem.ordenar(filtradasBase);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const operacoesDaPagina = filtradas.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);
  const colunasFiltradas = COLUNAS.map(coluna => {
    const campo = coluna.chave as CampoFiltroOperacoes;
    if (campo === "efeitos") coluna = { ...coluna, celula: operacao => <ImpactosOperacao operacao={operacao} revisaoDados={revisaoDados} /> };
    if (campo === "data" || campo === "operacao" || (campo === "valor" && !podeVerValoresFinanceiros())) return coluna;
    return { ...coluna, cabecalho: <FiltroColunaOperacoes titulo={coluna.titulo} ativo={ativos[campo]} iniciar={edicaoFiltros.iniciar} aplicar={edicaoFiltros.aplicar} limpar={() => { const novos = limparCampoOperacoes(edicaoFiltros.rascunho, campo); for (const chave of Object.keys(novos) as (keyof FiltrosOperacoes)[]) edicaoFiltros.editar(chave, novos[chave]); }} erro={erroFiltros}><CamposFiltroOperacoes campo={campo} valores={edicaoFiltros.rascunho} editar={edicaoFiltros.editar} parceiros={parceiros} limiteValor={limiteValor} podeVerValores={podeVerValoresFinanceiros()} compacto /></FiltroColunaOperacoes> };
  });
  const colunasComSitio: ColunaTabela<Operacao>[] = colunaSitio.mostrar
    ? [...colunasFiltradas.slice(0, 2), { chave: "sitio", titulo: "Sítio", larguraMinima: 140, celula: (operacao) => <span className="break-words text-ink-2">{colunaSitio.nome(operacao.propriedadeId)}</span> }, ...colunasFiltradas.slice(2)]
    : colunasFiltradas;
  const colunas: ColunaTabela<Operacao>[] = podeLancar && podeGerenciarProcedimentosServico() && operacoesDaPagina.some(op => op.tipo === "SERVICO" && op.status === "CONFIRMADA" && op.propriedadeId) ? [...colunasComSitio, { chave: "acoes", titulo: "", larguraMinima: 48, acoes: true, celula: op => op.tipo === "SERVICO" && op.status === "CONFIRMADA" && op.propriedadeId ? <DropdownMenu><DropdownMenuTrigger asChild><UiButton type="button" variant="ghost" size="icon" aria-label={`Ações ${codigoOperacao(op.numero)}`} onClick={evento => evento.stopPropagation()}><MoreHorizontal /></UiButton></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem onClick={evento => evento.stopPropagation()} onSelect={() => setServicoGerenciado(op)}>Gerenciar procedimentos</DropdownMenuItem></DropdownMenuContent></DropdownMenu> : null }] : colunasComSitio;
  const verValores = podeVerValores && podeVerValoresFinanceiros();
  const anoAtual = String(new Date().getFullYear());
  const buscaPorCodigo = /^(op[ -]*)?\d+$/i.test(busca.trim());
  const resumo: LinhaMovel<Operacao> = {
    titulo: op => op.descricao?.trim() || TIPO_OPERACAO[op.tipo],
    valor: op => verValores && op.valorTotal != null ? brl(op.valorTotal) : null,
    detalhe: op => colunaSitio.mostrar ? colunaSitio.nome(op.propriedadeId) : null,
    estado: op => {
      const data = dataBR(op.data);
      return <>
        <time dateTime={op.data} aria-label={data}>{data.endsWith(anoAtual) ? data.slice(0, 5) : data}</time>
        {buscaPorCodigo && <span>{codigoOperacao(op.numero)}</span>}
        {op.status !== "CONFIRMADA" && <StatusPill status={op.status} />}
      </>;
    },
    acao: op => op.status === "CONFIRMADA" && op.compromissos.length > 0 && <ParcelasOperacao operacao={op} verValores={verValores} />,
  };
  useEffect(() => { if (pagina !== paginaAtual) setPagina(paginaAtual); }, [pagina, paginaAtual]);
  const abrirDetalhe = (id: string, substituirFormulario = false) => {
    const origem = retorno ?? (window.location.pathname === "/financeiro/operacoes" ? window.location.pathname + window.location.search : null);
    const destino = linkOperacaoFinanceira(id, origem ?? undefined);
    if (substituirFormulario) window.history.replaceState(null, "", destino);
    else window.history.pushState(null, "", destino);
    setRetorno(origem); setDetalheId(id); setForm(false);
  };
  const voltar = () => { if (retorno) { navegarPara(retorno); return; } window.history.pushState(null, "", "/financeiro/operacoes"); setDetalheId(null); };
  const abrirFormulario = (base: Operacao | null = null) => { window.history.pushState(null, "", URL_NOVA_OPERACAO); setDetalheId(null); setOperacaoBase(base); setForm(true); };
  const abrirNovaOperacao = async () => {
    setIniciandoNova(true); setErro(null);
    try {
      if (podeRascunho && (rascunho || recuperacao)) await enfileirarSalvamentoRascunho(() => descartarRascunhoOperacao(recuperacao?.propriedadeId ?? rascunho?.propriedadeId ?? config?.propriedadeIdDestino ?? undefined));
      limparCachePendenteContexto();
      abrirFormulario();
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    finally { setIniciandoNova(false); }
  };
  const continuarRascunho = () => abrirFormulario();
  const corrigir = (operacao: Operacao) => abrirFormulario(operacao);

  const rotuloVoltar = retorno?.startsWith("/financeiro/gastos-recorrentes") ? "Voltar para Folha de pagamento"
    : retorno?.startsWith("/gestao/pessoas/") ? "Voltar para Pessoas"
    : retorno?.startsWith("/estoque/produtos/") ? "Voltar ao produto"
    : retorno?.startsWith("/financeiro/balanco") ? "Voltar ao Balanço"
    : retorno?.startsWith("/pecuaria/rebanho/sanidade") ? "Voltar à Sanidade"
    : retorno?.startsWith("/estoque") ? "Voltar ao Estoque" : undefined;
  if (detalheId != null) return <LimiteCarregamentoArea contexto={detalheId}>
    <Suspense fallback={<SkeletonOperacao />}>
      <OperacaoFinanceiraDetalhe operacaoId={detalheId} onVoltar={voltar} urlVoltar={retorno ?? "/financeiro/operacoes"} rotuloVoltar={rotuloVoltar} onAbrir={abrirDetalhe} onCorrigir={corrigir} podeLancar={podeLancar} cobertura={config ?? cobertura} config={config} />
    </Suspense>
  </LimiteCarregamentoArea>;
  if (loading && !carregou) return <PaginaCarregando label="Carregando operações" />;
  const parametrosUrl = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const pilotoLocal = import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const arremateSimulado = pilotoLocal && podeRascunho && getPropriedadeAtiva() != null && !operacaoBase && parametrosUrl.get("simulacao") === "erural";
  const compromissoInicial = parametrosUrl.get("compromisso");
  // Atalho do Estoque: /financeiro/operacoes/nova?tipo=AJUSTE_ESTOQUE&produto=<id>.
  const ajusteInicial = !operacaoBase && parametrosUrl.get("tipo") === "AJUSTE_ESTOQUE";
  const inventarioInicial = !operacaoBase && parametrosUrl.get("tipo") === "INVENTARIO_INICIAL";
  const compraInicial = !operacaoBase && parametrosUrl.get("tipo") === "COMPRA_ESTOQUE" && !!parametrosUrl.get("produto");
  const produtoEstoqueInicial = ajusteInicial || inventarioInicial || compraInicial ? parametrosUrl.get("produto") ?? undefined : undefined;
  const sitioAtalhoTexto = parametrosUrl.get("sitio");
  const sitioAtalhoNumero = sitioAtalhoTexto && /^\d+$/.test(sitioAtalhoTexto) ? Number(sitioAtalhoTexto) : undefined;
  const sitioAtalho = sitioAtalhoNumero && Number.isSafeInteger(sitioAtalhoNumero) && sitioAtalhoNumero <= 2147483647 ? sitioAtalhoNumero : undefined;
  const quantidadeBaseAtalho = parametrosUrl.get("quantidadeBase");
  const quantidadeAtalho = (compraInicial || inventarioInicial) && sitioAtalho && quantidadeBaseAtalho && /^\d+(?:\.\d{1,3})?$/.test(quantidadeBaseAtalho) && Number(quantidadeBaseAtalho) > 0 && Number(quantidadeBaseAtalho) <= 999999999.999 ? quantidadeBaseAtalho : undefined;
  // A chave separa correção de rascunho: trocar de um para o outro remonta o
  // formulário, senão o autosave gravaria os dados da correção no rascunho.
  if (form && !podeLancar) return <PaginaFinanceira colorida><CaminhoOperacoes pagina="Nova operação" /><PageHeader eyebrow="" titulo="Nova operação" descricao="O seu perfil pode consultar operações, mas não pode criar ou corrigir lançamentos." /><ErrorBox erro="Você não tem permissão para lançar operações financeiras." /></PaginaFinanceira>;
  if (form && !configTemCadastro && (loading || !erro)) return <PaginaCarregando label="Carregando cadastros da operação" />;
  if (form && config && configTemCadastro) return <LimiteCarregamentoArea contexto={operacaoBase?.id ?? "nova-operacao"}>
    <Suspense fallback={<EsqueletoFormulario label="Carregando formulário da operação" />}>
      <FormOperacao key={operacaoBase ? `correcao-${operacaoBase.id}` : ajusteInicial ? `ajuste-${produtoEstoqueInicial ?? ""}` : inventarioInicial ? `inventario-${produtoEstoqueInicial ?? ""}` : compraInicial ? `compra-${produtoEstoqueInicial}` : arremateSimulado ? "arremate-erural" : "rascunho"} arremateSimulado={arremateSimulado} config={config} rascunho={operacaoBase ? null : rascunho} operacaoBase={operacaoBase} condicaoInicial={compromissoInicial ? "A_PRAZO" : undefined} tipoInicial={arremateSimulado ? "COMPRA_ANIMAIS" : ajusteInicial ? "AJUSTE_ESTOQUE" : inventarioInicial ? "INVENTARIO_INICIAL" : compraInicial ? "COMPRA_ESTOQUE" : compromissoInicial === "RECEBER" ? "VENDA" : compromissoInicial === "PAGAR" ? "COMPRA_CONSUMO_DIRETO" : undefined} produtoInicial={produtoEstoqueInicial} quantidadeInicial={quantidadeAtalho} sitioEsperado={sitioAtalho} retornoEstoque={(ajusteInicial || inventarioInicial || compraInicial) && retorno?.startsWith("/estoque") ? retorno : undefined} onCorrecaoConfirmada={({ id }) => {
        if (isNovaOperacaoFinanceira(window.location.pathname)) window.history.replaceState(null, "", linkOperacaoFinanceira(id, retorno ?? undefined));
      }} onSalvo={(operacao) => { abrirDetalhe(operacao.id, !!operacaoBase); setOperacaoBase(null); }} />
    </Suspense>
  </LimiteCarregamentoArea>;

  const modos = cobertura ?? config;
  const mostraAvulsos = podeVerValores && (visao === "avulsos" || Object.values(modos?.modosPorPropriedade ?? {}).includes("GASTOS"));
  const sitioAtivo = getPropriedadeAtiva();
  const podeCriarAvulso = podeLancar && modos != null && (sitioAtivo == null
    ? Object.values(modos.modosPorPropriedade ?? {}).includes("GASTOS")
    : modoDoSitio(modos, sitioAtivo) === "GASTOS");
  const abas = mostraAvulsos && <SubTabs ariaLabel="Consultas financeiras" variant="financeiro" tabs={[
    { id: "operacoes", label: "Operações" },
    { id: "avulsos", label: buscaCompacta ? "Avulsos" : "Pagamentos e recebimentos avulsos" },
  ]} active={visao} onSelect={aba => navegarPara(aba === "avulsos" ? "/financeiro/operacoes?visao=avulsos" : "/financeiro/operacoes")} />;
  if (visao === "avulsos" && podeVerValores) return <PaginaFinanceira colorida>
    
    <PageHeader titulo="Operações" />
    {abas}
    <LimiteCarregamentoArea contexto="avulsos">
      <Suspense fallback={<EsqueletoTabela label="Carregando pagamentos e recebimentos avulsos" />}>
        <TransacoesAvulsas config={config} cobertura={modos ?? undefined} podeLancar={podeLancar} podeCriar={podeCriarAvulso} />
      </Suspense>
    </LimiteCarregamentoArea>
  </PaginaFinanceira>;

  const acoesCabecalho = podeLancar ? <div className="flex flex-wrap gap-2">{(rascunho || recuperacao) && <Button secondary onClick={continuarRascunho}><FilePenLine size={16} /> Continuar operação</Button>}<Button className="fin-acao-criar" aria-label={iniciandoNova ? "Iniciando…" : "Nova operação"} disabled={iniciandoNova} onClick={() => { void abrirNovaOperacao(); }}><Plus size={16} /> {iniciandoNova ? "Iniciando…" : buscaCompacta ? "Nova" : "Nova operação"}</Button></div> : undefined;

  return <PaginaFinanceira colorida>
    
    <PageHeader eyebrow="" titulo="Operações" acao={acoesCabecalho} />
    {abas}
    <ErrorBox erro={erro} />
    {erro && <Button secondary disabled={loading} className="mb-4" onClick={() => { void carregar(); }}>Tentar novamente</Button>}
    {recuperacao && <p role="status" className="mb-4 rounded-lg bg-muted p-3 text-sm">{recuperacao.erro ? `Não foi possível salvar: ${recuperacao.erro} As alterações estão preservadas. Continue a operação para tentar novamente.` : "As últimas alterações estão sendo salvas. Você pode continuar a operação."}</p>}
    {/* overflow-clip (não overflow-hidden): overflow-hidden faria deste Panel o
     * contêiner de rolagem do `position: sticky` da barra de TabelaFinanceira,
     * o que a prenderia ao topo do Panel em vez de à viewport. */}
    <Panel className="operacoes-consulta overflow-clip">

      {loading && carregou && <div className="px-4 pt-3"><AtualizandoFinanceiro /></div>}
      <BarraConsulta ordenacao={ordem.controle} criterios={criterios} onLimpar={() => aplicarFiltros({ ...FILTROS_OPERACOES_VAZIOS, inicio, fim })}>
        <label className="fin-filtro-busca relative w-full sm:w-auto"><Search aria-hidden size={16} className="absolute left-3 top-3 text-ink-3" /><Input aria-label="Buscar operações" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder={buscaCompacta ? "Buscar operação" : "Buscar por operação, parceiro ou número"} className="h-[42px] w-full rounded-lg border border-border bg-card py-2.5 pl-9 pr-3 text-sm" /></label>
        <span aria-hidden="true" className="operacoes-divisor-busca" />
        <PeriodoFinanceiroControl inicio={inicio} fim={fim} allowAll showIcon onChange={(periodo) => { setInicio(periodo.inicio); setFim(periodo.fim); setPagina(1); }} />


        <UiButton type="button" variant="outline" className="consulta-mais-filtros operacoes-todos-filtros" aria-haspopup="dialog" aria-expanded={modalFiltros} onClick={() => { edicaoFiltros.iniciar(); setModalFiltros(true); }}><Settings2 size={17} aria-hidden /><span className="consulta-rotulo">Filtros</span>{criterios.length > 0 && <span className="operacoes-filtros-contagem">{criterios.length}</span>}</UiButton>
      </BarraConsulta>
      <div aria-busy={loading} {...(loading ? { inert: "" } : {})}>{erro ? <Empty>Não foi possível carregar as operações.</Empty> : filtradas.length ? <>{<TabelaFinanceira ordenacao={ordem.controle} rotulo="Operações do período" itens={operacoesDaPagina} colunas={colunas} movel={resumo} chaveDe={(operacao) => operacao.id} onAbrir={(operacao) => abrirDetalhe(operacao.id)} compacta barraRolagemSuperior />}
        <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={filtradas.length} porPagina={porPagina} onPorPagina={tamanho => { setPorPagina(tamanho); setPagina(1); }} rotulo="Paginação de operações" substantivo="operações" idSelect="pagina-operacoes" onPagina={setPagina} /></> : <Empty>Nenhuma operação encontrada no período e filtros selecionados.</Empty>}
    </div></Panel>
    <PainelFiltros aberto={modalFiltros} onAbertoChange={setModalFiltros} temFiltros onLimpar={edicaoFiltros.limpar} onAplicar={() => { if (!erroFiltros) { edicaoFiltros.aplicar(); setModalFiltros(false); } }}>
      {CAMPOS_FILTROS_OPERACOES.filter(campo => campo !== "valor" || podeVerValoresFinanceiros()).map(campo => <CamposFiltroOperacoes key={campo} campo={campo} valores={edicaoFiltros.rascunho} editar={edicaoFiltros.editar} parceiros={parceiros} limiteValor={limiteValor} podeVerValores={podeVerValoresFinanceiros()} />)}
      {erroFiltros && <p role="alert" className="col-span-full text-sm text-destructive">{erroFiltros}</p>}
    </PainelFiltros>
    {servicoGerenciado?.propriedadeId && <GerenciarProcedimentosServico key={servicoGerenciado.id} servicoId={servicoGerenciado.id} propriedadeId={servicoGerenciado.propriedadeId} onFechar={() => setServicoGerenciado(null)} onSalvo={() => carregar()} />}
  </PaginaFinanceira>;
}

import { ModalTerrano } from "@/components/ModalTerrano";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { quantidadeLancada } from "./historicoProduto";
import { custoMedioPrincipal, fatorEmbalagem, quantidadePrincipal, nomeEmbalagem, usaEmbalagemPrincipal } from "./unidadesProduto";
import { ReferenciaCatalogoPorEndereco, SeletorCatalogoProduto } from "./CatalogosProdutos";
// Abas antigas dos cadastros auxiliares (fabricantes, classificações, princípios ativos) abrem o Catálogo.
const emEstoque = (s: SaldoDTO) => s.saldo !== 0 || !!s.abaixoMinimo;
const ABAS_CATALOGO = new Set(["catalogo", "fabricantes", "classificacoes-tecnicas", "principios-ativos"]);
import { useTelaPequena } from "@/financeiro/useTelaPequena";
import { useColunaSitio } from "../components/colunaSitio";
import { getUsuario } from "../lib/auth";
import { usePropriedades } from "@/api/propriedades";
import { useConfiguracaoEstoque } from "./useConfiguracaoEstoque";
import { useOrdenacaoTabela } from "@/financeiro/OrdenarConsulta";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button as Botao } from "@/components/ui/button";
import { BuscaLista } from "@/components/BuscaLista";
import { navegarPara, tabToPath } from "../router";
import { podeVerValoresFinanceiros } from "@/financeiro/permissoes";
import { useFiltrosTabelaLocal } from "@/financeiro/useFiltrosTabelaLocal";
import { filtrosDasColunas, type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import "./estoque-theme.css";
import { type ReactNode, lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, PanelsTopLeft, BookOpen, Package, PackageMinus, PackagePlus, Plus, Search, ShoppingBasket, TriangleAlert, Wallet, History, ArrowLeftRight, ChevronDown, MoreHorizontal, SlidersHorizontal, Info } from "lucide-react";
import { IndicadorFinanceiro } from "../financeiro/DashboardResumo";
import "../financeiro/dashboard-grid.css";
import { LinkInterno } from "../components/LinkInterno";
import { rotuloUnidade } from "../lib/unidades";
import { embalagemDoItem, unidadeDeContagem } from "./embalagem";
import { UnidadeContagem } from "./EquivalenciaSaldo";
import { iconeDoProduto } from "./iconeProduto";
import { fmtMoneyExact } from "@/lib/moeda";
import { brl, Button, type ColunaTabela, dataBR, Empty, ErrorBox, PageHeader, PaginaFinanceira, Paginacao, Panel, Pill, SelectFiltro, TabelaFinanceira } from "../financeiro/financeiro-ui";
import type { BaixaSalva, ProdutoInicialBaixa } from "./BaixaEstoque";
import { PeriodoFinanceiroControl } from "../financeiro/PeriodoFinanceiroControl";
import { useSaldos, listarProdutos, listarMovimentos, listarCentrosCusto, type FiltroMovimentos, type PaginaMovimentos, type MovimentoDTO, type OrigemMovimento, type SaldoDTO, type RefDTO } from "./api";
import {
  abrirAjusteEstoque, destinoDoMovimento, hrefFichaDaReposicaoEstoque, hrefReposicaoEstoque,
  lerRecorteReposicaoEstoque, podeAjustarEstoque, podeDarBaixaEstoque,
} from "./navegacao";
import { ReposicaoEstoque } from "./ReposicaoEstoque";
import { Dica } from "@/components/Dica";
import { useConsultaEstoque } from "./useConsultaEstoque";
import { listarReposicao } from "./reposicao";
import { SEM_VINCULO } from "../lib/ids";
import { ROTULO_ORIGEM } from "./rotulos";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { Skeleton } from "../components/ui/skeleton";
import { Esqueleto, EsqueletoMetricasCorpo, EsqueletoFormulario, EsqueletoPagina, EsqueletoLinhas, EsqueletoTabela } from "../components/Esqueleto";
import { ICONES_TABELA } from "@/components/iconesTabela";
import { somenteConsulta } from "../lib/modoApp";

const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const CAMPO = "h-10 w-full min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm";

const TransferirEstoque = lazy(() => import("./TransferirEstoque").then(m => ({ default: m.TransferirEstoque })));
const BaixaEstoque = lazy(() => import("./BaixaEstoque").then(m => ({ default: m.BaixaEstoque })));
const FormProduto = lazy(() => import("../financeiro/FormProduto").then(m => ({ default: m.FormProduto })));
const MovimentoEstoqueModal = lazy(() => import("./MovimentoEstoqueModal").then(m => ({ default: m.MovimentoEstoqueModal })));
const ConferenciaEstoque = lazy(() => import("./ConferenciaEstoque").then(m => ({ default: m.ConferenciaEstoque })));
const AjusteOperacaoEstoque = lazy(() => import("./AjusteOperacaoEstoque").then(m => ({ default: m.AjusteOperacaoEstoque })));

function AbrirFormulario({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: ReactNode }) {
  return <Suspense fallback={
    <ModalTerrano icone={Package} titulo={titulo} onFechar={onFechar}>
      <EsqueletoFormulario label="Carregando formulário" />
    </ModalTerrano>
  }>{children}</Suspense>;
}

const TIPO_MOV: Record<MovimentoDTO["tipo"], { rotulo: string; tom: "green" | "amber" | "blue" }> = {
  ENTRADA: { rotulo: "Entrada", tom: "green" }, SAIDA: { rotulo: "Saída", tom: "amber" }, AJUSTE: { rotulo: "Ajuste", tom: "blue" },
};
// Origens que colocam produto no estoque — alimentam o card "Últimas entradas".
const ORIGENS_ENTRADA: readonly OrigemMovimento[] = ["COMPRA", "INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"];

const ITENS_POR_PAGINA = 15;
const ENTRADAS_EXIBIDAS = 6;

const hrefMaterialGenetico = (id: string) => `/pecuaria/rebanho/cadastros?aba=material-genetico&material=${encodeURIComponent(id)}`;

type Ordem = "nome" | "categoria" | "valor";

function coberturaMinima(s: SaldoDTO) {
  return s.minimoEstoque != null && s.minimoEstoque > 0
    ? (s.saldoDisponivel ?? s.saldo) / s.minimoEstoque : Infinity;
}

function compararPrioridade(a: SaldoDTO, b: SaldoDTO) {
  return Number(b.saldo < 0) - Number(a.saldo < 0) || coberturaMinima(a) - coberturaMinima(b) || a.nome.localeCompare(b.nome, "pt-BR");
}

// Os indicadores resumem todos os saldos retornados para o sítio e o centro de custo. Busca e filtros locais afetam apenas a lista.
function resumirIndicadores(saldos: SaldoDTO[]) {
  let valorTotal = 0, valoresPendentes = 0, valoresConhecidos = 0;
  let nNegativos = 0, nAbaixoMin = 0, nEmEstoque = 0;
  let prioridadeReposicao: SaldoDTO | undefined;
  for (const s of saldos) {
    if (s.saldo < 0) nNegativos++;
    if (s.saldo > 0) nEmEstoque++;
    if (s.abaixoMinimo) nAbaixoMin++;
    if ((s.abaixoMinimo || s.saldo < 0) && (!prioridadeReposicao || compararPrioridade(s, prioridadeReposicao) < 0)) {
      prioridadeReposicao = s;
    }
    // Um cadastro vazio não documenta custo. Saldo positivo a custo zero, sim.
    if (s.saldo === 0) continue;
    if (s.valor == null) valoresPendentes++;
    else if (s.saldo > 0) {
      valoresConhecidos++;
      valorTotal += Math.max(0, s.valor);
    }
  }
  return { valorTotal, valoresPendentes, valoresConhecidos, nNegativos, nAbaixoMin, nEmEstoque, prioridadeReposicao };
}

const detalhesExtras = (s: SaldoDTO) => motivosForaDoDisponivel(s).length > 0 || !!s.consumoVirtual;

/** Por que parte do saldo físico não está disponível: lote vencido, sem validade, fora de lote ou embalagem aberta. */
export function motivosForaDoDisponivel(s: SaldoDTO): string[] {
  if (s.saldoDisponivel == null || Math.abs(s.saldoDisponivel - s.saldo) < 0.0005) return [];
  if (s.saldo < 0) return [`Saldo negativo: ${quantidadePrincipal(s, s.saldo)}`];
  const vencido = s.saldoVencido ?? 0, semValidade = s.saldoValidadeDesconhecida ?? 0;
  const resto = s.saldo - s.saldoDisponivel - vencido - semValidade;
  return [
    vencido > 0.0005 && `${quantidadePrincipal(s, vencido)} ${vencido === 1 ? "vencido" : "vencidos"}`,
    semValidade > 0.0005 && `${quantidadePrincipal(s, semValidade)} sem validade`,
    resto > 0.0005 && `${quantidadePrincipal(s, resto)} ${s.rastrearPartidas ? "sem lote" : "em embalagem aberta"}`,
  ].filter((m): m is string => !!m);
}

// Uma única referência abaixo do nome diferencia apresentações do mesmo produto.
function identificacaoProduto(s: SaldoDTO) {
  const opcoes = [s.apresentacao, unidadeDeContagem(embalagemDoItem(s, s.unidade)), s.categoria?.nome];
  const nome = s.nome.toLocaleLowerCase("pt-BR");
  return opcoes.find(texto => texto?.trim() && !nome.includes(texto.trim().toLocaleLowerCase("pt-BR")))?.trim();
}

function irSemRecarregar(evento: React.MouseEvent<HTMLAnchorElement>) {
  if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
  evento.preventDefault();
  navegarPara(evento.currentTarget.getAttribute("href")!);
}

const LINK_MODAL = "font-medium text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4";

function IconeAbaixoMinimo({ size = 16 }: { size?: number }) {
  return <TriangleAlert data-testid="icone-abaixo-minimo" size={size} aria-hidden="true" className="shrink-0 text-[var(--fin-pendente)]" />;
}

const SEM_SALDOS: SaldoDTO[] = [];
const SEM_MOVIMENTOS: PaginaMovimentos = { itens: [], total: 0 };
function useMovimentos(f: FiltroMovimentos, habilitada = true) {
  const { data, ...consulta } = useConsultaEstoque("movimentos", f, listarMovimentos, SEM_MOVIMENTOS, habilitada);
  return { ...consulta, data: data.itens, total: data.total };
}

export function EstoqueContent({ centroCustoIdInicial, titulo, avisoFiltro, podeVerAvisos = false }: { podeVerAvisos?: boolean; centroCustoIdInicial?: string | null; titulo?: string; avisoFiltro?: string } = {}) {
  const celular = useTelaPequena(639);
  const { data: propriedades, loading: carregandoPropriedades, erro: erroPropriedades, recarregar: recarregarPropriedades } = usePropriedades({ incluirInativos: true });
  const { dados: modoConsultado, carregando: carregandoModo, erro: erroModo, recarregar: recarregarModo } = useConfiguracaoEstoque(true, { exigirAtual: true });
  const configuracao = erroModo || carregandoModo ? null : modoConsultado;
  const erroEscopo = erroModo ? "Não foi possível consultar o modo de estoque." : erroPropriedades;
  const recarregarEscopo = erroModo ? recarregarModo : recarregarPropriedades;
  const estoqueUnico = configuracao?.modo === "UNICO";
  const verValores = podeVerValoresFinanceiros();
  const [produtoCriado, setProdutoCriado] = useState<{ id: string; nome: string; servico?: boolean } | null>(null);
  function primeiraEntrada(id: string, tipo: "COMPRA_ESTOQUE" | "INVENTARIO_INICIAL") {
    const params = new URLSearchParams({ tipo, produto: id, returnTo: `/estoque/produtos/${id}` });
    return `/financeiro/operacoes/nova?${params}`;
  }
  // Estorno e original abrem em modal: navegar trocaria a lista que a pessoa estava lendo.
  const [movimentoAberto, setMovimentoAberto] = useState<{ id: string; propriedadeId?: number | null; unidade?: string } | null>(null);
  const [consultaUrl, setConsultaUrl] = useState(() => window.location.search);
  useEffect(() => { const atualizar = () => setConsultaUrl(window.location.search); window.addEventListener("popstate", atualizar); return () => window.removeEventListener("popstate", atualizar); }, []);
  const urlEstoque = new URLSearchParams(consultaUrl);
  const filtroPrincipio = urlEstoque.get("principioAtivoId") ?? '';
  const filtroFabricante = urlEstoque.get("fabricanteId") ?? '';
  const filtroClassificacao = urlEstoque.get("classificacaoTecnicaId") ?? '';
  const temFiltroCatalogo = !!(filtroPrincipio || filtroFabricante || filtroClassificacao);
  const [idsFiltrados, setIdsFiltrados] = useState<Set<string> | null>(null), [erroCatalogo, setErroCatalogo] = useState<string | null>(null), [cargaCatalogo, setCargaCatalogo] = useState(false);
  const [revisaoFiltro, setRevisaoFiltro] = useState(0);
  useEffect(() => {
    if (!temFiltroCatalogo) { setIdsFiltrados(null); setErroCatalogo(null); setCargaCatalogo(false); return; }
    let vivo = true; setCargaCatalogo(true); setErroCatalogo(null); setIdsFiltrados(new Set());
    listarProdutos({ principioAtivoId: filtroPrincipio || undefined, fabricanteId: filtroFabricante || undefined, classificacaoTecnicaId: filtroClassificacao || undefined }).then(p => { if (vivo) setIdsFiltrados(new Set(p.map(i => i.id))); }).catch(e => { if (vivo) setErroCatalogo(e.message); }).finally(() => { if (vivo) setCargaCatalogo(false); });
    return () => { vivo = false; };
  }, [temFiltroCatalogo, filtroPrincipio, filtroFabricante, filtroClassificacao, revisaoFiltro]);
  function mudarFiltroCatalogo(chave: string, id: string) {
    const params = new URLSearchParams(window.location.search); if (id) params.set(chave, id); else params.delete(chave);
    navegarPara(`${window.location.pathname}?${params}${window.location.hash}`); setPaginaSaldos(1);
  }
  function limparFiltrosCatalogo() {
    const params = new URLSearchParams(window.location.search); ['principioAtivoId', 'fabricanteId', 'classificacaoTecnicaId'].forEach(chave => params.delete(chave));
    navegarPara(`${window.location.pathname}?${params}${window.location.hash}`);
  }
  const movimentoId = urlEstoque.get("movimentoId") ?? "";
  const catalogo = ABAS_CATALOGO.has(urlEstoque.get("aba") ?? "") ? "catalogo" : null;
  const usuario = getUsuario();
  const podeCadastrarProduto = !somenteConsulta() && (!usuario || !!usuario.dono || usuario.flags.includes("lancar"));
  const abaPedida = urlEstoque.get("aba");
  const aba = catalogo ?? (abaPedida === "reposicao" ? "reposicao" : abaPedida === "produtos" ? "produtos" : abaPedida === "movimentacoes" || movimentoId ? "movimentacoes" : "produtos");
  // O ajuste é uma operação financeira: exige a área financeiro e a permissão `lancar`.
  const podeAjustar = podeAjustarEstoque();
  // Conferência rápida: mesma rota, sem sair do Estoque; o voltar devolve a lista como estava.
  const conferindo = podeAjustar && urlEstoque.get("conferir") === "1";
  // Ajustar quantidade: o formulário de operação de ajuste, aberto aqui mesmo no Estoque.
  const ajustando = podeAjustar && urlEstoque.get("ajustar") === "1";
  const noHistorico = aba === "movimentacoes" && !conferindo && !ajustando;
  const naReposicao = aba === "reposicao";
  const mudarAba = (valor: string) => {
    if (valor === "avisos" && podeVerAvisos) {
      navegarPara(tabToPath("estoque-avisos"));
      return;
    }
    if (valor !== "produtos" && valor !== "movimentacoes" && valor !== "catalogo" && valor !== "reposicao") return;
    if (valor === "reposicao") {
      navegarPara(hrefReposicaoEstoque());
      return;
    }
    const parametros = new URLSearchParams(window.location.search);
    if (naReposicao) {
      for (const campo of ["filtro", "produtoId", "propriedadeId", "pagina"]) parametros.delete(campo);
    }
    parametros.set("aba", valor);
    setPaginaSaldos(1);
    navegarPara(`${window.location.pathname}?${parametros}${window.location.hash}`);
  };
  const consolidado = getPropriedadeAtiva() == null;
  const sitioEfetivo = getPropriedadeAtiva() ?? undefined;
  const sitioHistorico = Number(urlEstoque.get("propriedadeId")) || undefined;
  const sitioMovimento = estoqueUnico
    ? (movimentoId && sitioHistorico ? sitioHistorico : sitioEfetivo ?? null)
    : movimentoId && consolidado ? sitioHistorico : sitioEfetivo;
  // O menu `/estoque` começa sem filtro; atalhos podem informar um centro inicial.
  const [centroFiltro, setCentroFiltro] = useState(centroCustoIdInicial != null ? String(centroCustoIdInicial) : "");
  const recorteReposicao = lerRecorteReposicaoEstoque(urlEstoque);
  const sitioReposicao = estoqueUnico ? undefined : sitioEfetivo ?? recorteReposicao.propriedadeId;
  const sitioDosSaldos = naReposicao ? sitioReposicao : sitioEfetivo;
  const consultaSaldo = useSaldos({
    ...(centroFiltro && !naReposicao ? { centroCustoId: centroFiltro } : {}),
    ...(sitioDosSaldos ? { propriedadeId: sitioDosSaldos } : {}),
  });
  // O hook conserva os dados da conferência em andamento. Na consulta, uma falha
  // não pode transformar valores antigos em indicadores atuais nem ausência em zero.
  const estadoSaldo = consultaSaldo.loading ? "…" : consultaSaldo.erro ? "Indisponível" : null;
  const saldos = estadoSaldo ? { ...consultaSaldo, data: SEM_SALDOS } : consultaSaldo;
  const ativos = propriedades.filter(p => p.ativo);
  const sitioDaLinha = estoqueUnico ? undefined : sitioReposicao ?? (ativos.length === 1 ? ativos[0].id : undefined);
  const nomeSitio = (id: number) => propriedades.find(p => p.id === id)?.nome ?? `Sítio ${id}`;
  // O estoque único não depende dos nomes de sítios para conferir e repor.
  const erroConsulta = (!estoqueUnico && erroEscopo) || saldos.erro;
  const recarregarConsulta = !estoqueUnico && erroEscopo ? recarregarEscopo : saldos.recarregar;
  const escopoReposicao = estoqueUnico ? "Estoque único da fazenda" : erroEscopo ? "Escopo indisponível" : sitioDaLinha ? nomeSitio(sitioDaLinha) : "Todos os sítios · Saldos por sítio";
  const carregandoReposicao = saldos.loading || carregandoModo || (!estoqueUnico && carregandoPropriedades);
  const baseReposicao = {
    filtro: recorteReposicao.filtro ?? "todos" as const,
    produtoId: recorteReposicao.produtoId,
    propriedadeId: estoqueUnico ? undefined : recorteReposicao.propriedadeId,
  };
  const reposicao = naReposicao ? listarReposicao(saldos.data, sitioDaLinha, nomeSitio, baseReposicao.produtoId) : [];
  const produtoRecortado = baseReposicao.produtoId ? saldos.data.find(s => s.produtoId === baseReposicao.produtoId)?.nome ?? "Produto selecionado" : undefined;
  useEffect(() => {
    if (naReposicao || !configuracao || !sitioHistorico || (movimentoId && (consolidado || estoqueUnico))) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("propriedadeId");
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`);
  }, [naReposicao, configuracao, consolidado, estoqueUnico, movimentoId, sitioHistorico]);
  // Histórico: filtros e paginação vão para o servidor (a lista cresce sem limite).
  const [buscaMov, setBuscaMov] = useState("");
  const [buscaMovAplicada, setBuscaMovAplicada] = useState("");
  const [origemMov, setOrigemMov] = useState("");
  const [centroMov, setCentroMov] = useState("");
  const [periodoMov, setPeriodoMov] = useState({ inicio: "", fim: "" });
  const [paginaMov, setPaginaMov] = useState(1);
  const [porPaginaMov, setPorPaginaMov] = useState(ITENS_POR_PAGINA);
  useEffect(() => {
    const t = setTimeout(() => { setBuscaMovAplicada(buscaMov.trim()); setPaginaMov(1); }, 300);
    return () => clearTimeout(t);
  }, [buscaMov]);
  // Histórico e últimas entradas só são exibidos juntos na aba Movimentações.
  const consultarHistorico = noHistorico && (!movimentoId || !sitioHistorico || !carregandoModo);
  const movimentos = useMovimentos({ movimentoId: movimentoId || undefined, propriedadeId: sitioMovimento, q: movimentoId ? undefined : buscaMovAplicada, origem: movimentoId ? undefined : origemMov, centroCustoId: movimentoId ? undefined : centroMov, de: movimentoId ? undefined : periodoMov.inicio, ate: movimentoId ? undefined : periodoMov.fim, pagina: paginaMov, porPagina: porPaginaMov }, consultarHistorico);
  const historicoRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!consultarHistorico || !movimentoId || movimentos.loading) return;
    historicoRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    historicoRef.current?.focus({ preventScroll: true });
  }, [consultarHistorico, movimentoId, movimentos.loading]);
  const entradas = useMovimentos({ tipo: "ENTRADA", propriedadeId: estoqueUnico ? sitioMovimento : sitioEfetivo, porPagina: 100 }, consultarHistorico);
  const [paginaSaldos, setPaginaSaldos] = useState(1);
  const [porPaginaSaldos, setPorPaginaSaldos] = useState(ITENS_POR_PAGINA);
  const [busca, setBusca] = useState("");
  const [soAbaixoMin, setSoAbaixoMin] = useState(false);
  const [soNegativos, setSoNegativos] = useState(false);
  const [ordem, setOrdem] = useState<Ordem>("nome");
  useEffect(() => { setPaginaSaldos(1); }, [busca, centroFiltro, ordem, soAbaixoMin, soNegativos]);
  const [centros, setCentros] = useState<RefDTO[]>([]);
  const [erroCentros, setErroCentros] = useState<string | null>(null);
  const [baixa, setBaixa] = useState<{ produto?: ProdutoInicialBaixa; perda?: boolean } | null>(null);
  const [baixaSalva, setBaixaSalva] = useState<BaixaSalva | null>(null);
  const [transferindo, setTransferindo] = useState(false);
  const [cadastrandoProduto, setCadastrandoProduto] = useState(false);
  const comConferencia = (ativa: boolean) => { const p = new URLSearchParams(consultaUrl); p.delete("produto"); if (ativa) p.set("conferir", "1"); else p.delete("conferir"); const q = p.toString(); return `${window.location.pathname}${q ? `?${q}` : ""}`; };
  const hrefConferencia = comConferencia(true), hrefSemConferencia = comConferencia(false);
  const podeDarBaixa = !!configuracao && podeDarBaixaEstoque();

  useEffect(() => { listarCentrosCusto().then((cs) => { setCentros(cs); setErroCentros(null); }).catch((e) => setErroCentros(e instanceof Error ? e.message : String(e))); }, []);

  const consultaSaldos = useFiltrosTabelaLocal<SaldoDTO>([
    { chave: "produto", naBarra: true, rotulo: "Produto", tipo: "texto", obter: s => s.nome },
    { chave: "categoria", naBarra: true, rotulo: "Categoria", tipo: "texto", obter: s => s.categoria?.nome },
    ...(podeVerValoresFinanceiros() ? [{ chave: "valor", rotulo: "Valor em estoque", tipo: "valor" as const, obter: (s: SaldoDTO) => s.custoMedio == null ? null : s.valor, limiteSugerido: Math.max(1, ...saldos.data.map(s => s.valor ?? 0)) }] : []),
  ], () => setPaginaSaldos(1));
  const ordenacaoSaldos = useOrdenacaoTabela<SaldoDTO>([{chave:"produto",rotulo:"Produto",tipo:"texto",obter:s=>s.nome},{chave:"saldo",rotulo:"Disponível (unidade do produto)",tipo:"numero",obter:s=>s.saldoDisponivel ?? s.saldo},...(podeVerValoresFinanceiros()?[{chave:"valor",rotulo:"Valor em estoque",tipo:"numero" as const,obter:(s:SaldoDTO)=>s.custoMedio == null ? null : s.valor}]:[])],"ordemSaldos",()=>setPaginaSaldos(1));
  // Aba Produtos: o que está em estoque (saldo diferente de zero) e o que pede reposição.
  // Aba Catálogo: todos os produtos cadastrados na fazenda, com ou sem saldo.
  const saldosEmEstoque = saldos.data.filter(emEstoque);
  const filtrarSaldos = (lista: SaldoDTO[]) => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return consultaSaldos.filtrar(lista).filter((s) => {
      if (temFiltroCatalogo && !idsFiltrados?.has(s.produtoId)) return false;
      if (soAbaixoMin && !s.abaixoMinimo) return false;
      if (soNegativos && s.saldo >= 0) return false;
      if (!termo) return true;
      return s.nome.toLocaleLowerCase("pt-BR").includes(termo) || (s.categoria?.nome ?? "").toLocaleLowerCase("pt-BR").includes(termo);
    });
  };
  const saldosBase = (() => {
    const filtrados = filtrarSaldos(aba === "catalogo" ? saldos.data : saldosEmEstoque);
    return [...filtrados].sort((a, b) => {
      if (ordem === "valor") return (b.valor ?? 0) - (a.valor ?? 0) || a.nome.localeCompare(b.nome, "pt-BR");
      if (ordem === "categoria") return (a.categoria?.nome ?? "").localeCompare(b.categoria?.nome ?? "", "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR");
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
  })();

  const saldosVisiveis = ordenacaoSaldos.ordenar(saldosBase);
  // Busca vazia em Produtos: os cadastrados sem saldo que batem com ela estão no Catálogo.
  const semSaldoNaBusca = aba === "produtos" && busca.trim() && saldosVisiveis.length === 0 ? filtrarSaldos(saldos.data) : [];
  const totalPaginasSaldos = Math.max(1, Math.ceil(saldosVisiveis.length / porPaginaSaldos));
  const paginaSaldosAtual = Math.min(paginaSaldos, totalPaginasSaldos);
  const saldosDaPagina = saldosVisiveis.slice((paginaSaldosAtual - 1) * porPaginaSaldos, paginaSaldosAtual * porPaginaSaldos);
  const totalPaginasMov = Math.max(1, Math.ceil(movimentos.total / porPaginaMov));
  const paginaMovAtual = Math.min(paginaMov, totalPaginasMov);
  // Total encolheu (estorno, novo filtro no servidor): volta à última página existente.
  useEffect(() => { if (!movimentos.loading && paginaMov > totalPaginasMov) setPaginaMov(totalPaginasMov); }, [movimentos.loading, paginaMov, totalPaginasMov]);
  const filtrosMovAtivos = buscaMovAplicada !== "" || origemMov !== "" || centroMov !== "" || periodoMov.inicio !== "" || periodoMov.fim !== "";
  const { valorTotal, valoresPendentes, valoresConhecidos, nNegativos, nAbaixoMin, nEmEstoque, prioridadeReposicao } =
    useMemo(() => resumirIndicadores(saldos.data), [saldos.data]);
  const unidadePorProduto = useMemo(() => new Map(saldos.data.map((s) => [s.produtoId, s.unidadeContagem || rotuloUnidade(s.unidade)] as const)), [saldos.data]);

  // Últimas entradas: o movimento de ENTRADA (compra/inventário/bonificação/produção,
  // não estornado) mais recente de cada produto listado — os 6 primeiros.
  const ultimasEntradas = useMemo(() => {
    const listados = new Set(saldos.data.map((s) => s.produtoId));
    const vistos = new Set<string>();
    const lista: MovimentoDTO[] = [];
    for (const m of entradas.data) {
      if (m.tipo !== "ENTRADA" || m.status !== "CONFIRMADO" || m.reversaoDeId != null || !ORIGENS_ENTRADA.includes(m.origem)) continue;
      if (!listados.has(m.produtoId) || vistos.has(m.produtoId)) continue;
      vistos.add(m.produtoId);
      lista.push(m);
      if (lista.length === ENTRADAS_EXIBIDAS) break;
    }
    return lista;
  }, [entradas.data, saldos.data]);

  const recarregarTudo = () => {
    saldos.recarregar();
    if (consultarHistorico) { movimentos.recarregar(); entradas.recarregar(); }
  };

  const colunaSitio = useColunaSitio();
  const valorSaldo = (s: SaldoDTO) => <strong className={s.saldo < 0 ? "text-destructive" : s.abaixoMinimo ? "text-[var(--fin-pendente)]" : ""}>{s.temMovimentacao === false ? "Sem entrada" : quantidadePrincipal(s, s.saldoDisponivel ?? s.saldo)}</strong>;
  const avisoSaldo = (s: SaldoDTO) => {
    const detalhes = [
      ...motivosForaDoDisponivel(s),
      ...(celular && colunaSitio.mostrar && s.porSitio
          ? s.porSitio.map(p => `${colunaSitio.nome(p.propriedadeId)} · ${quantidadePrincipal(s, p.saldo)}`)
          : []),
      ...(s.consumoVirtual ? [`Estimado: ${qtd(s.saldoProjetado ?? s.saldo)} · ${qtd(s.consumoVirtual)} em consumo virtual`] : []),
      ...(s.minimoEstoque != null && (s.abaixoMinimo || detalhesExtras(s)) ? [`${s.abaixoMinimo ? "Abaixo do mínimo · " : ""}Mínimo ${quantidadePrincipal(s, s.minimoEstoque)}`] : []),
    ];
    const alerta = s.abaixoMinimo || s.saldo < 0;
    return detalhes.length ? <Dica rotulo={`Detalhes do saldo de ${s.nome}`} className="rounded" conteudo={<ul className="grid gap-0.5 text-left">{detalhes.map(d => <li key={d}>{d}</li>)}</ul>}>
      {alerta ? <IconeAbaixoMinimo size={15} /> : <Info size={15} aria-hidden="true" />}
    </Dica> : null;
  };
  const colunasSaldos: ColunaTabela<SaldoDTO>[] = [
    { chave: "produto", titulo: "Produto", principal: true, larguraFlexivel: true, celula: (s) => (
      <div className="grid min-w-0 gap-0.5 leading-tight">
        <strong className="break-words font-semibold"><a href={`/estoque/produtos/${s.produtoId}`} onClick={irSemRecarregar} className="text-primary hover:underline">{s.nome}</a></strong>
        {s.materialGeneticoId && <LinkInterno href={hrefMaterialGenetico(s.materialGeneticoId)} area="pecuaria">Identidade genética</LinkInterno>}
      </div>
    ) },
    { chave: "categoria", titulo: "Categoria", larguraMinima: 170, celula: (s) => s.categoria?.nome ?? <span className="text-ink-3">Sem categoria</span> },
    { chave: "centro", titulo: "Centro de custo", larguraMinima: 140, celula: (s) => s.centrosCusto.map((c) => c.nome).join(", ") || <span className="text-ink-3">Sem centro</span> },
    { chave: "saldo", titulo: "Disponível", alinhamento: "direita", celula: s =>
      <span className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">{valorSaldo(s)}{avisoSaldo(s)}</span> },
    { chave: "unidade", titulo: "Unidade", larguraMinima: 100, celula: (s) => usaEmbalagemPrincipal(s) ? nomeEmbalagem(s) : <UnidadeContagem saldo={s.saldo} unidade={s.unidade} embalagem={embalagemDoItem(s, s.unidade)} /> },
    ...(colunaSitio.mostrar && (saldos.data ?? []).some((s) => s.porSitio) ? [
      { chave: "sitios", titulo: "Por sítio", larguraMinima: 240, celula: (s: SaldoDTO) => s.porSitio?.length
        ? <ul className="grid gap-0.5 text-sm">{s.porSitio.map((p) => <li key={p.propriedadeId} className="flex justify-between gap-3 whitespace-nowrap"><span className="text-ink-3">{colunaSitio.nome(p.propriedadeId)}</span><span className="tabular-nums">{quantidadePrincipal(s, p.saldo)}</span></li>)}</ul>
        : <span className="text-ink-3">—</span> },
    ] : []),
    ...(verValores ? [
      { chave: "valor", titulo: "Valor", alinhamento: "direita" as const, celula: (s: SaldoDTO) => <strong>{s.valor != null && s.custoMedio != null ? brl(s.valor) : "—"}</strong> },
      { chave: "medio", titulo: "Custo médio", alinhamento: "direita" as const, celula: (s: SaldoDTO) => {
        const custo = custoMedioPrincipal(s);
        if (custo == null) return "—";
        const porEmbalagem = usaEmbalagemPrincipal(s) && fatorEmbalagem(s) !== 1;
        return `${fmtMoneyExact(custo)}/${porEmbalagem ? nomeEmbalagem(s, 1) : s.unidadeContagem || rotuloUnidade(s.unidade)}`;
      } },
    ] : []),
    ...(podeDarBaixa || podeAjustar ? [{ chave: "acoes", titulo: "Ações", acoes: true, alinhamento: "direita" as const, celula: (s: SaldoDTO) => {
      const baixaDisponivel = podeDarBaixa && !s.controlePorCaixa && (s.saldo > 0 || !!s.porSitio?.some(sitio => sitio.saldo > 0));
      if (!baixaDisponivel && !podeAjustar) return null;
      return <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Botao type="button" size="icon" variant="ghost" aria-label={`Ações de ${s.nome}`} onClick={evento => evento.stopPropagation()}>
            <MoreHorizontal size={18} aria-hidden="true" />
          </Botao>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="estoque-menu-produto" onClick={evento => evento.stopPropagation()}>
          {baixaDisponivel && <DropdownMenuItem onSelect={() => setBaixa({ produto: { id: s.produtoId, nome: s.nome, unidade: s.unidade, conteudoEmbalagem: s.conteudoEmbalagem, rotuloEmbalagem: s.rotuloEmbalagem, embalagem: s.embalagem } })}><PackageMinus size={16} aria-hidden="true" />Dar baixa</DropdownMenuItem>}
          {podeAjustar && <DropdownMenuItem onSelect={() => abrirAjusteEstoque(s.produtoId)}><SlidersHorizontal size={16} aria-hidden="true" />Ajustar quantidade</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>;
    } }] : []),
  ];

  const tipoMovimento = (m: MovimentoDTO) => (
      <span className="flex flex-nowrap items-center justify-start gap-1.5 whitespace-nowrap">
        <Pill tone={TIPO_MOV[m.tipo].tom}>{TIPO_MOV[m.tipo].rotulo}</Pill>
        {m.reversaoDeId != null && <Pill tone="red">Estorno</Pill>}
        {m.status === "REVERTIDO" && <Pill tone="red">Estornado</Pill>}
      </span>
  );
  const quantidadeMovimento = (m: MovimentoDTO) => {
    const unidade = unidadePorProduto.get(m.produtoId);
    return <span className="whitespace-nowrap">{quantidadeLancada(m, unidade, false, false)}</span>;
  };
  const origemMovimento = (m: MovimentoDTO) => {
      const destino = destinoDoMovimento(m);
      // A devolução de um estorno é gravada como ajuste; o que importa para quem lê é que é um estorno.
      if (m.reversaoDeId && !destino) return <><div className="text-xs text-ink-3">Estorno</div><div className="break-words text-ink-3">{m.observacao ?? "—"}</div><div className="mt-1 flex flex-wrap gap-2 text-xs"><button type="button" className={LINK_MODAL} onClick={(e) => { e.stopPropagation(); setMovimentoAberto({ id: m.reversaoDeId!, propriedadeId: m.propriedadeId, unidade: unidadePorProduto.get(m.produtoId) }); }}>Ver movimento original</button></div></>;
      return <><div className="break-words">{destino?.rotulo !== (ROTULO_ORIGEM[m.origem] ?? m.origem) && <><span className="text-ink-3">{ROTULO_ORIGEM[m.origem] ?? m.origem}</span><span className="text-ink-3" aria-hidden="true"> · </span></>}{destino ? <><LinkInterno href={destino.href} area={destino.area}>{destino.rotulo}</LinkInterno>{m.fornecedor && <span className="text-ink-3"> · {m.fornecedor}</span>}</> : <span className="text-ink-3">{m.fornecedor ?? "—"}</span>}</div><div className="mt-1 flex flex-wrap gap-2 text-xs">
        {m.estorno && <button type="button" className={LINK_MODAL} onClick={(e) => { e.stopPropagation(); setMovimentoAberto({ id: m.estorno!.id, propriedadeId: m.propriedadeId, unidade: unidadePorProduto.get(m.produtoId) }); }}>Ver estorno</button>}
        {m.reversaoDeId && <button type="button" className={LINK_MODAL} onClick={(e) => { e.stopPropagation(); setMovimentoAberto({ id: m.reversaoDeId!, propriedadeId: m.propriedadeId, unidade: unidadePorProduto.get(m.produtoId) }); }}>Ver movimento original</button>}
      </div></>;
  };
  const classeMovimento = (m: MovimentoDTO) => m.id === movimentoId
    ? "bg-surface-2 outline outline-2 outline-mast -outline-offset-2"
    : m.status === "REVERTIDO" || m.reversaoDeId != null ? "opacity-60" : "";

  const abrirMovimento = (m: MovimentoDTO) => {
    setMovimentoAberto({ id: m.id, propriedadeId: m.propriedadeId, unidade: unidadePorProduto.get(m.produtoId) });
  };
  const rotuloMovimento = (m: MovimentoDTO) => `Ver movimento de ${m.produto} em ${dataBR(m.data)}`;

  // Larguras proporcionais (sem coluna flexível). No estoque único entra a coluna Sítio, e Origem cede espaço ao nome do produto.
  const colunasMovimentos: ColunaTabela<MovimentoDTO>[] = [
    { chave: "produto", titulo: "Produto", larguraMinima: estoqueUnico ? 350 : 290, principal: true, celula: (m) => <strong className="break-words font-semibold"><a href={`/estoque/produtos/${m.produtoId}`} onClick={irSemRecarregar} className="text-primary hover:underline">{m.produto}</a></strong> },
    { chave: "data", titulo: "Data", larguraMinima: estoqueUnico ? 95 : 105, resumo: true, celula: (m) => <span className="whitespace-nowrap">{dataBR(m.data)}</span> },
    ...(estoqueUnico ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 150, celula: (m: MovimentoDTO) => propriedades.find(s => s.id === m.propriedadeId)?.nome ?? (m.propriedadeId ? "Sítio indisponível" : "Fazenda") }] : []),
    { chave: "tipo", titulo: "Movimento", alinhamento: "esquerda", larguraMinima: estoqueUnico ? 150 : 165, celula: tipoMovimento },
    { chave: "qtd", titulo: "Quantidade", alinhamento: "direita", larguraMinima: estoqueUnico ? 105 : 115, celula: quantidadeMovimento },
    { chave: "valor", titulo: "Valor", alinhamento: "direita", larguraMinima: estoqueUnico ? 115 : 120, celula: (m) => <span className="whitespace-nowrap">{m.valorTotal == null ? "—" : brl(m.valorTotal)}</span> },
    { chave: "origem", titulo: "Origem / vínculo", alinhamento: "esquerda", larguraMinima: estoqueUnico ? 240 : 320, celula: origemMovimento },
  ];

  const filtrosAtivos = busca.trim() !== "" || soAbaixoMin || soNegativos;
  const acao = <div className="estoque-cabecalho-acoes flex flex-wrap gap-2">
    {(podeAjustar || podeDarBaixa) && <DropdownMenu><DropdownMenuTrigger asChild><Botao variant="outline" aria-label="Movimentar estoque"><ArrowLeftRight size={16} aria-hidden="true" />Movimentar<span className="estoque-rotulo-extra"> estoque</span><ChevronDown size={14} aria-hidden="true" /></Botao></DropdownMenuTrigger><DropdownMenuContent align="end" className="estoque-menu-acoes">
      {podeAjustar && configuracao?.modo === "POR_SITIO" && !carregandoPropriedades && ativos.length > 1 && <DropdownMenuItem onSelect={() => setTransferindo(true)}>Transferir estoque</DropdownMenuItem>}
      {podeAjustar && <DropdownMenuItem onSelect={() => navegarPara(hrefConferencia)}>Conferir estoque</DropdownMenuItem>}
      {podeAjustar && <DropdownMenuItem onSelect={() => abrirAjusteEstoque()}>Ajustar quantidade</DropdownMenuItem>}
      {podeDarBaixa && <DropdownMenuItem onSelect={() => setBaixa({ perda: true })}>Registrar perda</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>}
    {podeCadastrarProduto && <Button aria-label="Cadastrar produto" onClick={() => setCadastrandoProduto(true)}><Plus size={16} aria-hidden />{celular ? "Produto" : "Cadastrar produto"}</Button>}
  </div>;

  const edicaoSaldos = useRascunhoConsulta({ centro: centroFiltro, ordem, abaixo: soAbaixoMin, negativos: soNegativos }, { centro: "", ordem: "nome" as Ordem, abaixo: false, negativos: false }, v => { setCentroFiltro(v.centro); setOrdem(v.ordem); setSoAbaixoMin(v.abaixo); setSoNegativos(v.negativos); setPaginaSaldos(1); });
  const edicaoCompletaSaldos = { iniciar: () => { edicaoSaldos.iniciar(); consultaSaldos.edicao.iniciar(); }, limpar: () => { edicaoSaldos.limpar(); consultaSaldos.edicao.limpar(); }, aplicar: () => { edicaoSaldos.aplicar(); consultaSaldos.edicao.aplicar(); } };
  const campoAlertas: CampoConsulta = { chave: "saldo", ativo: soAbaixoMin || soNegativos, limpar: () => { edicaoSaldos.editar("abaixo", false); edicaoSaldos.editar("negativos", false); }, conteudo: <div className="grid gap-3"><label className="flex items-center gap-2"><input type="checkbox" checked={edicaoSaldos.rascunho.abaixo} onChange={e => { edicaoSaldos.editar("abaixo", e.target.checked); edicaoSaldos.editar("negativos", false); }} /><IconeAbaixoMinimo />Só abaixo do mínimo{!estadoSaldo && ` (${nAbaixoMin})`}</label><label className="flex items-center gap-2"><input type="checkbox" checked={edicaoSaldos.rascunho.negativos} onChange={e => { edicaoSaldos.editar("negativos", e.target.checked); edicaoSaldos.editar("abaixo", false); }} />Saldo negativo{!estadoSaldo && ` (${nNegativos})`}</label></div> };
  const camposSaldos = [...consultaSaldos.campos, campoAlertas];
  const edicaoHistorico = useRascunhoConsulta({ centro: centroMov, origem: origemMov, busca: buscaMov }, { centro: "", origem: "", busca: "" }, v => { setCentroMov(v.centro); setOrigemMov(v.origem); setBuscaMov(v.busca); setPaginaMov(1); });
  const camposHistorico: CampoConsulta[] = [
    { chave: "tipo", colunas: ["origem"], ativo: !!origemMov, limpar: () => edicaoHistorico.editar("origem", ""), conteudo: <label>Origem<SelectFiltro rotulo="Filtrar por origem" valor={edicaoHistorico.rascunho.origem} onChange={v => edicaoHistorico.editar("origem", v)} opcoes={[{ valor: "", texto: "Todas as origens" }, ...Object.entries(ROTULO_ORIGEM).map(([valor, texto]) => ({ valor, texto }))]} /></label> },
    { chave: "produto", naBarra: true, ativo: !!buscaMov, limpar: () => edicaoHistorico.editar("busca", ""), conteudo: <label>Produto, operação ou fornecedor<input aria-label="Buscar movimento no filtro" className={CAMPO} value={edicaoHistorico.rascunho.busca} onChange={e => edicaoHistorico.editar("busca", e.target.value)} /></label> },
  ];
  if (ajustando) {
    const retorno = urlEstoque.get("returnTo");
    return <Suspense fallback={<EsqueletoPagina label="Carregando ajuste do estoque" />}>
      <AjusteOperacaoEstoque produtoId={urlEstoque.get("produto") ?? undefined} retorno={retorno?.startsWith("/estoque") ? retorno : "/estoque"} />
    </Suspense>;
  }
  if (conferindo) {
    const produtoConferido = urlEstoque.get("produto");
    const rotuloVoltar = produtoConferido ? "Voltar ao produto" : "Voltar ao Estoque";
    const voltar = <Botao variant="outline" className="conferencia-voltar" aria-label={rotuloVoltar}
      onClick={() => void executarComGuardaNavegacao(() => navegarPara(produtoConferido ? `/estoque/produtos/${encodeURIComponent(produtoConferido)}` : hrefSemConferencia))}>
      {celular ? <ArrowLeft aria-hidden size={18} /> : rotuloVoltar}
    </Botao>;
    // No consolidado, o modo por sítio desmonta o formulário. Aguarde a
    // confirmação antes de deixar a pessoa editar os saldos em cache.
    const saldosConferencia = consolidado && carregandoModo ? SEM_SALDOS : consultaSaldo.data;
    const precisaSitio = !erroEscopo && !estoqueUnico && configuracao != null && !sitioEfetivo;
    return <PaginaFinanceira>
      <PageHeader eyebrow="" titulo={produtoConferido ? "Ajustar quantidade" : "Conferir estoque"} acao={voltar} />
      {precisaSitio
        ? <p className="mt-4 rounded-lg border border-border bg-muted px-4 py-3 text-sm">Escolha um sítio no topo da tela para conferir o estoque dele.</p>
        : <Suspense fallback={<EsqueletoTabela label="Carregando conferência" />}><ConferenciaEstoque key={`${sitioEfetivo}:${produtoConferido}`} saldos={saldosConferencia} carregando={saldos.loading || carregandoModo} erro={erroConsulta} onTentarNovamente={recarregarConsulta}
            sitioNome={estoqueUnico ? "Estoque da fazenda" : sitioEfetivo ? nomeSitio(sitioEfetivo) : null} onConfirmado={() => saldos.recarregar()}
            produtoIds={produtoConferido ? [produtoConferido] : undefined} /></Suspense>}
    </PaginaFinanceira>;
  }
  const valorEmEstoque = estadoSaldo ?? (valoresPendentes > 0 && valoresConhecidos === 0 ? "Indisponível" : brl(valorTotal));
  const valorParcial = valoresPendentes > 0 && valoresConhecidos > 0;
  const produtosNaAba = saldosEmEstoque.length ? `Produtos (${saldosEmEstoque.length})` : "Produtos";
  const catalogoNaAba = saldos.data.length ? `Catálogo (${saldos.data.length})` : "Catálogo";
  return <PaginaFinanceira>
    <PageHeader eyebrow="" titulo={titulo ?? "Estoque"} acao={acao} />
    {avisoFiltro && <p className="mt-4 text-sm text-amber-800">{avisoFiltro}</p>}
    {produtoCriado && <p role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted px-4 py-3 text-sm"><span><strong>{produtoCriado.nome}</strong> cadastrado.</span>
      {podeAjustar && !produtoCriado.servico && <>
        <LinkInterno area="financeiro" href={primeiraEntrada(produtoCriado.id, "COMPRA_ESTOQUE")}>Registrar compra</LinkInterno>
        <LinkInterno area="financeiro" href={primeiraEntrada(produtoCriado.id, "INVENTARIO_INICIAL")}>Registrar inventário inicial</LinkInterno>
      </>}
      <button type="button" className="ml-auto text-ink-3 hover:text-ink" onClick={() => setProdutoCriado(null)}>Fechar</button></p>}
    {baixaSalva && <p role="status" className="estoque-baixa-aviso"><span>{baixaSalva.aviso}</span><button type="button" className={LINK_MODAL} onClick={() => setMovimentoAberto({ id: baixaSalva.id, propriedadeId: baixaSalva.origemId, unidade: baixaSalva.unidade })}>Ver baixa registrada</button></p>}
    {!naReposicao && erroEscopo && <>
      <ErrorBox erro={erroEscopo} />
      <Button secondary className="mt-2" onClick={recarregarEscopo}>Tentar novamente</Button>
    </>}
    <ErrorBox erro={erroCentros ? `Erro ao carregar centros de custo: ${erroCentros}` : null} />

    {celular && saldos.loading ? (
      <Esqueleto label="Carregando resumo do estoque" className="mt-2.5 mb-1">
        <EsqueletoMetricasCorpo quantidade={2} />
        <Skeleton className="h-8 w-full" />
      </Esqueleto>
    ) : (
      <div className="dashboard-indicadores estoque-indicadores" data-detalhado={saldos.erro || prioridadeReposicao || valoresPendentes > 0 || valorEmEstoque.length > 12 ? "" : undefined}>
        <IndicadorFinanceiro label={celular ? "Em estoque" : "Produtos em estoque"} icon={Package}
          valorFormatado={estadoSaldo ?? (celular ? `${nEmEstoque} de ${saldos.data.length}` : String(nEmEstoque))}
          detalhe={celular || saldos.erro ? undefined : saldos.loading ? "Carregando" : `de ${saldos.data.length} ${saldos.data.length === 1 ? "produto cadastrado" : "produtos cadastrados"}`} />
        <IndicadorFinanceiro label={valorParcial ? "Valor conhecido (parcial)" : celular ? "Valor" : "Valor em estoque"} icon={Wallet} tom="neutro"
          valorFormatado={valorEmEstoque}
          detalhe={estadoSaldo ? undefined : valoresPendentes > 0 ? `${valoresPendentes} sem valor disponível` : celular ? undefined : "Saldo valorizado dos produtos"} />
        <IndicadorFinanceiro label={celular && !prioridadeReposicao ? "Abaixo mín." : "Abaixo do mínimo"} icon={TriangleAlert} tom={nAbaixoMin > 0 || nNegativos > 0 ? "pendente" : "neutro"}
          valorFormatado={estadoSaldo ?? String(nAbaixoMin)} alerta={nNegativos > 0}
          onClick={nAbaixoMin > 0 ? () => { setSoAbaixoMin(!soAbaixoMin); setSoNegativos(false); mudarAba("produtos"); } : undefined}
          detalhe={estadoSaldo ? undefined : prioridadeReposicao ? `${prioridadeReposicao.nome}${prioridadeReposicao.minimoEstoque != null && prioridadeReposicao.saldo >= 0 ? ` · faltam ${quantidadePrincipal(prioridadeReposicao, Math.max(0, prioridadeReposicao.minimoEstoque - (prioridadeReposicao.saldoDisponivel ?? prioridadeReposicao.saldo)))}` : ` · saldo ${quantidadePrincipal(prioridadeReposicao, prioridadeReposicao.saldo)}`}` : celular ? undefined : "Nenhum produto no limite"} />
      </div>
    )}
    <Tabs className="estoque-consulta-abas" value={aba} onValueChange={mudarAba}>
      <TabsList aria-label="Consultas de estoque">
        <TabsTrigger value="produtos" aria-label={produtosNaAba}><Package aria-hidden="true" />{celular ? "Produtos" : produtosNaAba}</TabsTrigger>
        {podeVerAvisos && <TabsTrigger value="avisos" onFocus={evento => evento.preventDefault()}><PanelsTopLeft aria-hidden="true" />Avisos</TabsTrigger>}
        <TabsTrigger value="movimentacoes"><History aria-hidden="true" />{celular ? "Histórico" : "Movimentações"}</TabsTrigger>
        <TabsTrigger value="catalogo" aria-label={catalogoNaAba}><BookOpen aria-hidden="true" />{celular ? "Catálogo" : catalogoNaAba}</TabsTrigger>
        <TabsTrigger value="reposicao"><ShoppingBasket aria-hidden="true" />Reposição</TabsTrigger>
      </TabsList>
      <TabsContent value="reposicao">
        <ReposicaoEstoque linhas={reposicao} filtro={baseReposicao.filtro} pagina={recorteReposicao.pagina ?? 1}
          escopo={escopoReposicao} produto={produtoRecortado} carregando={carregandoReposicao} erro={erroConsulta}
          recarregar={recarregarConsulta}
          podeExportar={!usuario || !!usuario.dono || usuario.flags.includes("exportar")}
          onFiltro={filtro => navegarPara(hrefReposicaoEstoque({ ...baseReposicao, filtro }))}
          onPagina={pagina => navegarPara(hrefReposicaoEstoque({ ...baseReposicao, pagina }))}
          destinoDaLinha={(linha, pagina) => hrefFichaDaReposicaoEstoque(linha.produto.produtoId, linha.propriedadeId, { ...baseReposicao, pagina })}
          hrefTodosProdutos={baseReposicao.produtoId ? hrefReposicaoEstoque({ ...baseReposicao, produtoId: undefined }) : undefined} />
      </TabsContent>
      <TabsContent value={aba === "catalogo" ? "catalogo" : "produtos"} forceMount hidden={aba !== "produtos" && aba !== "catalogo"}>

    <section className="mt-6" aria-label={aba === "catalogo" ? "Catálogo da fazenda" : "Saldos de estoque"}>
      <Panel className="fin-painel overflow-hidden">

      <BarraConsulta ordenacao={ordenacaoSaldos.controle} campos={camposSaldos} erroFiltros={consultaSaldos.erro} edicaoFiltros={edicaoCompletaSaldos} adicionais={<><label>Centro de custo<SelectFiltro rotulo="Filtrar por centro de custo" valor={edicaoSaldos.rascunho.centro} onChange={v => edicaoSaldos.editar("centro", v)} opcoes={[{ valor: "", texto: "Todos os centros" }, { valor: SEM_VINCULO, texto: "Sem centro" }, ...centros.map((c) => ({ valor: c.id, texto: c.nome }))]} className="w-full sm:!w-full" /></label>
<label>Ordenar por<SelectFiltro rotulo="Ordenar por" valor={edicaoSaldos.rascunho.ordem} onChange={v => edicaoSaldos.editar("ordem", v as Ordem)} opcoes={[{ valor: "nome", texto: "Ordenar por nome" }, { valor: "categoria", texto: "Ordenar por categoria" }, { valor: "valor", texto: "Ordenar por maior valor" }]} className="w-full sm:!w-full" /></label>
<SeletorCatalogoProduto tipo="fabricantes" rotulo="Filtrar por fabricante" valor={filtroFabricante} onChange={id => mudarFiltroCatalogo('fabricanteId', id)} />
<SeletorCatalogoProduto tipo="classificacoes-tecnicas" rotulo="Filtrar por classificação técnica" valor={filtroClassificacao} onChange={id => mudarFiltroCatalogo('classificacaoTecnicaId', id)} />
<SeletorCatalogoProduto tipo="principios-ativos" rotulo="Filtrar por princípio ativo" valor={filtroPrincipio} onChange={id => mudarFiltroCatalogo('principioAtivoId', id)} />
</>} criterios={[...consultaSaldos.criterios, ...([['principioAtivoId', filtroPrincipio, 'Princípio ativo'], ['fabricanteId', filtroFabricante, 'Fabricante'], ['classificacaoTecnicaId', filtroClassificacao, 'Classificação técnica']] as const).filter(([, valor]) => !!valor).map(([chave,, rotulo]) => ({ id: chave, rotulo, limpar: () => mudarFiltroCatalogo(chave, '') })), ...(soAbaixoMin ? [{id:"abaixo",rotulo:"Só abaixo do mínimo",limpar:()=>setSoAbaixoMin(false)}] : []), ...(soNegativos ? [{id:"negativos",rotulo:"Saldo negativo",limpar:()=>setSoNegativos(false)}] : []), ...(centroFiltro ? [{id:"centro",rotulo:`Centro: ${centros.find(c=>c.id===centroFiltro)?.nome ?? "Sem centro"}`,limpar:()=>setCentroFiltro("")}] : []), ...(ordem !== "nome" ? [{id:"ordem",rotulo:`Ordenação: ${ordem === "valor" ? "Maior valor" : "Categoria"}`,limpar:()=>setOrdem("nome")}] : [])]} onLimpar={()=>{consultaSaldos.limpar();limparFiltrosCatalogo();setBusca("");setCentroFiltro("");setOrdem("nome");setSoAbaixoMin(false);setSoNegativos(false);}}>
        <BuscaLista rotulo="Buscar produto" placeholder={celular ? "Produto" : "Buscar por produto ou categoria"} valor={busca} onChange={setBusca} />


      </BarraConsulta>
      <div className="min-w-0">
        {erroCatalogo ? <Empty>Não foi possível filtrar os produtos: {erroCatalogo} <Button secondary onClick={() => setRevisaoFiltro(r => r + 1)}>Tentar novamente</Button></Empty> : saldos.loading || cargaCatalogo ? <EsqueletoTabela label="Carregando estoque" className="p-6" />
          : saldos.erro ? <Empty>Não foi possível consultar os saldos: {saldos.erro} <Button secondary onClick={saldos.recarregar}>Tentar novamente</Button></Empty>
          : saldos.data.length === 0 ? <Empty>Nenhum produto cadastrado.</Empty>
          : aba !== "catalogo" && saldosEmEstoque.length === 0 ? <Empty>Nenhum produto em estoque. Os cadastrados ficam na aba Catálogo.</Empty>
          : semSaldoNaBusca.length > 0 ? <Empty acao={<Button secondary onClick={() => mudarAba("catalogo")}>Ver no Catálogo</Button>}>{semSaldoNaBusca.length === 1 ? `${semSaldoNaBusca[0].nome} está no Catálogo, sem estoque.` : `${semSaldoNaBusca.length} produtos da busca estão no Catálogo, sem estoque.`}</Empty>
          : saldosVisiveis.length === 0 ? <Empty>{filtrosAtivos ? "Nenhum produto bate com a busca." : "Nenhum produto para exibir."}</Empty>
          : <>
              {<TabelaFinanceira iconeDe={iconeDoProduto} ordenacao={ordenacaoSaldos.controle} compacta filtrosColunas={filtrosDasColunas(camposSaldos, edicaoCompletaSaldos, consultaSaldos.erro)} rotulo="Saldos de estoque" itens={saldosDaPagina} colunas={colunasSaldos}
                movel={{
                  titulo: s => <span className="text-primary">{s.nome}</span>,
                  detalhe: identificacaoProduto,
                  indicador: s => {
                    const Icone = iconeDoProduto(s);
                    return avisoSaldo(s) ?? <Icone size={18} aria-hidden />;
                  },
                  valor: valorSaldo,
                  acao: s => s.materialGeneticoId && <LinkInterno href={hrefMaterialGenetico(s.materialGeneticoId)} area="pecuaria">Identidade genética</LinkInterno>,
                }}
                chaveDe={(s) => s.produtoId} destinoDe={(s) => `/estoque/produtos/${s.produtoId}`} classeLinha={s => s.saldo < 0 ? "bg-[color:var(--fin-danger-bg)]/40" : s.abaixoMinimo ? "bg-amber-50/40" : ""} />}
              <Paginacao pagina={paginaSaldosAtual} totalPaginas={totalPaginasSaldos} total={saldosVisiveis.length} porPagina={porPaginaSaldos} onPorPagina={valor => { setPorPaginaSaldos(valor); setPaginaSaldos(1); }} rotulo="Paginação de saldos" substantivo={saldosVisiveis.length === 1 ? "produto" : "produtos"} idSelect="pagina-saldos" onPagina={setPaginaSaldos} />
            </>}
      </div>
      </Panel>
    </section>

      </TabsContent>
      <TabsContent value="movimentacoes" forceMount hidden={aba !== "movimentacoes"}>
    <section ref={historicoRef} tabIndex={-1} className="estoque-historico mt-6 scroll-mt-4" aria-label="Histórico de movimentos">
      <Panel className="fin-painel overflow-hidden">

      {movimentoId && <p className="mt-2 rounded-lg border border-border bg-surface p-3 text-sm">Movimento selecionado · <a href="/estoque?aba=movimentacoes" onClick={irSemRecarregar} className="underline">Voltar ao histórico completo</a></p>}
      <BarraConsulta campos={camposHistorico} edicaoFiltros={edicaoHistorico} adicionais={<><label>Centro de custo<SelectFiltro rotulo="Filtrar histórico por centro de custo" valor={edicaoHistorico.rascunho.centro} onChange={v => edicaoHistorico.editar("centro", v)} opcoes={[{ valor: "", texto: "Todos os centros" }, { valor: SEM_VINCULO, texto: "Sem centro" }, ...centros.map((c) => ({ valor: c.id, texto: c.nome }))]} className="min-w-0 flex-[1_1_160px]" /></label>
</>} criterios={centroMov ? [{id:"centro",rotulo:`Centro: ${centros.find(c=>c.id===centroMov)?.nome ?? "Sem centro"}`,limpar:()=>{setCentroMov("");setPaginaMov(1);}}] : []} onLimpar={()=>{setCentroMov("");setOrigemMov("");setBuscaMov("");setPaginaMov(1);}}>
        <label className="relative w-full min-w-0 flex-[2_1_260px] sm:w-auto"><Search size={16} className="absolute left-3 top-3 text-ink-3" aria-hidden="true" /><input type="search" aria-label="Buscar movimento" value={buscaMov} onChange={(e) => setBuscaMov(e.target.value)} placeholder={celular ? "Buscar movimento" : "Buscar por produto, operação ou fornecedor…"} className={`${CAMPO} w-full pl-9`} /></label>


        <PeriodoFinanceiroControl inicio={periodoMov.inicio} fim={periodoMov.fim} allowAll label="Período do histórico" onChange={(periodo) => { setPeriodoMov(periodo); setPaginaMov(1); }} />
      </BarraConsulta>
      <div className="min-w-0">
        {movimentos.loading && movimentos.data.length === 0 ? <EsqueletoTabela label="Carregando estoque" className="p-6" />
          : movimentos.erro ? <Empty>Não foi possível consultar os movimentos: {movimentos.erro} <button type="button" className="underline" onClick={movimentos.recarregar}>Tentar novamente</button></Empty>
          : movimentos.data.length === 0 ? <Empty>{movimentoId ? "Movimento não encontrado neste sítio ou indisponível para seu acesso." : filtrosMovAtivos ? "Nenhum movimento bate com os filtros." : "Nenhum movimento registrado ainda."}</Empty>
          : <>
              {<TabelaFinanceira iconeDe={m => m.tipo === "ENTRADA" ? ICONES_TABELA.movimentoEntrada : m.tipo === "SAIDA" ? ICONES_TABELA.movimentoSaida : ICONES_TABELA.movimentoTroca} compacta filtrosColunas={filtrosDasColunas(camposHistorico, edicaoHistorico)} rotulo="Histórico de movimentos" itens={movimentos.data} colunas={colunasMovimentos} chaveDe={m => m.id} onAbrir={abrirMovimento} rotuloLinha={rotuloMovimento} classeLinha={classeMovimento} />}
              <Paginacao pagina={paginaMovAtual} totalPaginas={totalPaginasMov} total={movimentos.total} porPagina={porPaginaMov} onPorPagina={valor => { setPorPaginaMov(valor); setPaginaMov(1); }} rotulo="Paginação do histórico" substantivo={movimentos.total === 1 ? "movimento" : "movimentos"} idSelect="pagina-movimentos" onPagina={setPaginaMov} />
            </>}
      </div>
      </Panel>
    </section>

    <section className="estoque-entradas mt-3 rounded-xl border border-border bg-card" aria-label="Últimas entradas">
      <h2 className="flex items-center gap-2 px-4 pt-4 text-base font-semibold"><PackagePlus size={17} aria-hidden="true" />Últimas entradas</h2>
      <div className="border-t border-border p-4">
        {(entradas.loading || saldos.loading) && ultimasEntradas.length === 0 ? <EsqueletoLinhas label="Carregando entradas" className="mt-3" />
          : entradas.erro || saldos.erro ? <Empty>Não foi possível consultar as últimas entradas: {entradas.erro ?? saldos.erro} <Button secondary onClick={entradas.erro ? entradas.recarregar : saldos.recarregar}>Tentar novamente</Button></Empty>
          : ultimasEntradas.length === 0 ? <p className="mt-3 text-xs text-ink-3">Nenhuma entrada registrada ainda.</p>
          : <ul className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">{ultimasEntradas.map((m) => {
              const destino = destinoDoMovimento(m);
              const un = unidadePorProduto.get(m.produtoId);
              return <li key={m.id} className="min-w-0 text-sm leading-5">
                <div className="min-w-0 truncate font-semibold">{destino ? <LinkInterno href={destino.href} area={destino.area}>{m.produto}</LinkInterno> : m.produto}</div>
                <div className="text-xs text-ink-3">{dataBR(m.data)} · {quantidadeLancada(m, un, false, false)}</div>
              </li>;
            })}</ul>}
      </div>
    </section>

      </TabsContent>
    </Tabs>
    <ReferenciaCatalogoPorEndereco />

    {baixa && configuracao && <AbrirFormulario titulo="Dar baixa" onFechar={() => setBaixa(null)}>
      <BaixaEstoque modo={configuracao.modo} produtoInicial={baixa.produto} sitioInicial={sitioEfetivo}
      tipoInicial={baixa.perda ? "PERDA" : "CONSUMO_INTERNO"} onFechar={() => setBaixa(null)}
      onSalvo={salva => { setBaixa(null); setBaixaSalva(salva); recarregarTudo(); }} />
    </AbrirFormulario>}
    {transferindo && configuracao?.modo === "POR_SITIO" && <AbrirFormulario titulo="Transferir estoque entre sítios" onFechar={() => setTransferindo(false)}>
      <TransferirEstoque sitios={ativos} onFechar={() => setTransferindo(false)} onSalvo={() => { setTransferindo(false); recarregarTudo(); }} />
    </AbrirFormulario>}
    {cadastrandoProduto && podeCadastrarProduto && <AbrirFormulario titulo="Novo produto" onFechar={() => setCadastrandoProduto(false)}>
      <FormProduto produto={null} onFechar={() => setCadastrandoProduto(false)} onSalvo={(salvo) => { setCadastrandoProduto(false); setProdutoCriado(salvo); recarregarTudo(); }} />
    </AbrirFormulario>}
    {movimentoAberto && <AbrirFormulario titulo="Movimento de estoque" onFechar={() => setMovimentoAberto(null)}>
      <MovimentoEstoqueModal movimentoId={movimentoAberto.id} propriedadeId={movimentoAberto.propriedadeId} unidade={movimentoAberto.unidade}
      nomeSitio={id => propriedades.find(sitio => sitio.id === id)?.nome} onEstornado={() => { setBaixaSalva(null); recarregarTudo(); }} onFechar={() => setMovimentoAberto(null)} />
    </AbrirFormulario>}
  </PaginaFinanceira>;
}

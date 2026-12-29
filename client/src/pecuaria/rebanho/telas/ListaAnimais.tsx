import { isListaAnimaisRebanho } from "../../../router";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Fragment, lazy, Suspense, type ReactNode } from "react";
import { EsqueletoFormulario } from "@/components/Esqueleto";
import { LimiteCarregamentoArea } from "@/components/LimiteCarregamentoArea";
import { useTelaPequena } from "@/financeiro/useTelaPequena";
import { OrdenarConsulta, type ControleOrdenacao } from "@/financeiro/OrdenarConsulta";
import { Settings2 } from "lucide-react";
import { filtrosDasColunas, type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { DatePicker } from "@/components/DatePicker";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { CampoFiltro, GrupoCamposFiltro, PainelFiltros } from "@/financeiro/PainelFiltros";
import { MultiSelect } from "../../../components/MultiSelect";
// Lista de animais — BarraFiltros + TabelaFinanceira + Paginacao (servidor),
// no padrão de OperacoesFinanceiras.tsx. Seleção múltipla habilita
// "Movimentar N animais"; ações de linha são Editar e Movimentar.
//
// Filtros: os campos ficam sincronizados com a query string da URL (leitura na
// montagem e `history.replaceState` ao aplicar o painel ou alterar a busca) para que cards/barras da
// Visão geral e outras telas possam linkar direto para um recorte da lista
// (ex.: `?categoriaId=…`, `?situacao=BAIXADO&baixaDe=…`). O pathname continua
// intacto — só a query muda — então o roteamento por aba (router.ts) não é
// afetado.

import { useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/Toast";
import type { AcaoSanitariaColetiva } from "../sanidade/FormColetivoSanitario";
import { PesagemColetiva } from "../manejo/ManejoAnimal";
import { ArrowRightLeft, ChevronRight, Pencil, Plus, Search } from "lucide-react";
import { listarAnimais, buscarFichaAnimal, listarCategorias, obterCatalogos, RebanhoApiError } from "../api";
import type { AnimalFicha, AnimalResumo, Aptidao, CategoriaDTO, Catalogos, ListarFiltros, Origem, PapelReprodutivo, Sexo, Situacao, TipoBaixa } from "../types";
import { formatarDataBR, formatarIdade, rotuloAptidao, rotuloOpcaoCategoria, rotuloPapelReprodutivo, rotuloSituacao, rotuloTipoBaixa } from "../lib/rotulos";
import { formatarGmd } from "../lib/peso";
import { CategoriaPill, Paginacao, useAoMovimentarComToast } from "../ui";
import { FormDadosAnimal } from "../forms/FormDadosAnimal";
import { FormMovimentar } from "../forms/FormMovimentar";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { navegarPara } from "../../../router";
import { Button, type ColunaTabela, Empty, ErrorBox, PageHeader, PaginaFinanceira, Panel, Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { NavRebanho } from "./NavRebanho";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import "./lista-animais.css";
import "./rotinas-aprovadas.css";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import type { CatalogoColunas } from "../../../components/colunas/aplicarColunas";
import { useColunasConfiguradas } from "../../../components/colunas/useColunasConfiguradas";

// A lista também aparece fora de Sanidade. Só a operação coletiva usa
// os formulários de aplicação, coleta e protocolo.
const FormColetivoSanitario = lazy(() => import("../sanidade/FormColetivoSanitario").then(m => ({ default: m.FormColetivoSanitario })));

const ITENS_POR_PAGINA = 20;

/** valores sentinela da opção "categoria" — não colidem com uuid de categoria real */
const CATEGORIA_SEM = "__sem_categoria__";
const CATEGORIA_FORCADA = "__so_forcadas__";

/** tipos de baixa oferecidos no filtro — CADASTRO_INDEVIDO é interno do "excluir cadastro" e não aparece aqui */
const TIPOS_BAIXA_FILTRO: TipoBaixa[] = ["VENDA", "ABATE", "MORTE", "DOACAO", "EXTRAVIO", "COMPRA_ESTORNADA", "NAO_DETERMINADO"];

type OpcaoOrdenacao = { valor: string; ordenar: "brinco" | "nascimento" | "entrada" | "ultimoPeso" | "gmd"; direcao: "asc" | "desc"; rotulo: string };
const OPCOES_ORDENACAO: OpcaoOrdenacao[] = [
  { valor: "brinco", ordenar: "brinco", direcao: "asc", rotulo: "Brinco" },
  { valor: "nascimento-desc", ordenar: "nascimento", direcao: "desc", rotulo: "Nascimento — mais novos" },
  { valor: "nascimento-asc", ordenar: "nascimento", direcao: "asc", rotulo: "Nascimento — mais velhos" },
  { valor: "entrada-desc", ordenar: "entrada", direcao: "desc", rotulo: "Entrada — recentes" },
  { valor: "entrada-asc", ordenar: "entrada", direcao: "asc", rotulo: "Entrada — antigas" },
];
OPCOES_ORDENACAO.push(
  { valor: "brinco-desc", ordenar: "brinco", direcao: "desc", rotulo: "Brinco — Z–A" },
  { valor: "ultimoPeso-asc", ordenar: "ultimoPeso", direcao: "asc", rotulo: "Último peso — menor primeiro" },
  { valor: "ultimoPeso-desc", ordenar: "ultimoPeso", direcao: "desc", rotulo: "Último peso — maior primeiro" },
  { valor: "gmd-asc", ordenar: "gmd", direcao: "asc", rotulo: "GMD — menor primeiro" },
  { valor: "gmd-desc", ordenar: "gmd", direcao: "desc", rotulo: "GMD — maior primeiro" },
);
const ORDENACAO_PADRAO = OPCOES_ORDENACAO[0].valor;

function acharOrdenacao(ordenar: string | null, direcao: string | null): string {
  const achada = OPCOES_ORDENACAO.find((o) => o.ordenar === ordenar && o.direcao === direcao);
  return achada ? achada.valor : ORDENACAO_PADRAO;
}

/** Lê os filtros iniciais da query string (deep-link vindo da Visão geral, de Cadastros etc.). */
function lerFiltrosDaUrl(params = new URLSearchParams(window.location.search)) {
  const semCategoria = params.get("semCategoria") === "true";
  const categoriaOrigemManual = params.get("categoriaOrigem") === "MANUAL";
  return {
    busca: params.get("busca") ?? "",
    propriedadeId: params.get("propriedadeId") ?? "",
    loteId: params.get("loteId") ?? "",
    categoriaId: semCategoria ? CATEGORIA_SEM : categoriaOrigemManual ? CATEGORIA_FORCADA : (params.get("categoriaId") ?? ""),
    aptidao: (params.get("aptidao") ?? "") as Aptidao | "",
    papelReprodutivo: (params.get("papelReprodutivo") ?? "") as PapelReprodutivo | "",
    situacao: (params.has("situacoes") ? "TODOS" : params.get("situacao") ?? "ATIVO") as Situacao | "TODOS",
    sexo: (params.get("sexo") ?? "") as Sexo | "",
    origem: (params.get("origem") ?? "") as Origem | "",
    racaId: params.get("racaId") ?? "",
    idadeMinMeses: params.get("idadeMinMeses") ?? "",
    idadeMaxMeses: params.get("idadeMaxMeses") ?? "",
    tipoBaixa: (params.get("tipoBaixa") ?? "") as TipoBaixa | "",
    baixaDe: params.get("baixaDe") ?? "",
    baixaAte: params.get("baixaAte") ?? "",
    ordenacao: acharOrdenacao(params.get("ordenar"), params.get("direcao")),
  };
}

const GRUPOS_COLUNAS_ANIMAIS: Record<string, string> = {
  brinco: "Identificação", categoria: "Identificação", idade: "Identificação", aptidao: "Identificação", situacao: "Identificação",
  sitio: "Localização", lote: "Localização", papel: "Reprodução", reproducao: "Reprodução", del: "Leite", peso: "Desempenho", gmd: "Desempenho",
};
const catalogoColunasAnimais = (): CatalogoColunas => ({
  tabela: "rebanho.animais", nome: "Rebanho › Animais", fixa: "brinco", automaticasInicio: ["selecionar"], automaticasFim: ["acoes"],
  contextuais: ["sitio"], padrao: ["brinco", "categoria", "lote", "situacao"], grupos: GRUPOS_COLUNAS_ANIMAIS,
});

const FAMILIAS = { propriedadeIds: "propriedadeId", loteIds: "loteId", categoriaIds: "categoriaId", aptidoes: "aptidao", papeisReprodutivos: "papelReprodutivo", situacoes: "situacao", sexos: "sexo", origens: "origem", racaIds: "racaId" } as const;
type Familia = keyof typeof FAMILIAS;
type RascunhoFiltros = Omit<ReturnType<typeof lerFiltrosDaUrl>, "busca"> & { multiplos: Record<Familia, string[]>; mostrarColunasAdicionais: boolean };
function lerMultiplos() {
  const p = new URLSearchParams(window.location.search);
  return Object.fromEntries(Object.keys(FAMILIAS).map(k => [k, k === "propriedadeIds" && getPropriedadeAtiva() != null ? [] : p.getAll(k)])) as Record<Familia, string[]>;
}
function papelNaLista(item: AnimalResumo) {
  if (item.papelReprodutivoEstado === "CONFLITO") return "Papel em revisão";
  return item.papelReprodutivo && item.papelReprodutivo !== "NENHUM" ? rotuloPapelReprodutivo(item.papelReprodutivo) : null;
}

const ROTULOS_REPRODUCAO: Record<string, string> = {
  GESTANTE: "Gestante", VAZIA: "Vazia", APTA: "Apta", AGUARDANDO_DIAGNOSTICO: "DG pend.",
};

function reproducaoNaLista(item: AnimalResumo) {
  return item.sexo === "F" ? ROTULOS_REPRODUCAO[item.contextoCartao?.situacaoReprodutiva ?? ""] ?? null : null;
}

function diasLactacaoNaLista(item: AnimalResumo) {
  const produtivo = item.contextoCartao?.produtivo;
  return item.sexo === "F" && produtivo?.situacaoProdutiva === "LACTANTE" && produtivo.del != null
    ? `${produtivo.del.toLocaleString("pt-BR")} dias` : null;
}

function pillSituacao(situacao: Situacao) {
  return <Pill tone={situacao === "ATIVO" ? "green" : "neutral"}>{rotuloSituacao(situacao)}</Pill>;
}

function AjudaCelula({ texto, children }: { texto: string; children: ReactNode }) {
  return <Popover><PopoverTrigger asChild>
    <button type="button" className="animal-ajuda-celula h-auto" aria-label={texto} onClick={e => e.stopPropagation()}>{children}</button>
  </PopoverTrigger><PopoverContent className="w-auto max-w-xs rounded-lg text-sm" aria-label={texto} onClick={e => e.stopPropagation()}>{texto}</PopoverContent></Popover>;
}

export function ListaAnimais({ onAbrirAnimal, onNovoAnimal, cabecalhoSanidade, onSalvoSanidade, podeLancar = true, variante = "rebanho" }: {
  onAbrirAnimal: (id: string) => void;
  onNovoAnimal?: () => void;
  cabecalhoSanidade?: ReactNode;
  onSalvoSanidade?: () => void;
  podeLancar?: boolean;
  variante?: "rebanho" | "pesagem" | "sanidade";
}) {
  const sanidade = variante === "sanidade";
  const toast = useToast();
  const pesagem = variante === "pesagem";
  const listaCompacta = useTelaPequena(900) && !pesagem;
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [mostrarColunasAdicionais, setMostrarColunasAdicionais] = useState(false);
  const sitioGlobal = useMemo(() => getPropriedadeAtiva(), []);
  const filtrosUrl = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return lerFiltrosDaUrl(sanidade && params.get("aba") !== "animais" ? new URLSearchParams() : params);
  }, [sanidade]);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [categorias, setCategorias] = useState<CategoriaDTO[]>([]);
  const [itens, setItens] = useState<AnimalResumo[]>([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [revisao, setRevisao] = useState(0);

  const [textoBusca, setTextoBusca] = useState(filtrosUrl.busca);
  const [busca, setBusca] = useState(filtrosUrl.busca);
  const [propriedadeId, setPropriedadeId] = useState<string>(sitioGlobal != null ? String(sitioGlobal) : filtrosUrl.propriedadeId);
  const [loteId, setLoteId] = useState(filtrosUrl.loteId);
  const [categoriaId, setCategoriaId] = useState(filtrosUrl.categoriaId);
  const [aptidao, setAptidao] = useState<Aptidao | "">(filtrosUrl.aptidao);
  const [papelReprodutivo, setPapelReprodutivo] = useState<PapelReprodutivo | "">(filtrosUrl.papelReprodutivo);
  const [situacao, setSituacao] = useState<Situacao | "TODOS">(filtrosUrl.situacao);
  const [sexo, setSexo] = useState<Sexo | "">(filtrosUrl.sexo);
  const [origem, setOrigem] = useState<Origem | "">(filtrosUrl.origem);
  const [racaId, setRacaId] = useState(filtrosUrl.racaId);
  const [idadeMinMeses, setIdadeMinMeses] = useState(filtrosUrl.idadeMinMeses);
  const [idadeMaxMeses, setIdadeMaxMeses] = useState(filtrosUrl.idadeMaxMeses);
  const [tipoBaixa, setTipoBaixa] = useState<TipoBaixa | "">(filtrosUrl.tipoBaixa);
  const [baixaDe, setBaixaDe] = useState(filtrosUrl.baixaDe);
  const [baixaAte, setBaixaAte] = useState(filtrosUrl.baixaAte);
  const [ordenacao, setOrdenacao] = useState(filtrosUrl.ordenacao);
  const [pagina, setPagina] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1));
  const [porPagina, setPorPagina] = useState(ITENS_POR_PAGINA);
  const [multiplos, setMultiplos] = useState(lerMultiplos);
  const [rascunho, setRascunho] = useState<RascunhoFiltros | null>(null);
  const iniciarFiltros = () => {
    setRascunho({ propriedadeId, loteId, categoriaId, aptidao, papelReprodutivo, situacao, sexo, origem, racaId, idadeMinMeses, idadeMaxMeses, tipoBaixa, baixaDe, baixaAte, ordenacao, multiplos, mostrarColunasAdicionais });
  };
  const abrirFiltros = () => { iniciarFiltros(); setFiltrosAbertos(true); };
  const editarFiltro = <K extends keyof RascunhoFiltros,>(campo: K, valor: RascunhoFiltros[K]) => setRascunho(r => r && ({ ...r, [campo]: valor }));
  const aplicarFiltros = () => {
    if (!rascunho) return;
    setPropriedadeId(rascunho.propriedadeId); setLoteId(rascunho.loteId); setCategoriaId(rascunho.categoriaId);
    setAptidao(rascunho.aptidao); setPapelReprodutivo(rascunho.papelReprodutivo); setSituacao(rascunho.situacao);
    setSexo(rascunho.sexo); setOrigem(rascunho.origem); setRacaId(rascunho.racaId);
    setIdadeMinMeses(rascunho.idadeMinMeses); setIdadeMaxMeses(rascunho.idadeMaxMeses);
    setTipoBaixa(rascunho.tipoBaixa); setBaixaDe(rascunho.baixaDe); setBaixaAte(rascunho.baixaAte);
    setOrdenacao(rascunho.ordenacao); setMultiplos(rascunho.multiplos); setMostrarColunasAdicionais(rascunho.mostrarColunasAdicionais);
    if (rascunho.propriedadeId !== propriedadeId || rascunho.multiplos.propriedadeIds !== multiplos.propriedadeIds) setSelecionados(new Map());
    setPagina(1); setFiltrosAbertos(false);
  };
  const limparRascunho = () => setRascunho(r => r && ({ ...r,
    propriedadeId: sitioGlobal != null ? String(sitioGlobal) : "", loteId: "", categoriaId: "", aptidao: "", papelReprodutivo: "", situacao: "ATIVO", sexo: "", origem: "", racaId: "",
    idadeMinMeses: "", idadeMaxMeses: "", tipoBaixa: "", baixaDe: "", baixaAte: "", ordenacao: ORDENACAO_PADRAO,
    multiplos: { propriedadeIds: [], loteIds: [], categoriaIds: [], aptidoes: [], papeisReprodutivos: [], situacoes: [], sexos: [], origens: [], racaIds: [] },
  }));

  const [selecionados, setSelecionados] = useState<Map<string, AnimalResumo>>(new Map());
  const [pesando, setPesando] = useState(false);
  const [coletivoSanitario, setColetivoSanitario] = useState<{ tipo: AcaoSanitariaColetiva; animais: AnimalResumo[] } | null>(null);
  const botoesSanidade = useRef<Partial<Record<AcaoSanitariaColetiva, HTMLButtonElement | null>>>({});
  function abrirColetivo(tipo: AcaoSanitariaColetiva) {
    if (!podeLancar || !selecionados.size) return;
    const visiveis = itens.filter(a => selecionados.has(a.id));
    const idsVisiveis = new Set(visiveis.map(a => a.id));
    const demais = [...selecionados.values()].filter(a => !idsVisiveis.has(a.id));
    setColetivoSanitario({ tipo, animais: [...visiveis, ...demais] });
  }
  function voltarDoColetivo() {
    const tipo = coletivoSanitario?.tipo;
    setColetivoSanitario(null);
    if (tipo) requestAnimationFrame(() => botoesSanidade.current[tipo]?.focus());
  }
  const [editando, setEditando] = useState<AnimalFicha | null>(null);
  const [carregandoEdicaoId, setCarregandoEdicaoId] = useState<string | null>(null);
  const [movimentando, setMovimentando] = useState<{ animais: AnimalResumo[]; propriedadeId?: number | null; loteId?: string | null } | null>(null);

  // Situação inclui baixados: libera os filtros de tipo e período da baixa.
  const mostrarBaixa = multiplos.situacoes.length ? multiplos.situacoes.includes("BAIXADO") : situacao === "BAIXADO" || situacao === "TODOS";
  const opcaoOrdenacao = OPCOES_ORDENACAO.find((o) => o.valor === ordenacao) ?? OPCOES_ORDENACAO[0];
  const controleOrdenacao: ControleOrdenacao = {
    campo: opcaoOrdenacao.ordenar, direcao: opcaoOrdenacao.direcao,
    campos: [{ chave: "brinco", rotulo: "Brinco", tipo: "texto" }, { chave: "ultimoPeso", rotulo: "Último peso", tipo: "numero" }, { chave: "gmd", rotulo: "GMD", tipo: "numero" }, { chave: "nascimento", rotulo: "Nascimento", tipo: "data" }, { chave: "entrada", rotulo: "Data de entrada", tipo: "data" }],
    mudar: v => { setOrdenacao(acharOrdenacao(v.campo, v.direcao)); setPagina(1); setSelecionados(new Map()); },
    restaurar: () => { setOrdenacao(ORDENACAO_PADRAO); setPagina(1); setSelecionados(new Map()); },
  };
  // A idade atual cresce à medida que a data de nascimento diminui.
  // Para animais baixados, a idade usa a data da baixa e exige outra ordenação de servidor.
  const ordemCabecalho: ControleOrdenacao = {
    ...controleOrdenacao,
    campo: opcaoOrdenacao.ordenar === "ultimoPeso" ? "peso" : opcaoOrdenacao.ordenar === "nascimento" && !mostrarBaixa ? "idade" : opcaoOrdenacao.ordenar,
    direcao: opcaoOrdenacao.ordenar === "nascimento" ? (opcaoOrdenacao.direcao === "asc" ? "desc" : "asc") : opcaoOrdenacao.direcao,
    campos: controleOrdenacao.campos.map(c => c.chave === "ultimoPeso" ? { ...c, chave: "peso" } : c.chave === "nascimento" && !mostrarBaixa ? { chave: "idade", rotulo: "Idade", tipo: "numero" } : c),
    mudar: v => controleOrdenacao.mudar(v.campo === "idade" ? { campo: "nascimento", direcao: v.direcao === "asc" ? "desc" : "asc" } : v.campo === "peso" ? { ...v, campo: "ultimoPeso" } : v),
  };

  useEffect(() => { obterCatalogos().then(setCatalogos).catch((e) => setErro(e instanceof Error ? e.message : String(e))); }, []);
  useEffect(() => { listarCategorias().then((r) => setCategorias(r.itens)).catch(() => undefined); }, []);
  useEffect(() => {
    if (!catalogos || sitioGlobal == null) return;
    const validos = new Set(catalogos.lotes.filter(l => l.propriedadeId === sitioGlobal).map(l => l.id));
    if (loteId && !validos.has(loteId)) setLoteId("");
    setMultiplos(m => m.loteIds.some(id => !validos.has(id)) ? { ...m, loteIds: m.loteIds.filter(id => validos.has(id)) } : m);
  }, [catalogos, sitioGlobal, loteId]);


  useEffect(() => {
    let vigente = true;
    setCarregando(true); setErro(null);
    setItens([]);
    let recuperandoPagina = false;
    const listas: Pick<ListarFiltros, Familia> = {
      propriedadeIds: sitioGlobal == null && multiplos.propriedadeIds.length ? multiplos.propriedadeIds.map(Number) : undefined,
      loteIds: multiplos.loteIds.length ? multiplos.loteIds : undefined,
      categoriaIds: multiplos.categoriaIds.length ? multiplos.categoriaIds : undefined,
      aptidoes: multiplos.aptidoes.length ? multiplos.aptidoes as Aptidao[] : undefined,
      papeisReprodutivos: multiplos.papeisReprodutivos.length ? multiplos.papeisReprodutivos as PapelReprodutivo[] : undefined,
      situacoes: multiplos.situacoes.length ? multiplos.situacoes as Situacao[] : undefined,
      sexos: multiplos.sexos.length ? multiplos.sexos as Sexo[] : undefined,
      origens: multiplos.origens.length ? multiplos.origens as Origem[] : undefined,
      racaIds: multiplos.racaIds.length ? multiplos.racaIds : undefined,
    };
    listarAnimais({
      comContexto: !pesagem,
      ...listas,
      busca: busca.trim() || undefined,
      propriedadeId: listas.propriedadeIds ? undefined : propriedadeId ? Number(propriedadeId) : undefined,
      loteId: listas.loteIds ? undefined : loteId || undefined,
      categoriaId: !listas.categoriaIds && categoriaId && categoriaId !== CATEGORIA_SEM && categoriaId !== CATEGORIA_FORCADA ? categoriaId : undefined,
      semCategoria: categoriaId === CATEGORIA_SEM ? true : undefined,
      categoriaOrigem: categoriaId === CATEGORIA_FORCADA ? "MANUAL" : undefined,
      aptidao: listas.aptidoes ? undefined : aptidao || undefined,
      papelReprodutivo: listas.papeisReprodutivos ? undefined : papelReprodutivo || undefined,
      situacao: listas.situacoes ? undefined : situacao,
      sexo: listas.sexos ? undefined : sexo || undefined,
      origem: listas.origens ? undefined : origem || undefined,
      racaId: listas.racaIds ? undefined : racaId || undefined,
      idadeMinMeses: idadeMinMeses !== "" && !Number.isNaN(Number(idadeMinMeses)) ? Number(idadeMinMeses) : undefined,
      idadeMaxMeses: idadeMaxMeses !== "" && !Number.isNaN(Number(idadeMaxMeses)) ? Number(idadeMaxMeses) : undefined,
      tipoBaixa: mostrarBaixa && tipoBaixa ? tipoBaixa : undefined,
      baixaDe: mostrarBaixa && baixaDe ? baixaDe : undefined,
      baixaAte: mostrarBaixa && baixaAte ? baixaAte : undefined,
      ordenar: opcaoOrdenacao.ordenar,
      direcao: opcaoOrdenacao.direcao,
      page: pagina,
      pageSize: porPagina,
    })
      .then((resultado) => {
        if (!vigente) return;
        const ultimaPagina = Math.max(1, Math.ceil(resultado.total / porPagina));
        if (pagina > ultimaPagina) {
          recuperandoPagina = true;
          setPagina(ultimaPagina);
          return;
        }
        setItens(resultado.itens); setTotal(resultado.total);
      })
      .catch((e) => { if (vigente) setErro(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (vigente && !recuperandoPagina) setCarregando(false); });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca, propriedadeId, loteId, categoriaId, aptidao, papelReprodutivo, situacao, sexo, origem, racaId, idadeMinMeses, idadeMaxMeses, mostrarBaixa, tipoBaixa, baixaDe, baixaAte, opcaoOrdenacao, pagina, porPagina, revisao, multiplos, sitioGlobal, pesagem]);

  const contextoAntesModal = useRef<string | null>(null);
  useEffect(() => {
    const restaurar = () => { if (!isListaAnimaisRebanho(window.location.pathname)) { const retorno = new URLSearchParams(window.location.search).get("retorno"); contextoAntesModal.current = retorno; return; } const mesmoContexto = contextoAntesModal.current === window.location.pathname + window.location.search + window.location.hash; contextoAntesModal.current = null; const f = lerFiltrosDaUrl(); setMultiplos(lerMultiplos()); setTextoBusca(f.busca); setBusca(f.busca); setPropriedadeId(sitioGlobal != null ? String(sitioGlobal) : f.propriedadeId); setLoteId(f.loteId); setCategoriaId(f.categoriaId); setAptidao(f.aptidao); setPapelReprodutivo(f.papelReprodutivo); setSituacao(f.situacao); setSexo(f.sexo); setOrigem(f.origem); setRacaId(f.racaId); setIdadeMinMeses(f.idadeMinMeses); setIdadeMaxMeses(f.idadeMaxMeses); setTipoBaixa(f.tipoBaixa); setBaixaDe(f.baixaDe); setBaixaAte(f.baixaAte); setOrdenacao(f.ordenacao); setPagina(Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1)); if (!mesmoContexto) setSelecionados(new Map()); };
    window.addEventListener("popstate", restaurar); return () => window.removeEventListener("popstate", restaurar);
  }, [sitioGlobal]);
  // busca só dispara depois de 300 ms sem digitar
  useEffect(() => {
    const t = setTimeout(() => { if (textoBusca !== busca) { setBusca(textoBusca); setPagina(1); } }, 300);
    return () => clearTimeout(t);
  }, [textoBusca, busca]);

  // mantém a query string em sincronia com os filtros ativos, sem tocar no pathname
  // (o roteamento por aba olha só `window.location.pathname` — ver router.ts)
  useEffect(() => {
    if (!isListaAnimaisRebanho(window.location.pathname)) return;
    const params = new URLSearchParams();
    if (busca) params.set("busca", busca);
    if (sitioGlobal == null && propriedadeId) params.set("propriedadeId", propriedadeId);
    if (loteId) params.set("loteId", loteId);
    if (categoriaId === CATEGORIA_SEM) params.set("semCategoria", "true");
    else if (categoriaId === CATEGORIA_FORCADA) params.set("categoriaOrigem", "MANUAL");
    else if (categoriaId) params.set("categoriaId", categoriaId);
    if (aptidao) params.set("aptidao", aptidao);
    if (papelReprodutivo) params.set("papelReprodutivo", papelReprodutivo);
    if (situacao !== "ATIVO") params.set("situacao", situacao);
    if (sexo) params.set("sexo", sexo);
    if (origem) params.set("origem", origem);
    if (racaId) params.set("racaId", racaId);
    if (idadeMinMeses) params.set("idadeMinMeses", idadeMinMeses);
    if (idadeMaxMeses) params.set("idadeMaxMeses", idadeMaxMeses);
    if (mostrarBaixa && tipoBaixa) params.set("tipoBaixa", tipoBaixa);
    if (mostrarBaixa && baixaDe) params.set("baixaDe", baixaDe);
    if (mostrarBaixa && baixaAte) params.set("baixaAte", baixaAte);
    if (ordenacao !== ORDENACAO_PADRAO) { params.set("ordenar", opcaoOrdenacao.ordenar); params.set("direcao", opcaoOrdenacao.direcao); }
    for (const plural of Object.keys(FAMILIAS) as Familia[]) {
      if (plural === "propriedadeIds" && sitioGlobal != null) continue;
      if (multiplos[plural].length) { params.delete(FAMILIAS[plural]); multiplos[plural].forEach(v => params.append(plural, v)); }
    }
    if (pagina > 1) params.set("page", String(pagina));
    const query = params.toString();
    const novaUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    if (novaUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, "", novaUrl);
  }, [busca, propriedadeId, loteId, categoriaId, aptidao, papelReprodutivo, situacao, sexo, origem, racaId, idadeMinMeses, idadeMaxMeses, mostrarBaixa, tipoBaixa, baixaDe, baixaAte, ordenacao, opcaoOrdenacao, sitioGlobal, multiplos, pagina]);

  /** Troca um filtro e volta para a página 1 no mesmo render — uma única busca.
   * A seleção coletiva é independente da busca: o produtor pode refinar a lista sem
   * perder animais que já marcou em outra página ou filtro. */
  const filtrar = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPagina(1); };

  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const lotesDoSitio = catalogos?.lotes.filter(lote => rascunho?.multiplos.propriedadeIds.length && sitioGlobal == null
    ? rascunho.multiplos.propriedadeIds.includes(String(lote.propriedadeId))
    : !rascunho?.propriedadeId || String(lote.propriedadeId) === rascunho.propriedadeId) ?? [];
  const mostrarBaixaRascunho = rascunho && (rascunho.multiplos.situacoes.length
    ? rascunho.multiplos.situacoes.includes("BAIXADO") : rascunho.situacao === "BAIXADO" || rascunho.situacao === "TODOS");

  // baixados não entram na seleção em massa (K3) — ela é sempre uma movimentação, e baixado não se movimenta
  const itensSelecionaveis = useMemo(() => itens.filter((item) => item.situacao === "ATIVO"), [itens]);
  const alternarSelecao = (animal: AnimalResumo) => { if (animal.situacao !== "ATIVO") return; setSelecionados((atual) => { const novo = new Map(atual); if (novo.has(animal.id)) novo.delete(animal.id); else novo.set(animal.id, animal); return novo; }); };
  const todosDaPaginaSelecionados = itensSelecionaveis.length > 0 && itensSelecionaveis.every((item) => selecionados.has(item.id));
  const alternarSelecaoTodos = () => setSelecionados((atual) => {
    const novo = new Map(atual);
    if (todosDaPaginaSelecionados) itensSelecionaveis.forEach((item) => novo.delete(item.id));
    else itensSelecionaveis.forEach((item) => novo.set(item.id, item));
    return novo;
  });

  // guarda o id do último clique: uma resposta de um clique anterior que chega depois é ignorada (U3)
  const edicaoSolicitadaRef = useRef<string | null>(null);
  const editar = async (id: string) => {
    edicaoSolicitadaRef.current = id;
    setCarregandoEdicaoId(id); setErro(null);
    try {
      const ficha = await buscarFichaAnimal(id);
      if (edicaoSolicitadaRef.current === id) setEditando(ficha);
    } catch (e) {
      if (edicaoSolicitadaRef.current === id) setErro(e instanceof RebanhoApiError ? e.message : e instanceof Error ? e.message : String(e));
    } finally {
      if (edicaoSolicitadaRef.current === id) setCarregandoEdicaoId(null);
    }
  };
  const recarregar = async () => { setRevisao((v) => v + 1); };
  const aoMovimentar = useAoMovimentarComToast(recarregar);

  const filtrosAtivos = [
    ...(!multiplos.propriedadeIds.length && propriedadeId && sitioGlobal == null ? [{ rotulo: `Sítio: ${catalogos?.propriedades.find(p => String(p.id) === propriedadeId)?.nome ?? "Selecionado"}`, limpar: () => { filtrar(setPropriedadeId)(""); setLoteId(""); } }] : []),
    ...(!multiplos.loteIds.length && loteId ? [{ rotulo: `Lote: ${catalogos?.lotes.find(l => l.id === loteId)?.nome ?? "Selecionado"}`, limpar: () => filtrar(setLoteId)("") }] : []),
    ...(!multiplos.categoriaIds.length && categoriaId ? [{ rotulo: `Categoria: ${categoriaId === CATEGORIA_SEM ? "Sem categoria" : categoriaId === CATEGORIA_FORCADA ? "Só forçadas" : categorias.find(c => c.id === categoriaId)?.nome ?? "Selecionada"}`, limpar: () => filtrar(setCategoriaId)("") }] : []),
    ...(!multiplos.situacoes.length && situacao !== "TODOS" ? [{ rotulo: `Situação: ${situacao === "ATIVO" ? "Ativos" : "Baixados"}`, limpar: () => filtrar(setSituacao)("TODOS") }] : []),
    ...(!multiplos.sexos.length && sexo ? [{ rotulo: `Sexo: ${sexo === "F" ? "Fêmeas" : "Machos"}`, limpar: () => filtrar(setSexo)("") }] : []),
    ...(!multiplos.origens.length && origem ? [{ rotulo: `Origem: ${origem === "NASCIDO" ? "Nascido" : "Comprado"}`, limpar: () => filtrar(setOrigem)("") }] : []),
    ...(!multiplos.racaIds.length && racaId ? [{ rotulo: `Raça: ${catalogos?.racas.find(r => r.id === racaId)?.nome ?? "Selecionada"}`, limpar: () => filtrar(setRacaId)("") }] : []),
    ...(idadeMinMeses ? [{ rotulo: `Idade mínima: ${idadeMinMeses} meses`, limpar: () => filtrar(setIdadeMinMeses)("") }] : []),
    ...(idadeMaxMeses ? [{ rotulo: `Idade máxima: ${idadeMaxMeses} meses`, limpar: () => filtrar(setIdadeMaxMeses)("") }] : []),
    ...(!multiplos.aptidoes.length && aptidao ? [{ rotulo: `Finalidade: ${rotuloAptidao(aptidao)}`, limpar: () => filtrar(setAptidao)("") }] : []),
    ...(!multiplos.papeisReprodutivos.length && papelReprodutivo ? [{ rotulo: `Papel: ${rotuloPapelReprodutivo(papelReprodutivo)}`, limpar: () => filtrar(setPapelReprodutivo)("") }] : []),
    ...(mostrarBaixa && tipoBaixa ? [{ rotulo: `Baixa: ${rotuloTipoBaixa(tipoBaixa)}`, limpar: () => filtrar(setTipoBaixa)("") }] : []),
    ...(mostrarBaixa && baixaDe ? [{ rotulo: `Baixa de: ${formatarDataBR(baixaDe)}`, limpar: () => filtrar(setBaixaDe)("") }] : []),
    ...(mostrarBaixa && baixaAte ? [{ rotulo: `Baixa até: ${formatarDataBR(baixaAte)}`, limpar: () => filtrar(setBaixaAte)("") }] : []),
  ];
  const campoMultiplo = (familia: Familia, label: string, options: { value: string; label: string }[]) => {
    if (!rascunho) return null;
    const legado = rascunho[FAMILIAS[familia]];
    const valor = rascunho.multiplos[familia].length ? rascunho.multiplos[familia] : legado && options.some(o => o.value === legado) ? [legado] : [];
    return <MultiSelect compacto label={label} placeholder={familia === "situacoes" ? "Ativos e baixados" : "Todas as opções"} contentClassName="z-[1300]" options={options} value={valor} onValueChange={valores => {
      setRascunho(r => r && ({ ...r, [FAMILIAS[familia]]: familia === "situacoes" ? "TODOS" : "",
        ...(familia === "propriedadeIds" ? { loteId: "" } : {}),
        multiplos: { ...r.multiplos, [familia]: valores, ...(familia === "propriedadeIds" ? { loteIds: [] } : {}) },
      }));
    }}/>;
  };
  const campoColuna = (chave: string, familia: Familia, rotulo: string, opcoes: {value:string;label:string}[]): CampoConsulta => ({chave,ativo:!!multiplos[familia].length||!!({propriedadeIds:propriedadeId,loteIds:loteId,categoriaIds:categoriaId,aptidoes:aptidao,papeisReprodutivos:papelReprodutivo,situacoes:situacao!=="TODOS"?situacao:"",sexos:sexo,origens:origem,racaIds:racaId}[familia]),conteudo:campoMultiplo(familia,rotulo,opcoes),limpar:()=>setRascunho(r=>r&&({...r,[FAMILIAS[familia]]:familia==="situacoes"?"TODOS":"",multiplos:{...r.multiplos,[familia]:[]}}))});
  const camposColunas: CampoConsulta[] = [
    campoColuna("categoria","categoriaIds","Categoria",categorias.map(c=>({value:c.id,label:rotuloOpcaoCategoria(categorias,c)}))),
    campoColuna("lote","loteIds","Lote",lotesDoSitio.map(l=>({value:l.id,label:l.nome}))),
    ...(sitioGlobal==null?[campoColuna("sitio","propriedadeIds","Sítio",catalogos?.propriedades.map(p=>({value:String(p.id),label:p.nome}))??[])]:[]),
    campoColuna("aptidao","aptidoes","Finalidade",[{value:"LEITE",label:"Leite"},{value:"CORTE",label:"Corte"},{value:"REPRODUCAO",label:"Reprodução"}]),
    campoColuna("papel","papeisReprodutivos","Papel reprodutivo",[{value:"NENHUM",label:"Nenhum"},{value:"RECEPTORA",label:"Receptora"},{value:"DOADORA",label:"Doadora"}]),
    campoColuna("situacao","situacoes","Situação",[{value:"ATIVO",label:"Ativos"},{value:"BAIXADO",label:"Baixados"}]),
    {chave:"idade",ativo:!!idadeMinMeses||!!idadeMaxMeses,limpar:()=>{editarFiltro("idadeMinMeses","");editarFiltro("idadeMaxMeses","");},conteudo:rascunho&&<GrupoCamposFiltro titulo="Idade em meses"><CampoFiltro rotulo="Mínima"><input aria-label="Idade mínima (meses)" type="number" min={0} placeholder="Mínima" value={rascunho.idadeMinMeses} onChange={e=>editarFiltro("idadeMinMeses",e.target.value)}/></CampoFiltro><CampoFiltro rotulo="Máxima"><input aria-label="Idade máxima (meses)" type="number" min={0} placeholder="Máxima" value={rascunho.idadeMaxMeses} onChange={e=>editarFiltro("idadeMaxMeses",e.target.value)}/></CampoFiltro></GrupoCamposFiltro>},
  ];
  const filtrosColunas = filtrosDasColunas(camposColunas,{iniciar:iniciarFiltros,aplicar:aplicarFiltros,limpar:limparRascunho});
  const temSelecao = podeLancar && selecionados.size > 0;
  const mostrarSelecaoPagina = podeLancar && (pesagem || listaCompacta) && itensSelecionaveis.length > 0;
  const selecionarTodos = <input className="animal-checkbox" type="checkbox" aria-label="Selecionar todos os animais desta página"
    ref={el => { if (el) el.indeterminate = !todosDaPaginaSelecionados && itensSelecionaveis.some(item => selecionados.has(item.id)); }}
    checked={todosDaPaginaSelecionados} onChange={alternarSelecaoTodos} />;
  const selecionarAnimal = (item: AnimalResumo) => item.situacao === "ATIVO" &&
    <label className="animais-selecao-linha" onClick={e => e.stopPropagation()}>
      <input className="animal-checkbox" type="checkbox" aria-label={`Selecionar ${item.brinco}`} checked={selecionados.has(item.id)} onChange={() => alternarSelecao(item)} />
    </label>;
  const identidadeAnimal = (item: AnimalResumo) => <span className="animais-identidade-linha">
    <strong className="animais-brinco-linha">{item.brinco}</strong>
    {item.nome && <span>{item.nome}</span>}
  </span>;
  const COLUNAS_TODAS: ColunaTabela<AnimalResumo>[] = [
    { chave: "selecionar", titulo: "", larguraMinima: 52, alinhamento: "centro", acoes: true, celula: selecionarAnimal, cabecalho: !pesagem && itensSelecionaveis.length ? selecionarTodos : undefined },
    { chave: "brinco", titulo: "Brinco / nome", larguraMinima: 200, larguraFlexivel: !pesagem, principal: true, celula: item => pesagem ? <><strong className="break-words">{item.brinco}</strong>{item.nome && <div className="mt-1 text-sm text-ink-3">{item.nome}</div>}</> : identidadeAnimal(item) },
    { chave: "categoria", titulo: "Categoria", larguraMinima: 110, celula: (item) => <CategoriaPill categoria={item.categoria} categoriaOrigem={item.categoriaOrigem} categoriaCalculada={item.categoriaCalculada} /> },
    { chave: "idade", titulo: "Idade", larguraMinima: 90, celula: (item) => formatarIdade(item.idadeMeses) },
    { chave: "sitio", titulo: "Sítio", larguraMinima: 140, celula: (item) => item.propriedade?.nome ?? "—" },
    { chave: "lote", titulo: "Lote", larguraMinima: 120, larguraFlexivel: pesagem, celula: (item) => item.lote
      ? <a href={`/pecuaria/rebanho/lotes/${item.lote.id}`} onClick={(e) => { e.stopPropagation(); if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();navegarPara(`/pecuaria/rebanho/lotes/${item.lote!.id}`);} }} className="break-words font-semibold text-mast hover:underline">{item.lote.nome}</a>
      : "—" },
    { chave: "aptidao", titulo: "Finalidade", larguraMinima: 100, celula: (item) => item.aptidao ? <Pill tone="brown">{rotuloAptidao(item.aptidao)}</Pill> : "—" },
    { chave: "papel", titulo: "Papel", larguraMinima: 110, celula: (item) => {
      const papel = papelNaLista(item);
      return papel ? <Pill tone="amber">{papel}</Pill> : "—";
    } },
    { chave: "peso", titulo: "Último peso", larguraMinima: 130, celula: (item) => item.ultimoPeso ? <>{item.ultimoPeso.kg.toLocaleString("pt-BR")} kg<div className="text-sm text-ink-3">{formatarDataBR(item.ultimoPeso.data)}</div></> : "—" },
    { chave: "gmd", titulo: "GMD", larguraMinima: 110, celula: (item) => formatarGmd(item.gmdRecente) },
    ...(!pesagem ? [
      { chave: "reproducao", titulo: "Reprodução", larguraMinima: 120, celula: (item: AnimalResumo) => {
        if (item.sexo === "M") return <AjudaCelula texto="Não se aplica">—</AjudaCelula>;
        const situacaoReprodutiva = item.contextoCartao?.situacaoReprodutiva;
        const rotulo = reproducaoNaLista(item);
        if (!rotulo) return <AjudaCelula texto="Sem informação">—</AjudaCelula>;
        return situacaoReprodutiva === "AGUARDANDO_DIAGNOSTICO" ? <AjudaCelula texto="Aguardando diagnóstico"><Pill tone="amber">{rotulo}</Pill></AjudaCelula> : <Pill tone={situacaoReprodutiva === "GESTANTE" ? "green" : "neutral"}>{rotulo}</Pill>;
      } },
      { chave: "del", titulo: "DEL", larguraMinima: 90, celula: (item: AnimalResumo) => {
        const produtivo = item.contextoCartao?.produtivo;
        const dias = diasLactacaoNaLista(item);
        return dias
          ? <AjudaCelula texto="Dias em lactação">{dias}</AjudaCelula>
          : <AjudaCelula texto={item.sexo === "M" ? "Não se aplica" : produtivo?.situacaoProdutiva === "SECA" ? "Sem lactação vigente" : "Sem informação de lactação vigente"}>—</AjudaCelula>;
      } },
    ] : []),
    { chave: "situacao", titulo: "Situação", larguraMinima: 110, celula: (item) => pillSituacao(item.situacao) },
    { chave: "acoes", titulo: "Ações", alinhamento: "direita", larguraMinima: 96, acoes: true, celula: (item) => item.situacao !== "ATIVO" ? null : <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-50" aria-label={`Editar ${item.brinco}`} title="Editar dados" disabled={carregandoEdicaoId === item.id} onClick={() => { void editar(item.id); }}><Pencil size={16} /></button>
      <button type="button" className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={`Movimentar ${item.brinco}`} title="Movimentar" onClick={() => setMovimentando({ animais: [item], propriedadeId: item.propriedade?.id, loteId: item.lote?.id })}><ArrowRightLeft size={16} /></button>
    </div> },
  ];
  // sem permissão de lançar: sem seleção em massa e sem ações de linha
  // Em Todos os sítios, o sítio de cada animal entra nas colunas principais.
  const comSitio = sitioGlobal == null && (catalogos?.propriedades.length ?? 0) >= 2 ? ["sitio"] : [];
  const principais = pesagem ? ["selecionar", "brinco", ...comSitio, "lote", "categoria", "situacao"] : ["selecionar", "brinco", "categoria", ...comSitio, "lote", "situacao", "acoes"];
  const colunasVisiveis = mostrarColunasAdicionais ? COLUNAS_TODAS : principais.flatMap((chave) => COLUNAS_TODAS.filter((c) => c.chave === chave));
  const exibirSituacao = mostrarColunasAdicionais || situacao !== "ATIVO" || multiplos.situacoes.some(s => s !== "ATIVO") || itens.some(item => item.situacao !== "ATIVO");
  const colunasContexto = colunasVisiveis.filter(c => (!sanidade || c.chave !== "acoes") && (c.chave !== "situacao" || exibirSituacao));
  const semAcoes = (colunas: ColunaTabela<AnimalResumo>[]) => podeLancar ? colunas : colunas.filter((c) => c.chave !== "selecionar" && c.chave !== "acoes");
  // Rebanho: a fazenda escolhe as colunas (botão Colunas). Pesagem e Sanidade mantêm as colunas próprias.
  // Sítio só faz sentido em Todos os sítios: aí ele entra sozinho logo após o brinco.
  const rebanho = variante === "rebanho";
  const catalogoColunas = useMemo(() => catalogoColunasAnimais(), []);
  const configuradas = useColunasConfiguradas(
    catalogoColunas,
    semAcoes(COLUNAS_TODAS).filter(c => c.chave !== "sitio" || comSitio.length > 0),
    rebanho,
  );
  // Sem escolha salva, Situação segue aparecendo só quando há animais fora de Ativos, como antes.
  const colunasRebanho = configuradas.autoria ? configuradas.colunas : configuradas.colunas.filter(c => c.chave !== "situacao" || exibirSituacao);
  const COLUNAS = rebanho ? colunasRebanho : semAcoes(colunasContexto);
  // Lista do celular: depois do brinco, as colunas escolhidas em texto corrido.
  const resumoCompacto = (item: AnimalResumo, chave: string): ReactNode => {
    switch (chave) {
      case "categoria": return item.categoria?.nome ?? "Sem categoria";
      case "lote": return item.lote ? `Lote ${item.lote.nome}` : "Sem lote";
      case "sitio": return item.propriedade?.nome ?? null;
      case "idade": return formatarIdade(item.idadeMeses);
      case "aptidao": return item.aptidao ? rotuloAptidao(item.aptidao) : null;
      case "papel": return papelNaLista(item);
      case "peso": return item.ultimoPeso ? `${item.ultimoPeso.kg.toLocaleString("pt-BR")} kg` : null;
      case "gmd": return item.gmdRecente != null ? formatarGmd(item.gmdRecente) : null;
      case "reproducao": return reproducaoNaLista(item);
      case "del": {
        const dias = diasLactacaoNaLista(item);
        return dias ? `DEL ${dias}` : null;
      }
      case "situacao": return pillSituacao(item.situacao);
      default: return null;
    }
  };
  const chavesCompactas = rebanho ? configuradas.colunas.map(c => c.chave).filter(chave => chave !== "brinco" && chave !== "selecionar" && chave !== "acoes") : ["categoria", "lote", "situacao"];


  if (sanidade && podeLancar && coletivoSanitario) {
    const retirar = (id: string) => {
      const animais = coletivoSanitario.animais.filter(a => a.id !== id);
      setSelecionados(antes => {
        const restantes = new Map(antes);
        restantes.delete(id);
        return restantes;
      });
      if (animais.length) setColetivoSanitario({ ...coletivoSanitario, animais });
      else voltarDoColetivo();
    };
    return <PaginaFinanceira>
      <LimiteCarregamentoArea contexto={coletivoSanitario.tipo} aviso={
        <div className="grid justify-items-start gap-3">
          <p role="alert">Não foi possível abrir o formulário. Recarregue a página para tentar novamente.</p>
          <Button secondary onClick={voltarDoColetivo}>Voltar aos animais</Button>
        </div>
      }>
        <Suspense fallback={<EsqueletoFormulario label="Carregando formulário de Sanidade" />}>
          <FormColetivoSanitario {...coletivoSanitario} onRetirar={retirar} onFechar={voltarDoColetivo} onSalvo={() => {
            const total = coletivoSanitario.animais.length;
            const acao = { aplicacao: "Aplicação registrada", exame: "Coleta registrada", protocolo: "Ciclo iniciado" }[coletivoSanitario.tipo];
            toast.success(acao + " para " + total + (total === 1 ? " animal" : " animais"));
            setColetivoSanitario(null);
            setSelecionados(new Map());
            onSalvoSanidade?.();
            void recarregar();
          }} />
        </Suspense>
      </LimiteCarregamentoArea>
    </PaginaFinanceira>;
  }
  return <PaginaFinanceira><div className={sanidade ? "sanidade-pagina animais-pagina-refinada" : pesagem ? undefined : "animais-pagina-refinada"}>
    {sanidade
      ? cabecalhoSanidade
      : <PageHeader titulo={pesagem ? "Pesagem e manejo" : "Rebanho"} acao={!pesagem && podeLancar && onNovoAnimal ? <Button onClick={onNovoAnimal}><Plus size={16} /> Novo animal</Button> : undefined} />}
    {!pesagem && !sanidade && <NavRebanho ativa="animais" comIcones />}
    <ErrorBox erro={erro} />


    <Panel className="rebanho-lista mt-4 overflow-clip">
      <div className="rebanho-filtros-principais"><BarraConsulta>
        <label className="relative w-full min-w-0 flex-[1_1_240px] sm:w-auto"><Search size={16} className="absolute left-3 top-3 text-ink-3" /><input aria-label="Buscar por brinco ou nome" value={textoBusca} onChange={(e) => setTextoBusca(e.target.value)} placeholder="Buscar por brinco ou nome" className="h-[42px] w-full rounded-lg border border-border bg-card py-2.5 pl-9 pr-3 text-sm" /></label>
        <Button secondary className="consulta-mais-filtros" onClick={abrirFiltros}><Settings2 size={16} /> Filtros</Button>
        <OrdenarConsulta controle={controleOrdenacao} />
        {rebanho && configuradas.botao}
      </BarraConsulta>
      <div className="flex flex-wrap gap-2 px-4 py-4" aria-label="Filtros selecionados">{(Object.keys(FAMILIAS) as Familia[]).flatMap(f => multiplos[f].map(v => {
        const nomes: Record<Familia,string> = { propriedadeIds:"Sítio",loteIds:"Lote",categoriaIds:"Categoria",aptidoes:"Finalidade",papeisReprodutivos:"Papel",situacoes:"Situação",sexos:"Sexo",origens:"Origem",racaIds:"Raça" };
        const nome = catalogos?.propriedades.find(p => String(p.id)===v)?.nome ?? catalogos?.lotes.find(l=>l.id===v)?.nome ?? categorias.find(c=>c.id===v)?.nome ?? catalogos?.racas.find(r=>r.id===v)?.nome ?? ({ATIVO:"Ativos",BAIXADO:"Baixados",F:"Fêmeas",M:"Machos",NASCIDO:"Nascido",COMPRADO:"Comprado",LEITE:"Leite",CORTE:"Corte",REPRODUCAO:"Reprodução",NENHUM:"Nenhum",DOADORA:"Doadora",RECEPTORA:"Receptora"} as Record<string,string>)[v] ?? "Selecionado";
        return <button key={f+v} type="button" className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm" aria-label={`Remover filtro: ${nomes[f]}: ${nome}`} onClick={()=>{if(f==="propriedadeIds"){setLoteId("");setSelecionados(new Map());}setMultiplos(m=>({...m,[f]:m[f].filter(x=>x!==v),...(f==="propriedadeIds"?{loteIds:[]}: {})}));setPagina(1);}}>{nomes[f]}: {nome} ×</button>;
      }))}{filtrosAtivos.map(f => <button key={f.rotulo} type="button" onClick={f.limpar} aria-label={`Remover filtro: ${f.rotulo}`} className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-ink-2">{f.rotulo} <span aria-hidden="true">×</span></button>)}</div>
      </div>
      {(!pesagem || mostrarSelecaoPagina || temSelecao) && <div className={temSelecao || pesagem
        ? "animais-acoes-coletivas flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-sm sm:px-4"
        : "consulta-visual-barra"}>
        {temSelecao
          ? <strong role="status" className="mr-auto">{selecionados.size} selecionado{selecionados.size === 1 ? "" : "s"}</strong>
          : !pesagem && <span>{total > 0 && `${total} ${total === 1 ? "animal" : "animais"}`}{rebanho && configuradas.autoria && <span className="animais-autoria-colunas">{configuradas.autoria}</span>}</span>}
        {mostrarSelecaoPagina && <label className="animais-selecionar-todos">
          {selecionarTodos} {listaCompacta && temSelecao ? "Todos" : "Selecionar todos"}
        </label>}
        {temSelecao && <>
          <Button secondary onClick={() => setSelecionados(new Map())} className="max-sm:px-2" aria-label="Limpar seleção">{listaCompacta ? "Limpar" : "Limpar seleção"}</Button>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:grow max-sm:[&>button]:px-2">
            {sanidade ? <>
              <Button ref={el => { botoesSanidade.current.protocolo = el; }} secondary onClick={() => abrirColetivo("protocolo")}>Iniciar protocolo</Button>
              <Button ref={el => { botoesSanidade.current.exame = el; }} secondary onClick={() => abrirColetivo("exame")}>Coleta</Button>
              <Button ref={el => { botoesSanidade.current.aplicacao = el; }} onClick={() => abrirColetivo("aplicacao")}>Aplicação</Button>
            </> : <>
              <Button secondary={!pesagem} onClick={() => setPesando(true)}>Pesagem coletiva</Button>
              {variante === "rebanho" && <Button onClick={() => setMovimentando({ animais: [...selecionados.values()] })}>Movimentar {selecionados.size} {selecionados.size === 1 ? "animal" : "animais"}</Button>}
            </>}
          </div>
        </>}
      </div>}
      {carregando ? <p role="status" className="p-5 text-sm text-ink-3">Atualizando animais…</p> : erro && !itens.length ? <Empty>Não foi possível carregar os animais.</Empty> : itens.length ? <>
        {listaCompacta ? <ul aria-label="Animais" className="animais-lista-compacta">
          {itens.map(item => <li key={item.id} data-selecionado={selecionados.has(item.id)}>
            {podeLancar && selecionarAnimal(item)}
            <button type="button" className="animais-abrir-linha"
              aria-label={`Abrir ficha de ${item.brinco}${item.nome ? ` · ${item.nome}` : ""}`}
              onClick={() => onAbrirAnimal(item.id)}>
              <span className="min-w-0">
                {identidadeAnimal(item)}
                <span className="animais-contexto-linha">
                  {chavesCompactas.map(chave => { const valor = resumoCompacto(item, chave); return valor == null ? null : chave === "situacao" ? <Fragment key={chave}>{valor}</Fragment> : <span key={chave}>{valor}</span>; })}
                </span>
              </span>
              <ChevronRight size={16} aria-hidden />
            </button>
          </li>)}
        </ul> : <TabelaFinanceira icone={ICONES_TABELA.animal} compacta={!pesagem}
          ordenacao={ordemCabecalho}
          filtrosColunas={filtrosColunas} rotulo="Animais" itens={itens} colunas={COLUNAS} chaveDe={item => item.id}
          onAbrir={item => onAbrirAnimal(item.id)} />}
        <Paginacao paginaAtual={pagina} totalPaginas={totalPaginas} totalItens={total} itensPorPagina={porPagina} onItensPorPaginaChange={valor => { setPorPagina(valor); setPagina(1); }} onPaginaChange={setPagina} rotulo="animais" idSelect="pagina-animais" />
      </> : <Empty>Nenhum animal encontrado com os filtros selecionados.</Empty>}
    </Panel>

    {filtrosAbertos && rascunho && <PainelFiltros amplo aberto onAbertoChange={setFiltrosAbertos} onAplicar={aplicarFiltros} onLimpar={limparRascunho} temFiltros>
      <div className="pec-filtros-animais filtros-modal-grade">
        {sitioGlobal == null && campoMultiplo("propriedadeIds", "Sítio", catalogos?.propriedades.map(p => ({ value: String(p.id), label: p.nome })) ?? [])}
        {campoMultiplo("loteIds", "Lote", lotesDoSitio.map(l => ({ value: l.id, label: l.nome })))}
        {campoMultiplo("categoriaIds", "Categoria", categorias.map(c => ({ value: c.id, label: rotuloOpcaoCategoria(categorias, c) })))}
        <label className="flex min-w-0 flex-col gap-1.5 text-sm">Critério especial de categoria<SelectCampo aria-label="Critério especial de categoria" value={[CATEGORIA_SEM,CATEGORIA_FORCADA].includes(rascunho.categoriaId) ? rascunho.categoriaId : ""} onValueChange={valorSelecionado => { setRascunho(r => r && ({ ...r, categoriaId: valorSelecionado, multiplos: { ...r.multiplos, categoriaIds: [] } })); }}><option value="">Sem critério especial</option><option value={CATEGORIA_SEM}>Sem categoria</option><option value={CATEGORIA_FORCADA}>Só forçadas</option></SelectCampo></label>
        {campoMultiplo("situacoes", "Situação", [{value:"ATIVO",label:"Ativos"},{value:"BAIXADO",label:"Baixados"}])}
        {campoMultiplo("sexos", "Sexo", [{value:"F",label:"Fêmeas"},{value:"M",label:"Machos"}])}
        {campoMultiplo("origens", "Origem", [{value:"NASCIDO",label:"Nascido"},{value:"COMPRADO",label:"Comprado"}])}
        {campoMultiplo("racaIds", "Raça", catalogos?.racas.map(r => ({value:r.id,label:r.nome})) ?? [])}
        <GrupoCamposFiltro titulo="Idade em meses" emLinha>
          <input aria-label="Idade mínima (meses)" type="number" min={0} inputMode="numeric" placeholder="Mínima" value={rascunho.idadeMinMeses} onChange={e => editarFiltro("idadeMinMeses", e.target.value)} className="rounded-lg border border-border bg-card px-3" />
          <input aria-label="Idade máxima (meses)" type="number" min={0} inputMode="numeric" placeholder="Máxima" value={rascunho.idadeMaxMeses} onChange={e => editarFiltro("idadeMaxMeses", e.target.value)} className="rounded-lg border border-border bg-card px-3" />
        </GrupoCamposFiltro>
        {campoMultiplo("aptidoes", "Finalidade", [{value:"LEITE",label:"Leite"},{value:"CORTE",label:"Corte"},{value:"REPRODUCAO",label:"Reprodução"}])}
        {campoMultiplo("papeisReprodutivos", "Papel reprodutivo", [{value:"NENHUM",label:"Nenhum"},{value:"RECEPTORA",label:"Receptora"},{value:"DOADORA",label:"Doadora"}])}

        {mostrarBaixaRascunho && <>
          <label className="flex min-w-0 flex-col gap-1.5 text-sm">Tipo de baixa<SelectCampo aria-label="Filtrar por tipo de baixa" value={rascunho.tipoBaixa} onValueChange={(valor) => editarFiltro("tipoBaixa", valor as TipoBaixa | "")} className="h-[42px] w-full min-w-0 rounded-lg border border-border bg-card px-3 text-sm"><option value="">Todos os tipos de baixa</option>{TIPOS_BAIXA_FILTRO.map((t) => <option key={t} value={t}>{rotuloTipoBaixa(t)}</option>)}</SelectCampo></label>
          <GrupoCamposFiltro><CampoFiltro rotulo="Baixa de"><DatePicker aria-label="Baixa de" value={rascunho.baixaDe} onChange={valor => editarFiltro("baixaDe", valor)} /></CampoFiltro><CampoFiltro rotulo="Baixa até"><DatePicker aria-label="Baixa até" value={rascunho.baixaAte} onChange={valor => editarFiltro("baixaAte", valor)} /></CampoFiltro></GrupoCamposFiltro>
        </>}
        <label className="flex min-w-0 flex-col gap-1.5 text-sm text-ink-2">Ordenar por
          <SelectCampo aria-label="Ordenar por" value={rascunho.ordenacao} onValueChange={(valor) => editarFiltro("ordenacao", valor)} className="h-[42px] w-full min-w-0 rounded-lg border border-border bg-card px-3 text-sm">
            {OPCOES_ORDENACAO.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </SelectCampo>
        </label>
        <div className="filtros-rodape-opcoes">
          {!rebanho && !listaCompacta && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rascunho.mostrarColunasAdicionais} onChange={(e) => editarFiltro("mostrarColunasAdicionais", e.target.checked)} /> Mostrar todas as colunas</label>}
          <Button secondary onClick={() => navegarPara("/configuracoes/pecuaria/rebanho/categorias")}>Gerenciar categorias</Button>
        </div>
      </div>
    </PainelFiltros>}
    {editando && <FormDadosAnimal animal={editando} onFechar={() => setEditando(null)} onSalvo={async () => { setEditando(null); await recarregar(); }} />}
    {pesando && <PesagemColetiva animais={[...selecionados.values()]} onFechar={() => setPesando(false)} onSalvo={() => { setPesando(false); setSelecionados(new Map()); void recarregar(); }} />}
    {movimentando && catalogos && <FormMovimentar animais={movimentando.animais} propriedades={catalogos.propriedades} lotes={catalogos.lotes} propriedadeInicial={movimentando.propriedadeId} loteInicial={movimentando.loteId} onFechar={() => setMovimentando(null)} onSalvo={async (resultado) => { setMovimentando(null); setSelecionados(new Map()); await aoMovimentar(resultado); }} />}
  </div></PaginaFinanceira>;
}

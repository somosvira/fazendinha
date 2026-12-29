import { Search } from "lucide-react";
import { ModalTerrano } from "./components/ModalTerrano";
import { ColunasProvider } from "./components/colunas/ColunasProvider";
import { caminhoEntreAvisos, eixoAvisos } from "./avisos/navegacao";
import { UsuarioBuscaContexto } from "./pecuaria/rebanho/components/UsuarioBuscaContexto";
import { paginaConfiguracaoAtual } from "./financeiro/paginasConfiguracao";
import { modoDoSitio, possuiSitioComContas, usaGastosEmAlgum } from "./financeiro/lib/modo-financeiro";
import { erroPrivacidadeFinanceira, PrivacidadeFinanceiraContexto, useCoberturaFinanceira } from "./financeiro/privacidadeFinanceira";
import { limparCachePendenteContexto } from "./financeiro/cacheCadastroAnimal";
import { abrirNovoAnimal, contextoRebanhoAtual, validarRetornoRebanho } from "./pecuaria/rebanho/lib/navegacao";
import "./components/consulta-operacional.css";
import { usaDesignOperacional } from "./lib/designOperacional";
import { descartarTrabalhoAtivo, type TipoTrabalhoAtivo } from "./financeiro/descarteTrabalhoAtivo";
/* Rio Novo — raiz.
 * Permissionamento: Marco (dono) é o usuário logado. Ele gerencia acessos e pode
 * "ver como" outra pessoa — a navegação reduz às abas do perfil e os valores em R$
 * são mascarados quando o perfil não tem a flag verValores.
 */

import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Tab, type NavTab } from "./components/Shell";
import { CONFIG_FINANCEIRO, CONFIG_FOLHA, isConfiguracaoFolha, parsePessoaId, abrirRotaNovaOperacao, isNovaOperacaoFinanceira, isNovoRelatorioFinanceiro, isSubrotaFinanceira, isSubrotaRebanho, tabToPath, pathToTab, DEFAULT_TAB, navegarPara, normalizarLocalizacaoLegada, isSubrotaPecuaria, isSubrotaLeiloes } from "./router";
import { Header } from "./components/Header";
import { AppSidebar } from "./components/AppSidebar";
import "./financeiro/financeiro-theme.css";
import { descartarRascunhoOperacao, descartarRascunhoRelatorioFinanceiro, obterRascunhoOperacao, obterRascunhoRelatorioFinanceiro } from "./financeiro/novo-api";
import { enfileirarSalvamentoRascunho, limparRascunhoAtivo, useRascunhoAtivo } from "./financeiro/rascunhoAtivo";
import { resumoRascunho } from "./financeiro/lib/rascunho";
import { enfileirarSalvamentoRascunhoRelatorio, limparRascunhoRelatorioAtivo, useRascunhoRelatorioAtivo } from "./financeiro/rascunhoRelatorioAtivo";
import { resumoRascunhoRelatorio } from "./financeiro/lib/rascunho-relatorio";
import "./pecuaria/pecuaria-theme.css";
import "./pecuaria/pecuaria-refino.css";
import "./styles/abas.css";
import "./styles/tabelas-operacionais.css";
import "./styles/operacional-aprovado.css";
import "./styles/tabela-padrao.css";
import "./styles/campo.css";
import { setPropriedadeAtiva, getPropriedadeAtiva, EVENTO_PEDIR_SITIO, EVENTO_SITIO_TROCADO } from "./propriedadeScope";
import { EscopoSitioTopo } from "./components/FarmPicker";
import { AvisoTrocaSitio } from "./components/AvisoTrocaSitio";
import { EscolhaSitioGravacao } from "./components/EscolhaSitioGravacao";
import { executarComGuardaNavegacao, instalarGuardaHistorico } from "./navegacaoGuardada";
import { ProtecaoHistoricoManejo } from "./pecuaria/rebanho/manejo/HistoricoManejo";
import { parseProdutoEstoqueId } from "./router";
const CommandPalette = lazy(() => import("./components/CommandPalette").then(m => ({ default: m.CommandPalette })));
const PaginaMetas = lazy(() => import("./assistente/PaginaMetas").then(m => ({ default: m.PaginaMetas })));
const PaginaAssistenteApp = lazy(() => import("./assistente/PaginaAssistenteApp").then(m => ({ default: m.PaginaAssistenteApp })));
const PaginaIATerrano = lazy(() => import("./assistente/PaginaIATerrano").then(m => ({ default: m.PaginaIATerrano })));
import { modoAppAtivo, somenteConsulta } from "./lib/modoApp";

/** Lança quem é dono ou tem a flag; no app do celular ninguém lança. */
function podeLancarNaSessao(usuario: User): boolean {
  return !somenteConsulta() && (!!usuario.dono || usuario.flags.includes("lancar"));
}
import { iniciarNotificacoes } from "./lib/notificacoesPush";
import { observarTabelasEmCartoes } from "./lib/tabelasEmCartoes";
import { AbasApp, TopoApp } from "./components/AppMovel";
import { Login } from "./components/Login";
import { DefinirSenha } from "./components/DefinirSenha";
import { RecuperarSenha } from "./components/RecuperarSenha";
import { getToken, getUsuario, setSessao, clearSessao, type UsuarioSessao } from "./lib/auth";
import { fetchMe, logout } from "./api/auth";
import { destinoDepoisDoLogin, interpretarRotaAuth, paginaInicialAutorizada, podeAcessarCaminho, podeAcessarTab, returnToInterna, urlSigninPara } from "./navegacaoAuth";
import { ABAS, type User } from "./data/acessos";
import { areaDaTab, areasDaBarraLateral, podeLancarPecuaria, temAcessoArea, TODAS_AREAS } from "./lib/areas";
import { TerranoIntro } from "./components/TerranoIntro";
import { LimiteCarregamentoArea } from "./components/LimiteCarregamentoArea";
import { EsqueletoPagina } from "./components/Esqueleto";
import { FaixaRetornoConfiguracaoInicial } from "./components/configuracao-inicial/BannerConfiguracaoInicial";
import { statusConfiguracaoInicial } from "./components/configuracao-inicial/api";
import { ROTA_CONFIGURACAO_INICIAL } from "./components/configuracao-inicial/catalogo";

// Declarações estáveis: mudar sítio/rota conserva os mesmos contratos de montagem.
// O shell e os tokens ficam disponíveis enquanto o domínio é baixado.
const ConfiguracoesHub = lazy(() => import("./components/ConfiguracoesHub").then(m => ({ default: m.ConfiguracoesHub })));
const PessoasPage = lazy(() => import("./pessoas/PessoasPage").then(m => ({ default: m.PessoasPage })));
const GastosRecorrentesPage = lazy(() => import("./financeiro/GastosRecorrentesPage").then(m => ({ default: m.GastosRecorrentesPage })));
const FinanceiroContent = lazy(() => import("./financeiro/FinanceiroContent").then(m => ({ default: m.FinanceiroContent })));
const CentralRelatorios = lazy(() => import("./relatorios/CentralRelatorios"));
const ArrematesModulo = lazy(() => import("./leiloes/LeiloesModulo").then(m => ({ default: m.ArrematesModulo })));
const CondominiosModulo = lazy(() => import("./leiloes/LeiloesModulo").then(m => ({ default: m.CondominiosModulo })));
const RebanhoContent = lazy(() => import("./pecuaria/rebanho/RebanhoContent").then(m => ({ default: m.RebanhoContent })));
const Sanidade = lazy(() => import("./pecuaria/rebanho/sanidade/Sanidade").then(m => ({ default: m.Sanidade })));
const BezerreiroModulo = lazy(() => import("./pecuaria/rebanho/bezerreiro/BezerreiroModulo").then(m => ({ default: m.BezerreiroModulo })));
const Avisos = lazy(() => import("./avisos/Avisos").then(m => ({ default: m.Avisos })));
const LeiteModulo = lazy(() => import("./pecuaria/rebanho/leite/LeiteModulo").then(m => ({ default: m.LeiteModulo })));
const Nutricao = lazy(() => import("./pecuaria/rebanho/nutricao/Nutricao").then(m => ({ default: m.Nutricao })));
const EstoqueContent = lazy(() => import("./estoque/EstoqueContent").then(m => ({ default: m.EstoqueContent })));
const ProdutoEstoqueDetalhe = lazy(() => import("./estoque/ProdutoEstoqueDetalhe").then(m => ({ default: m.ProdutoEstoqueDetalhe })));
const Reproducao = lazy(() => import("./pecuaria/rebanho/reproducao/Reproducao").then(m => ({ default: m.Reproducao })));
const RelatoriosPecuaria = lazy(() => import("./pecuaria/rebanho/reproducao/RelatoriosPecuaria").then(m => ({ default: m.RelatoriosPecuaria })));
const Visitas = lazy(() => import("./pecuaria/rebanho/reproducao/Visitas").then(m => ({ default: m.Visitas })));
const PainelGerencial = lazy(() => import("./gerencial/PainelGerencial").then(m => ({ default: m.PainelGerencial })));

// Abertura na primeira visita ao painel por sessão do navegador.
const INTRO_SEEN_KEY = "terrano:intro:seen";

// Intervalo mínimo entre recargas do rascunho ao voltar para a aba do navegador.
const INTERVALO_MIN_RECARGA_RASCUNHO = 30_000;

function deveTocarIntro(tabInicial: Tab): boolean {
  if (tabInicial !== "dashboard" || modoAppAtivo()) return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    return !sessionStorage.getItem(INTRO_SEEN_KEY);
  } catch {
    return true;
  }
}

function marcarIntroVista() {
  try {
    sessionStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    /* storage indisponível — ignora */
  }
}

function GatedTab({ user, abaLabel }: { user: User; abaLabel: string }) {
  return (
    <div className="shell-wide">
      <div className="gated-msg">
        <div className="lock">⊘</div>
        <div className="h">{user.nome.split(" ")[0]} não tem acesso a esta área</div>
        <div className="s">
          A aba <strong>{abaLabel}</strong> não está liberada para este perfil. O proprietário pode liberar em
          Acessos &amp; Permissões.
        </div>
      </div>
    </div>
  );
}




/** Grava o sítio ativo na URL do painel administrativo sem criar entrada no histórico. */
function fixarSitioNaUrlDoPainel(sitio: number | null) {
  const url = new URL(window.location.href);
  if (sitio == null) url.searchParams.delete("propriedadeId");
  else url.searchParams.set("propriedadeId", String(sitio));
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

function sitioDaConsulta(params: URLSearchParams): number | null {
  const raw = params.get("propriedadeId");
  const id = raw && /^\d+$/.test(raw) ? Number(raw) : 0;
  return id > 0 && id <= 2147483647 ? id : null;
}

// A URL, o seletor e o cabeçalho da API devem resolver o mesmo escopo,
// inclusive ao voltar de /signin sem uma sessão na primeira renderização.
function recebeSitio(tab: Tab | null, path: string) {
  return isSubrotaFinanceira("config", path) || (tab != null && [
    "gerencial", "relatorios", "estoque", "pec-nutricao", "pec-reproducao", "pec-sanidade", "pec-leite",
    "pec-bezerreiro", "dashboard", "caixinha", "gastos", "balanco", "lancar", "relatorio", "pessoas", "recorrentes",
  ].includes(tab));
}

export function App() {
  useLayoutEffect(instalarGuardaHistorico, []);

  // Atualiza o parser de rotas públicas após mudanças no histórico.
  const [locationRevision, setLocationRevision] = useState(0);
  const authRoute = useMemo(
    () => typeof window === "undefined" ? null : interpretarRotaAuth(window.location.pathname, window.location.search),
    [locationRevision],
  );
  const emailAutenticacao = useRef("");
  const guardarEmailAutenticacao = (email: string) => { emailAutenticacao.current = email; };

  const navegarAutenticacao = (destino: string, email: string, returnTo: string | null = null) => {
    guardarEmailAutenticacao(email);
    window.history.pushState(returnTo ? { returnTo } : null, "", destino);
    setLocationRevision((valor) => valor + 1);
  };

  // Sessão real (usuários do backend). O login por e-mail+senha grava token +
  // usuário e transiciona EM ESTADO — sem window.location.reload(). Um reload
  // mataria a "sticky activation" do documento e o navegador voltaria a bloquear
  // o áudio da abertura Terrano, ancorado no clique de "Entrar".
  const [token, setTokenState] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getToken(),
  );
  const [usuario, setUsuario] = useState<UsuarioSessao | null>(() =>
    typeof window === "undefined" ? null : getUsuario(),
  );

  // Aba inicial vem da URL (deep-link / reload); cai no dashboard se a rota não
  // casar. Guard de `window` p/ render fora do browser (smoke test SSR).
  const [tab, setTab] = useState<Tab>(() =>
    (typeof window === "undefined" ? null : (normalizarLocalizacaoLegada(), pathToTab(window.location.pathname))) ?? DEFAULT_TAB,
  );
  const tabAtual = useRef(tab);
  tabAtual.current = tab;
  // Abertura Terrano: no boot quando abre já no dashboard (ver INTRO_MODE). No
  // clique de "Entrar" ela também é (re)disparada — aí a música toca junto com a
  // logo, porque o clique libera o áudio.
  const [showIntro, setShowIntro] = useState<boolean>(() =>
    typeof window === "undefined"
      ? false
      : deveTocarIntro(pathToTab(window.location.pathname) ?? DEFAULT_TAB),
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  // Após o primeiro uso preservamos o diálogo e a restauração de foco ao fechar.
  const [buscaAberta, setBuscaAberta] = useState<boolean | null>(null);
  const [modoBusca, setModoBusca] = useState<"tudo" | "animais">("tudo");
  // Colapso manual da sidebar (trilho ícone-only) — persistido entre sessões.
  const [preferenciaColapso, setPreferenciaColapso] = useState<boolean>(() => {
    try { return localStorage.getItem("side-collapsed") === "1"; } catch { return false; }
  });
  // Na criação, reserve o trilho desde o primeiro quadro, antes de carregar
  // catálogo e editor. Uma expansão manual vale só para esta navegação.
  const [menuEditor, setMenuEditor] = useState<{ revisao: number; recolhido: boolean | null }>();
  const criandoRelatorio = tab === "relatorios" && /^\/relatorios\/novo\/?$/.test(window.location.pathname);
  const colapsoEditor = menuEditor?.revisao === locationRevision ? menuEditor.recolhido : criandoRelatorio ? true : null;
  const setEditandoRelatorio = useCallback((ativo: boolean) => {
    setMenuEditor(atual => {
      if (ativo && atual?.revisao === locationRevision && atual.recolhido != null) return atual;
      return { revisao: locationRevision, recolhido: ativo ? true : null };
    });
  }, [locationRevision]);
  const temporario = tab === "relatorios" && colapsoEditor != null;
  const sideColapsada = temporario ? colapsoEditor : preferenciaColapso;
  const toggleSidebar = () => {
    if (temporario) { setMenuEditor({ revisao: locationRevision, recolhido: !sideColapsada }); return; }
    setPreferenciaColapso(!sideColapsada);
    try { localStorage.setItem("side-collapsed", sideColapsada ? "0" : "1"); } catch { /* noop */ }
  };
  const naCentralFinanceira = () => isSubrotaFinanceira("config", window.location.pathname);
  // Sítio ativo (multi-propriedade) — governa TODO o app (pecuária, financeiro,
  // dashboard). Trocar grava no escopo compartilhado (header X-Propriedade-Id) e
  // remonta o conteúdo via `key` abaixo, forçando refetch no escopo novo. null =
  // consolidado; com 1 sítio o seletor fica quase invisível (só o + discreto).
  const [propAtiva, setPropAtiva] = useState<number | null>(() => {
    const destino = pathToTab(window.location.pathname);
    if (!usuario || !recebeSitio(destino, window.location.pathname)) return getPropriedadeAtiva();
    const sitio = sitioDaConsulta(new URLSearchParams(window.location.search));
    if (sitio != null) { setPropriedadeAtiva(sitio); return sitio; }
    // Painel sem sítio na URL (favorito, recarga) mantém o sítio ativo e o grava na URL,
    // para que o link continue reproduzindo o mesmo escopo.
    if (destino === "gerencial") fixarSitioNaUrlDoPainel(getPropriedadeAtiva());
    return getPropriedadeAtiva();
  });
  const [areaMontada, setAreaMontada] = useState(() => ({ sitio: propAtiva, revisao: 0 }));
  if (areaMontada.sitio !== propAtiva) {
    // A navegação pode mudar a URL antes de a guarda aceitar a saída do editor.
    // A área remonta somente em resposta à troca de sítio fora desse editor.
    const noBuilder = /^\/configuracoes\/pecuaria\/reproducao\/protocolos\/novo\/?$/.test(window.location.pathname);
    setAreaMontada({ sitio: propAtiva, revisao: areaMontada.revisao + (noBuilder ? 0 : 1) });
  }
  const trocarPropriedade = (id: number | null) => {
    void executarComGuardaNavegacao(() => {
      if (id !== getPropriedadeAtiva() && /^\/pecuaria\/rebanho\/animais\/?$/.test(window.location.pathname)) {
        const url = new URL(window.location.href);
        url.searchParams.delete("page");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
      if ((recebeSitio(tabAtual.current, window.location.pathname) && new URLSearchParams(window.location.search).has("propriedadeId"))
        || naCentralFinanceira() || tabAtual.current === "pec-bezerreiro" || tabAtual.current === "recorrentes" || tabAtual.current === "pessoas" || tabAtual.current === "relatorios") {
        const url = new URL(window.location.href);
        if (tabAtual.current === "relatorios" && id !== getPropriedadeAtiva()) {
          // Só os modelos numéricos do sistema têm identidade comum aos sítios.
          // Um índice do navegador pode identificar outro modelo no novo escopo.
          if (/^\/relatorios\/modelos\//i.test(url.pathname) && !/\/\d+\/?$/.test(url.pathname)) {
            url.pathname = tabToPath("relatorios");
            url.search = "";
            url.hash = "";
          } else {
            for (const chave of ["animalId", "loteId", "filtroFonte", "filtrosRelatorio"]) url.searchParams.delete(chave);
          }
        }
        if (id !== getPropriedadeAtiva() && (naCentralFinanceira() || tabAtual.current === "recorrentes")) url.searchParams.delete("compromissoId");
        if (id == null) url.searchParams.delete("propriedadeId");
        else url.searchParams.set("propriedadeId", String(id));
        if (tabAtual.current === "recorrentes" || tabAtual.current === "pessoas") {
          url.searchParams.delete("sitio");
          if (tabAtual.current === "pessoas" && id !== getPropriedadeAtiva()) url.pathname = tabToPath("pessoas");
        }
        if (["recorrentes", "pessoas", "dashboard", "relatorio"].includes(tabAtual.current)) {
          setDeepLinkFiltros(url.searchParams.size ? { tab: tabAtual.current, filtros: Object.fromEntries(url.searchParams) } : null);
        }
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
      const mudou = id !== getPropriedadeAtiva();
      setPropriedadeAtiva(id);
      setPropAtiva(id);
      if (mudou) window.dispatchEvent(new CustomEvent(EVENTO_SITIO_TROCADO, { detail: id }));
      if(tabAtual.current==="gerencial") setDeepLinkFiltros(atual=>{
        const filtros={...(atual?.tab==="gerencial"?atual.filtros:{})};
        if(id==null)delete filtros.propriedadeId;else filtros.propriedadeId=String(id);
        return {tab:"gerencial",filtros};
      });
    }, "troca-sitio");
  };
  // Telas fora da árvore do shell (ex.: aviso "Escolha um sítio") pedem a troca por evento.
  const trocarPropriedadeRef = useRef(trocarPropriedade);
  trocarPropriedadeRef.current = trocarPropriedade;
  useEffect(() => {
    const ouvir = (e: Event) => trocarPropriedadeRef.current((e as CustomEvent<number | null>).detail ?? null);
    window.addEventListener(EVENTO_PEDIR_SITIO, ouvir);
    return () => window.removeEventListener(EVENTO_PEDIR_SITIO, ouvir);
  }, []);

  // Deep-link da IA (chat): filtros aplicados numa tela via query string
  // (ex.: /gastos?status=vencidas). Inicializa da URL no load/reload.
  const [deepLinkFiltros, setDeepLinkFiltros] = useState<{ tab: Tab; filtros: Record<string, string> } | null>(() => {
    if (typeof window === "undefined") return null;
    const sp = new URLSearchParams(window.location.search);
    if (![...sp.keys()].length || isNovaOperacaoFinanceira(window.location.pathname)) return null;
    const t = pathToTab(window.location.pathname);
    return t ? { tab: t, filtros: Object.fromEntries(sp.entries()) } : null;
  });

  const entrar = (novoToken: string, u: UsuarioSessao, returnTo?: string | null) => {
    guardarEmailAutenticacao("");
    const destino = destinoDepoisDoLogin(returnTo, u);
    const url = new URL(destino, window.location.origin);
    const tabDestino = pathToTab(url.pathname) ?? DEFAULT_TAB;
    setSessao(novoToken, u);
    const sitio = recebeSitio(tabDestino, url.pathname) ? sitioDaConsulta(url.searchParams) : null;
    if (sitio != null) setPropriedadeAtiva(sitio);
    setPropAtiva(getPropriedadeAtiva());
    setTokenState(novoToken);
    setUsuario(u);
    setTab(tabDestino);
    const parametros = url.searchParams;
    setDeepLinkFiltros(
      [...parametros.keys()].length && !isNovaOperacaoFinanceira(url.pathname)
        ? { tab: tabDestino, filtros: Object.fromEntries(parametros.entries()) }
        : null,
    );
    setShowIntro(deveTocarIntro(tabDestino));
    window.history.replaceState(null, "", destino);
    setLocationRevision((valor) => valor + 1);
  };

  const onSair = token
    ? () => {
        void executarComGuardaNavegacao(() => {
          void logout();
          clearSessao();
          guardarEmailAutenticacao("");
          setTokenState(null);
          setUsuario(null);
          setShowIntro(false);
          window.history.replaceState(null, "", "/signin");
          setLocationRevision((valor) => valor + 1);
        });
      }
    : undefined;


  // Navegação MANUAL (sidebar/conteúdo) — limpa filtros de deep-link p/ não reaplicar stale.
  function caminhoFolha(destino: "folha" | "configuracao" | "central" = "folha") {
    const params = new URLSearchParams();
    if (propAtiva != null) params.set("propriedadeId", String(propAtiva));
    if (tab === "recorrentes" || naCentralFinanceira()) {
      const atual = new URLSearchParams(window.location.search);
      for (const chave of ["competencia", "compromissoId"]) {
        const valor = atual.get(chave);
        if (valor) params.set(chave, valor);
      }
    }
    const rota = destino === "central" ? CONFIG_FINANCEIRO : destino === "configuracao" ? CONFIG_FOLHA : tabToPath("recorrentes");
    return rota + (params.size ? "?" + params : "");
  }

  const navegarTab = (t: Tab) => {
    void executarComGuardaNavegacao(() => {
      setDeepLinkFiltros(null);
      setTab(t);
      const contextoGerencial = t === "gerencial" && propAtiva != null
        ? `?${new URLSearchParams({ propriedadeId: String(propAtiva) })}`
        : "";
      const alvo = eixoAvisos(t) && eixoAvisos(tab) ? caminhoEntreAvisos(t, window.location.search)
        : t === "recorrentes" ? caminhoFolha()
        : t === "config" && (naCentralFinanceira() || tab === "recorrentes" || tab === "pessoas" || tab === "cadastros" || tab === "plano")
          ? caminhoFolha("central")
          : tabToPath(t) + contextoGerencial;
      if (window.location.pathname + window.location.search !== alvo) navegarPara(alvo);
    });
  };

  // Atalho "Trabalho ativo" da sidebar: abre o formulário de operação, que
  // continua o rascunho se houver ou começa um novo. A sub-rota é publicada
  // antes da troca de aba (ver router.ts).
  const abrirRascunhoAtivo = () => {
    void executarComGuardaNavegacao(() => {
      setDeepLinkFiltros(null);
      if (rascunhoAtivo.conhecido && !rascunhoAtivo.rascunho && !rascunhoAtivo.recuperacao && !rascunhoAtivo.editando) limparCachePendenteContexto();
      abrirRotaNovaOperacao();
      setTab("lancar");
    });
  };
  const abrirRascunhoRelatorioAtivo = () => {
    void executarComGuardaNavegacao(() => {
      setDeepLinkFiltros(null);
      const alvo = "/financeiro/relatorios/novo";
      if (window.location.pathname + window.location.search !== alvo) window.history.pushState(null, "", alvo);
      window.dispatchEvent(new PopStateEvent("popstate"));
      setTab("relatorio");
    });
  };

  // atalhos globais: ⌘K / Ctrl+K busca em tudo; ⌘⇧K / Ctrl+Shift+K busca só animais.
  // Repetir o atalho do modo aberto fecha; o outro atalho troca de modo (Esc é tratado dentro dela).
  const buscaRef = useRef({ aberta: false, modo: "tudo" as "tudo" | "animais" });
  buscaRef.current = { aberta: !!buscaAberta, modo: modoBusca };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key.toLowerCase() === "k" || e.code === "KeyK")) {
        e.preventDefault();
        const modo = e.shiftKey ? "animais" : "tudo";
        const atual = buscaRef.current;
        if (atual.aberta && atual.modo === modo) { setBuscaAberta(false); return; }
        setModoBusca(modo); setBuscaAberta(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // body lock + tecla esc fecham o drawer mobile
  useEffect(() => {
    if (!mobileOpen) return;
    document.body.classList.add("no-scroll");
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMobileOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("no-scroll");
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!authRoute || !("alias" in authRoute) || !authRoute.alias) return;
    const base = authRoute.kind === "invite" ? "/invite/" : "/reset-password/";
    window.history.replaceState(null, "", `${base}${encodeURIComponent(authRoute.token)}`);
    setLocationRevision((valor) => valor + 1);
  }, [authRoute]);

  useEffect(() => {
    if (token && usuario) return;
    // A rota vem da barra de endereço, não de `authRoute`: o memo é do render
    // anterior e este efeito escreve na mesma URL que lê. Sem reler aqui, uma
    // segunda execução (StrictMode, remontagem) montaria o destino a partir do
    // `/signin?returnTo=…` que ela mesma gravou e descartaria o returnTo.
    if (interpretarRotaAuth(window.location.pathname, window.location.search)) return;
    const { pathname, search, hash } = window.location;
    const ancoraFicha = pathname.startsWith("/pecuaria/rebanho/animais/") &&
      ["#producao", "#producao-leite", "#sanidade"].includes(hash) ? hash : "";
    const destino = urlSigninPara(pathname, search + ancoraFicha);
    if (window.location.pathname + window.location.search === destino) return;
    window.history.replaceState(null, "", destino);
    setLocationRevision((valor) => valor + 1);
  }, [authRoute, token, usuario]);

  useEffect(() => {
    if (!token || !usuario || authRoute?.kind !== "signin") return;
    const destino = paginaInicialAutorizada(usuario);
    setTab(pathToTab(destino) ?? DEFAULT_TAB);
    window.history.replaceState(null, "", destino);
    setLocationRevision((valor) => valor + 1);
  }, [authRoute, token, usuario]);

  // Reflete a aba ativa na URL. Primeiro render usa replaceState (não empilha
  // histórico ao normalizar "/" → "/dashboard); trocas seguintes usam pushState
  // para o botão "voltar" do navegador funcionar.
  const firstSync = useRef(true);
  const localizacaoRenderizada = typeof window === "undefined" ? "" : window.location.pathname + window.location.search + window.location.hash;
  useEffect(() => {
    // Convite e redefinição de senha são rotas públicas independentes das
    // abas do aplicativo. Não as normalize para a aba padrão enquanto o
    // usuário estiver criando a senha.
    if (authRoute || !token || !usuario) return;
    // Uma navegação pode publicar a URL antes de efeitos passivos pendentes
    // (ex.: clique no rascunho enquanto o primeiro domínio lazy ainda carrega).
    // O efeito do render anterior não pode sobrescrever a rota recém-publicada.
    if (window.location.pathname + window.location.search + window.location.hash !== localizacaoRenderizada) return;
    const filtrosUrl = deepLinkFiltros?.tab === tab
      ? `${tabToPath(tab)}?${new URLSearchParams(deepLinkFiltros.filtros).toString()}`
      : null;
    const { pathname } = window.location;
    const preservarRota = isSubrotaFinanceira(tab, pathname) || isSubrotaRebanho(tab, pathname)
      || isSubrotaLeiloes(tab, pathname) || isSubrotaPecuaria(tab, pathname) || (tab === "relatorios" && pathToTab(pathname) === tab)
      || (tab === "estoque" && parseProdutoEstoqueId(pathname));
    const subrotaUrl = preservarRota ? localizacaoRenderizada : null;
    // sub-rota (ex.: /pecuaria/rebanho/animais?situacao=…) já traz a própria query:
    // tem prioridade, senão os filtros do deep-link reescreveriam o caminho para a raiz da aba
    const alvo = subrotaUrl ?? filtrosUrl ?? tabToPath(tab);
    if (window.location.pathname + window.location.search + window.location.hash !== alvo) {
      if (firstSync.current) window.history.replaceState(null, "", alvo);
      else window.history.pushState(null, "", alvo);
    }
    firstSync.current = false;
  }, [tab, deepLinkFiltros, authRoute, token, usuario, localizacaoRenderizada]);

  // Botões voltar/avançar restauram pathname + filtros como uma única rota.
  useEffect(() => {
    const onPop = () => {
      normalizarLocalizacaoLegada();
      const sp = new URLSearchParams(window.location.search);
      const t = pathToTab(window.location.pathname);
      const sitioDaUrl = sitioDaConsulta(sp);
      const destinoComSitio = recebeSitio(t, window.location.pathname);
      const mudaSitioDoDestino = destinoComSitio && sitioDaUrl != null && sitioDaUrl !== getPropriedadeAtiva();
      const atualizar = () => {
        if (destinoComSitio && sitioDaUrl != null) {
          setPropriedadeAtiva(sitioDaUrl);setPropAtiva(sitioDaUrl);
        } else if (t === "gerencial") fixarSitioNaUrlDoPainel(getPropriedadeAtiva());
        setTab(t ?? DEFAULT_TAB);
        setLocationRevision((valor) => valor + 1);
        setDeepLinkFiltros(t && [...sp.keys()].length && !isNovaOperacaoFinanceira(window.location.pathname) ? { tab: t, filtros: Object.fromEntries(sp.entries()) } : null);
      };
      if ((t && t !== tabAtual.current) || mudaSitioDoDestino) void executarComGuardaNavegacao(atualizar);
      else atualizar();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Outra aba encerrou ou trocou a conta. Feche a tela antiga antes de
  // aceitar lançamentos e preserve a sessão que está aberta na outra aba.
  useEffect(() => {
    if (!token) return;
    const conferirSessao = () => {
      if (getToken() === token) return;
      setTokenState(null);
      setUsuario(null);
      setShowIntro(false);
      setBuscaAberta(null);
      guardarEmailAutenticacao("");
    };
    window.addEventListener("storage", conferirSessao);
    return () => window.removeEventListener("storage", conferirSessao);
  }, [token]);

  // Revalida a sessão no backend quando há token: se caiu (revogado/expirado),
  // desloga; se ainda vale, refresca o usuário guardado.
  useEffect(() => {
    if (!token) return;
    let vigente = true;
    fetchMe()
      .then((u) => {
        if (!vigente || getToken() !== token) return;
        if (u) {
          setSessao(token, u);
          setPropAtiva(getPropriedadeAtiva());
          setUsuario(u);
        } else {
          clearSessao();
          setTokenState(null);
          setUsuario(null);
        }
      })
      .catch(() => {});
    return () => { vigente = false; };
  }, [token]);

  // Adaptador: o backend entrega `UsuarioSessao` (id numérico, status MAIÚSCULO,
  // sem `inicial`); as telas apresentacionais (Header/Dashboard/Gastos/GatedTab)
  // consomem o shape `User` do mock. Derivamos um `User` a partir da sessão real.
  const effectiveUser = useMemo<User | null>(
    () =>
      usuario
        ? {
            id: String(usuario.id),
            nome: usuario.nome,
            email: usuario.email,
            inicial: usuario.nome.trim()[0]?.toUpperCase() ?? "?",
            papel: usuario.papel,
            status: usuario.status.toLowerCase() as User["status"],
            ultimoAcesso: "",
            abas: usuario.abas,
            areas: usuario.areas ?? [...TODAS_AREAS],
            flags: usuario.flags,
            dono: usuario.dono,
          }
        : null,
    [usuario],
  );

  const isAdmin = !!effectiveUser?.flags.includes("gerenciarAcessos") || !!effectiveUser?.dono;
  const hasArea = (area: (typeof TODAS_AREAS)[number]) =>
    temAcessoArea(effectiveUser?.areas, area, !!effectiveUser?.dono);

  const [revisaoCobertura, setRevisaoCobertura] = useState(0);
  const usuarioFinanceiroId = effectiveUser && hasArea("financeiro") ? effectiveUser.id : null;
  const canAccessTab = (id: Tab): boolean => !!usuario && podeAcessarTab(usuario, id);
  const privacidadeFinanceira = useCoberturaFinanceira(usuarioFinanceiroId, revisaoCobertura, canAccessTab("relatorio"));
  const cobertura = useMemo(() => {
    if (!privacidadeFinanceira?.modos || privacidadeFinanceira.erro || privacidadeFinanceira.verificando) return null;
    const modosPorPropriedade = Object.fromEntries(Object.entries(privacidadeFinanceira.modos).filter(([id]) =>
      (propAtiva == null || Number(id) === propAtiva) && !privacidadeFinanceira.pendentes.includes(Number(id)),
    ));
    return { modosPorPropriedade };
  }, [privacidadeFinanceira, propAtiva]);
  const mostraContas = !!cobertura && possuiSitioComContas(cobertura, propAtiva);
  // Em Todos os sítios o Balanço junta os sítios que usam Gastos.
  const mostraBalanco = !!usuario && podeAcessarTab(usuario, "balanco") && !!cobertura && (propAtiva == null ? usaGastosEmAlgum(cobertura) : modoDoSitio(cobertura, propAtiva) === "GASTOS");
  const tabDisponivel = (id: Tab): boolean => canAccessTab(id) && (id !== "caixinha" || mostraContas) && (id !== "balanco" || mostraBalanco);

  const caminhoDisponivel = (caminho: string): boolean => {
    const url = new URL(caminho, window.location.origin);
    const destino = pathToTab(url.pathname);
    if (destino === "cadastros" && url.searchParams.get("aba") === "contas" && !mostraContas) return false;
    return !!usuario && !!destino && tabDisponivel(destino) && podeAcessarCaminho(usuario, caminho);
  };

  // Abas visíveis do grupo Financeiro (sem "rebanho" e sem "acessos" — Acessos
  // tem entrada na área de Configurações e no menu autorizado do cabeçalho).
  const visibleTabs = useMemo<NavTab[]>(() => {
    if (!usuario || !effectiveUser || !hasArea("financeiro")) return [];
    return ABAS.flatMap((aba): NavTab[] => {
      if (aba.id === "gastos") {
        const itens: NavTab[] = [];
        if (podeAcessarTab(usuario, "financeiro-avisos")) itens.push({ id: "financeiro-avisos", label: "Avisos" });
        if (podeAcessarTab(usuario, "gastos")) itens.push({ id: "gastos", label: "Compromissos" });
        if (podeAcessarTab(usuario, "recorrentes")) itens.push({ id: "recorrentes", label: "Folha de pagamento" });
        if (podeAcessarTab(usuario, "pessoas")) itens.push({ id: "pessoas", label: "Pessoas" });
        return itens;
      }
      // Balanço ocupa o lugar de Contas; em Todos os sítios com modos mistos, os dois aparecem.
      const balanco: NavTab[] = aba.id === "caixinha" && mostraBalanco ? [{ id: "balanco", label: "Balanço" }] : [];
      if (!effectiveUser.abas.includes(aba.id) || (aba.id === "caixinha" && !mostraContas)) return balanco;
      if (aba.id === "caixinha" && mostraBalanco && propAtiva != null) return balanco;
      return [...balanco, { id: aba.id as Tab, label: aba.label }];
    });
  }, [usuario, effectiveUser, mostraContas, mostraBalanco, propAtiva]);

  // Configuração inicial (#412): no primeiro acesso de quem pode configurar, enquanto houver essencial
  // pendente e a pessoa não tiver escolhido "continuar depois", abre o assistente no lugar da página inicial.
  useEffect(() => {
    if (!usuario || !(usuario.dono || (usuario.flags.includes("lancar") && usuario.abas.includes("cadastros")))) return;
    const chave = `terrano:configuracao-inicial:verificada:${usuario.id}`;
    try { if (sessionStorage.getItem(chave)) return; sessionStorage.setItem(chave, "1"); } catch { /* segue sem lembrar */ }
    // O primeiro acesso por link direto também conta. Não interromper uma
    // navegação posterior ao Financeiro para abrir o assistente de boas-vindas.
    const caminho = window.location.pathname;
    if (modoAppAtivo() || (caminho !== "/" && caminho !== new URL(paginaInicialAutorizada(usuario), window.location.origin).pathname)) return;
    const inicio = window.location.href;
    statusConfiguracaoInicial().then((s) => {
      if (getUsuario()?.id !== usuario.id || inicio !== window.location.href || modoAppAtivo()) return;
      // Só substitui a página inicial; um link direto para outra tela é respeitado.
      const atual = window.location.pathname;
      const naInicial = atual === "/" || atual === new URL(paginaInicialAutorizada(usuario), window.location.origin).pathname;
      if (!s.podeConfigurar || !s.pendente || s.dispensado || !naInicial) return;
      void executarComGuardaNavegacao(() => navegarPara(ROTA_CONFIGURACAO_INICIAL));
    }).catch(() => undefined);
  }, [usuario?.id]);

  // URL direta, histórico e deep links também respeitam a mesma matriz da sidebar.
  useEffect(() => {
    if (!usuario || podeAcessarCaminho(usuario, window.location.pathname + window.location.search)) return;
    // Troca a URL junto com a aba: só a aba deixava a tela presa no aviso de acesso
    // quando a aba de destino já era a atual.
    const destino = paginaInicialAutorizada(usuario);
    // No app, um perfil exclusivo de Leilões pode não ter nenhuma aba liberada.
    // Nesse caso, mantenha o aviso de acesso sem repetir o redirecionamento.
    if (!podeAcessarCaminho(usuario, destino)) return;
    window.history.replaceState(null, "", destino);
    setDeepLinkFiltros(null);
    setTab(pathToTab(destino) ?? DEFAULT_TAB);
    setLocationRevision((valor) => valor + 1);
  }, [usuario, tab, locationRevision]);

  // Rascunho de operação do usuário no sítio ativo, oferecido como "Trabalho
  // ativo" no topo da sidebar (sem rascunho, o atalho vira "+ Nova operação").
  // Só quem vê a aba Operações consulta o rascunho. O rascunho é por sítio:
  // trocar de sítio esquece o anterior e busca o novo.
  const rascunhoAtivo = useRascunhoAtivo();
  const rascunhoRelatorioAtivo = useRascunhoRelatorioAtivo();
  const podeVerValores = !!effectiveUser?.dono || !!effectiveUser?.flags.includes("verValores");
  // Baixe o código do painel junto com o contêiner financeiro. Os dados só
  // são solicitados pelo painel montado, no escopo e com as permissões atuais.
  useEffect(() => {
    if (tab === "dashboard" && podeVerValores && usuario && podeAcessarTab(usuario, "dashboard")) {
      void import("./financeiro/VisaoGeralFinanceira").catch(() => {
        // A importação do React.lazy continua responsável pelo estado de erro.
      });
    }
  }, [tab, podeVerValores, usuario]);

  const podeVerRascunho = !somenteConsulta() && podeVerValores && (!!effectiveUser && podeLancarNaSessao(effectiveUser)) && visibleTabs.some((t) => t.id === "lancar");
  const podeVerRascunhoRelatorio = canAccessTab("relatorio") && !somenteConsulta() && (!!effectiveUser?.dono || !!effectiveUser?.flags.includes("exportar"));
  const usuarioId = usuario?.id ?? null;
  useEffect(() => {
    limparRascunhoAtivo();
    if (!token || usuarioId == null || !podeVerRascunho) return;
    let ultimaCarga = 0;
    // Falha aqui só esconde o atalho; a tela de operações mostra seus próprios erros.
    const recarregar = () => { ultimaCarga = Date.now(); void obterRascunhoOperacao().catch(() => undefined); };
    recarregar();
    // Ao voltar de outra aba do navegador o rascunho pode ter mudado por lá. O
    // intervalo mínimo evita uma rajada de GETs a quem alterna abas o dia todo.
    const aoVoltar = () => {
      if (document.visibilityState === "visible" && Date.now() - ultimaCarga >= INTERVALO_MIN_RECARGA_RASCUNHO) recarregar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [token, usuarioId, podeVerRascunho, propAtiva]);
  useEffect(() => {
    limparRascunhoRelatorioAtivo();
    if (!token || usuarioId == null || !podeVerRascunhoRelatorio) return;
    let ultimaCarga = 0;
    const recarregar = () => { ultimaCarga = Date.now(); void obterRascunhoRelatorioFinanceiro().catch(() => undefined); };
    recarregar();
    const aoVoltar = () => {
      if (document.visibilityState === "visible" && Date.now() - ultimaCarga >= INTERVALO_MIN_RECARGA_RASCUNHO) recarregar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [token, usuarioId, podeVerRascunhoRelatorio, propAtiva]);
  const resumoRascunhoAtivo = useMemo(
    () => rascunhoAtivo.recuperacao ? { ...resumoRascunho({ dados: rascunhoAtivo.recuperacao.dados, updatedAt: "" }), detalhe: rascunhoAtivo.recuperacao.erro ? "Falha ao salvar · alterações preservadas" : "Alterações não salvas" } : rascunhoAtivo.rascunho ? resumoRascunho(rascunhoAtivo.rascunho) : null,
    [rascunhoAtivo.rascunho, rascunhoAtivo.recuperacao],
  );
  const resumoRascunhoRelatorioAtivo = useMemo(
    () => rascunhoRelatorioAtivo.recuperacao ? { ...resumoRascunhoRelatorio({ configuracao: rascunhoRelatorioAtivo.recuperacao.configuracao, updatedAt: "" }), detalhe: rascunhoRelatorioAtivo.recuperacao.erro ? "Falha ao salvar · alterações preservadas" : "Alterações não salvas" } : rascunhoRelatorioAtivo.rascunho ? resumoRascunhoRelatorio(rascunhoRelatorioAtivo.rascunho) : null,
    [rascunhoRelatorioAtivo.rascunho, rascunhoRelatorioAtivo.recuperacao],
  );

  const excluirTrabalho = async (tipo: TipoTrabalhoAtivo) => {
    if (token !== getToken() || propAtiva !== getPropriedadeAtiva()) throw new Error("O sítio ou a sessão mudou. Reabra o trabalho antes de excluir.");
    const origem = window.location.pathname;
    await descartarTrabalhoAtivo(tipo, validar => tipo === "operacao"
      ? enfileirarSalvamentoRascunho(() => { validar(); return descartarRascunhoOperacao(); })
      : enfileirarSalvamentoRascunhoRelatorio(() => { validar(); return descartarRascunhoRelatorioFinanceiro(); }));
    if (token !== getToken() || propAtiva !== getPropriedadeAtiva() || origem !== window.location.pathname) return;
    if (tipo === "operacao" && isNovaOperacaoFinanceira(origem)) navegarPara("/financeiro/operacoes");
    if (tipo === "relatorio" && isNovoRelatorioFinanceiro(origem)) navegarPara("/financeiro/relatorios");
  };

  // App do celular: as tabelas do conteúdo viram cartões (ver lib/tabelasEmCartoes.ts).
  const sessaoUsuarioId = token && usuario ? usuario.id : null;
  useEffect(() => {
    if (!modoAppAtivo() || sessaoUsuarioId == null) return;
    const main = document.getElementById("main-content");
    return main ? observarTabelasEmCartoes(main) : undefined;
  }, [sessaoUsuarioId]);
  useEffect(() => {
    if (!modoAppAtivo() || sessaoUsuarioId == null) return;
    return iniciarNotificacoes();
  }, [sessaoUsuarioId]);

  if (authRoute?.kind === "invite" || authRoute?.kind === "reset-password") {
    return (
      <DefinirSenha
        modo={authRoute.kind === "invite" ? "convite" : "senha"}
        token={authRoute.token}
        onPronto={(t, u) => {
          entrar(t, u);
        }}
      />
    );
  }
  if (authRoute?.kind === "forgot-password") {
    const returnTo: unknown = window.history.state?.returnTo;
    const urlEntrar = typeof returnTo === "string" ? urlSigninPara(returnTo) : "/signin";
    return (
      <RecuperarSenha
        emailInicial={emailAutenticacao.current}
        onAlterarEmail={guardarEmailAutenticacao}
        onNavegar={(email) => navegarAutenticacao(urlEntrar, email)}
      />
    );
  }
  // A autenticação preserva o destino solicitado no mesmo documento.
  if (authRoute?.kind === "signin" || !token || !usuario || !effectiveUser) {
    const returnTo = authRoute?.kind === "signin" ? authRoute.returnTo : null;
    return (
      <Login
        emailInicial={emailAutenticacao.current}
        onAlterarEmail={guardarEmailAutenticacao}
        onNavegar={(email) => navegarAutenticacao("/forgot-password", email, returnToInterna(returnTo))}
        onEntrar={(novoToken, u) => entrar(novoToken, u, returnTo)}
      />
    );
  }

  const abrirFonteAssistente = (caminho: string, sitio: number | null) => { void executarComGuardaNavegacao(() => {
    if (!podeAcessarCaminho(usuario, caminho)) return;
    const destino = new URL(caminho, window.location.origin);
    const id = Number(destino.searchParams.get("propriedadeId"));
    const escopo = Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : sitio;
    setPropriedadeAtiva(escopo); setPropAtiva(escopo); setDeepLinkFiltros(null); navegarPara(caminho);
  }); };
  const centralLegada = tab === "cadastros" && !paginaConfiguracaoAtual();
  const lancarPecuaria = !somenteConsulta() && podeLancarPecuaria(effectiveUser);
  const eixoDeAvisos = eixoAvisos(tab);
  const conteudo = !podeAcessarCaminho(usuario, window.location.pathname + window.location.search)
    ? <GatedTab user={effectiveUser} abaLabel="esta área" />
    : eixoDeAvisos
    ? <Avisos key={eixoDeAvisos + ":" + (propAtiva ?? "todos")} eixo={eixoDeAvisos} />
    : tab === "metas"
    ? <PaginaMetas propriedadeId={propAtiva} onAbrirFonte={abrirFonteAssistente} />
    : tab === "assistente" && modoAppAtivo()
    ? <PaginaAssistenteApp propriedadeId={propAtiva} onAbrirFonte={abrirFonteAssistente} />
    : tab === "assistente"
    ? <PaginaIATerrano propriedadeId={propAtiva} onAbrirFonte={abrirFonteAssistente} />
    : tab === "pec-rebanho" || tab === "pec-alertas"
    ? <RebanhoContent podeLancar={lancarPecuaria} />
    : tab === "pec-sanidade"
    ? <Sanidade podeLancar={lancarPecuaria} />
    : tab === "pec-reproducao"
    ? <Reproducao onSelecionarSitio={trocarPropriedade} podeLancar={lancarPecuaria} />
    : tab === "relatorios"
    ? <CentralRelatorios propriedadeId={propAtiva} usuario={usuario} locationRevision={locationRevision} onEdicao={setEditandoRelatorio} />
    : tab === "pec-relatorios"
    ? <RelatoriosPecuaria podePersonalizar={canAccessTab("relatorios")} podeExportar={!!effectiveUser.dono || effectiveUser.flags.includes("exportar")} podeFinanceiro={!!effectiveUser.dono || ((effectiveUser.areas ?? []).includes("financeiro") && effectiveUser.flags.includes("verValores"))} podeLancar={lancarPecuaria} />
    : tab === "pec-visitas"
    ? <Visitas podeLancar={lancarPecuaria} />
    : tab === "pec-nutricao"
    ? <Nutricao podeLancar={lancarPecuaria} />
    : tab === "pec-bezerreiro"
    ? <BezerreiroModulo key={propAtiva ?? "consolidado"} onSelecionarSitio={trocarPropriedade} podeLancar={lancarPecuaria} />
    : tab === "pec-leite"
    ? <LeiteModulo onSelecionarSitio={trocarPropriedade} podeExportar={!!effectiveUser.dono || effectiveUser.flags.includes("exportar")} key={propAtiva ?? "consolidado"} podeLancar={lancarPecuaria} podeFinanceiro={!!effectiveUser.dono || ((effectiveUser.areas ?? []).includes("financeiro") && effectiveUser.flags.includes("verValores"))} />
    : tab === "lei-arremates"
    ? <ArrematesModulo podeLancar={!!effectiveUser.dono || effectiveUser.flags.includes("lancar")} verValores={!!effectiveUser.dono || effectiveUser.flags.includes("verValores")} podeVerFinanceiro={canAccessTab("lancar")} />
    : tab === "lei-condominios"
    ? <CondominiosModulo podeLancar={!!effectiveUser.dono || effectiveUser.flags.includes("lancar")} verValores={!!effectiveUser.dono || effectiveUser.flags.includes("verValores")} podeVerFinanceiro={canAccessTab("lancar")} podeVerRebanho={canAccessTab("pec-rebanho")} />
    : tab === "gerencial"
    ? <PainelGerencial locationRevision={locationRevision} propriedadeId={propAtiva} onPeriodo={periodo=>setDeepLinkFiltros({tab:"gerencial",filtros:{...periodo,...(propAtiva==null?{}:{propriedadeId:String(propAtiva)})}})}/>
    : tab === "estoque"
    ? (parseProdutoEstoqueId(window.location.pathname) ? <ProdutoEstoqueDetalhe key={window.location.pathname} produtoId={parseProdutoEstoqueId(window.location.pathname)!} onSelecionarSitio={trocarPropriedade} /> : <EstoqueContent podeVerAvisos={canAccessTab("estoque-avisos")} />)
    : tab === "pessoas" ? <PessoasPage key={propAtiva ?? "todos"} propriedadeId={propAtiva} pessoaId={parsePessoaId(window.location.pathname)} onAbrirPessoa={id => navegarPara("/gestao/pessoas/" + encodeURIComponent(id))} onVoltarPessoas={() => navegarPara("/gestao/pessoas")} onNav={navegarTab} podeLancar={podeLancarNaSessao(effectiveUser)} podeVerFolha={canAccessTab("recorrentes")} podeVerSalarios={podeVerValores} podeAbrirOperacao={canAccessTab("lancar")} />
    : (tab === "recorrentes" || tab === "config" && isConfiguracaoFolha(window.location.pathname)) ? <GastosRecorrentesPage key={window.location.pathname + ":" + propAtiva + ":" + podeVerValores} propriedadeId={propAtiva} onNav={navegarTab} podeVerValores={podeVerValores} podeLancar={podeVerValores && podeLancarNaSessao(effectiveUser)} podeAbrirOperacao={canAccessTab("lancar")} />
    : !centralLegada && (["dashboard", "gastos", "lancar", "caixinha", "balanco", "cadastros", "plano", "relatorio"] as Tab[]).includes(tab)
    ? <FinanceiroContent tab={tab} onNav={navegarTab} centralFinanceira={canAccessTab("config")} mostraContas={mostraContas} cobertura={cobertura} mostraBalanco={mostraBalanco} propriedadeId={propAtiva} erroCobertura={erroPrivacidadeFinanceira(privacidadeFinanceira, propAtiva)} recarregarCobertura={() => setRevisaoCobertura(v => v + 1)} podeAbrirOperacao={canAccessTab("lancar")} podeConfigurarModo={isAdmin} podeVerValores={podeVerValores} podeEditarCadastros={podeLancarNaSessao(effectiveUser)} podeLancar={podeLancarNaSessao(effectiveUser)} podeExportar={!!effectiveUser.dono || effectiveUser.flags.includes("exportar")} />
    : (centralLegada || tab === "config" || tab === "acessos" || tab === "sitios")
      ? <ConfiguracoesHub
          tab={tab}
          onNav={navegarTab}
          isAdmin={isAdmin && canAccessTab("config")}
          podeCategorias={canAccessTab("plano")}
          podeCadastros={canAccessTab("cadastros")}
          mostraContas={mostraContas}
          pessoasHref={canAccessTab("pessoas") ? tabToPath("pessoas") + (propAtiva != null ? "?propriedadeId=" + propAtiva : "") : undefined}
          folhaHref={canAccessTab("config") && podeVerValores && podeLancarNaSessao(effectiveUser) && canAccessTab("recorrentes") ? caminhoFolha("configuracao") : undefined}
          podePecuaria={canAccessTab("config") && canAccessTab("pec-rebanho")}
          podeLancarPecuaria={lancarPecuaria}
          podeGerenciarAlertas={!!effectiveUser.dono || (effectiveUser.flags.includes("lancar") && effectiveUser.abas.includes("cadastros"))}
          onSelecionarSitio={trocarPropriedade}
        />
      : null;

  return (
    <ColunasProvider key={usuario.id}>
      {showIntro && (
        <TerranoIntro
          onDone={() => {
            marcarIntroVista();
            setShowIntro(false);
          }}
        />
      )}
    <Fragment key={usuario.id}>
    <UsuarioBuscaContexto.Provider value={usuario.id}>
    <PrivacidadeFinanceiraContexto.Provider value={privacidadeFinanceira}>
    <div className={"app" + (sideColapsada ? " side-collapsed" : "")}>
      <a className="skip-link" href="#main-content">Ir para o conteúdo</a>
      {modoAppAtivo() ? (
        <TopoApp
          user={effectiveUser}
          propAtiva={propAtiva}
          onTrocarProp={trocarPropriedade}
          onAbrirBusca={() => { setModoBusca("tudo"); setBuscaAberta(true); }}
          onSair={onSair}
        />
      ) : <>
      <AppSidebar
        current={tab}
        onNav={navegarTab}
        financeiro={visibleTabs}
        podeVer={tabDisponivel}
        isAdmin={isAdmin && !modoAppAtivo()}
        areas={modoAppAtivo() ? ["financeiro"] : areasDaBarraLateral(effectiveUser.areas, !!effectiveUser.dono)}
        modoApp={modoAppAtivo()}
        mobileOpen={mobileOpen}
        onMobileToggle={setMobileOpen}
        propAtiva={propAtiva}
        onTrocarProp={trocarPropriedade}
        colapsada={sideColapsada}
        onToggleColapsar={toggleSidebar}
        // O atalho só aparece depois de se saber se há rascunho, para o "+" não
        // piscar antes de o rascunho existente carregar.
        trabalhoAtivo={podeVerRascunho && (rascunhoAtivo.conhecido || !!rascunhoAtivo.recuperacao)
          ? { resumo: resumoRascunhoAtivo, ativo: rascunhoAtivo.editando, onAbrir: abrirRascunhoAtivo, onExcluir: () => excluirTrabalho("operacao") }
          : null}
        trabalhoAtivoRelatorio={podeVerRascunhoRelatorio && (rascunhoRelatorioAtivo.conhecido || !!rascunhoRelatorioAtivo.recuperacao) && resumoRascunhoRelatorioAtivo
          ? { resumo: resumoRascunhoRelatorioAtivo, ativo: rascunhoRelatorioAtivo.editando, onAbrir: abrirRascunhoRelatorioAtivo, onExcluir: () => excluirTrabalho("relatorio") }
          : null}
      />
      <Header
        user={effectiveUser}
        mobileOpen={mobileOpen}
        onMobileToggle={setMobileOpen}
        onAbrirBusca={() => { setModoBusca("tudo"); setBuscaAberta(true); }}
        onBuscarAnimal={podeAcessarCaminho(usuario, "/pecuaria/rebanho/animais") ? () => { setModoBusca("animais"); setBuscaAberta(true); } : undefined}
        onAcessos={!modoAppAtivo() && (effectiveUser.dono || effectiveUser.flags.includes("gerenciarAcessos")) ? () => navegarTab("acessos") : undefined}
        onSair={onSair}
        escopoSitio={<EscopoSitioTopo propAtiva={propAtiva} onTrocarProp={trocarPropriedade} onGerenciar={isAdmin && !modoAppAtivo() ? () => navegarTab("sitios") : undefined}
          global={tab === "sitios" || tab === "acessos" || tab === "plano" || (tab === "config" && !window.location.pathname.startsWith("/configuracoes/pecuaria") && !naCentralFinanceira())} />}
      />
      </>}
      <main id="main-content" className="app-main"
        data-eixo-financeiro={areaDaTab(tab) === "financeiro" || tab === "estoque" || naCentralFinanceira() ? "" : undefined}
        {...(mobileOpen ? { inert: "" } : {})}>
        <div key={areaMontada.revisao} data-design-operacional={usaDesignOperacional(tab, window.location.pathname) ? "" : undefined} className={tab.startsWith("pec-") || window.location.pathname.startsWith("/configuracoes/pecuaria") ? "pecuaria-content" : tab === "estoque" ? "estoque-content" : "cooperativa-content"} style={{ display: "contents" }}>
          <FaixaRetornoConfiguracaoInicial />
          <LimiteCarregamentoArea contexto={`${tab}:${propAtiva ?? "all"}:${localizacaoRenderizada}`}><Suspense fallback={<div className="shell-wide pagina-financeira"><EsqueletoPagina label="Carregando área" /></div>}><ProtecaoHistoricoManejo>{conteudo}</ProtecaoHistoricoManejo></Suspense></LimiteCarregamentoArea>
        </div>
      </main>
      <AvisoTrocaSitio />
      <EscolhaSitioGravacao />
      {modoAppAtivo() && <AbasApp atual={tab} podeVer={tabDisponivel} onNav={navegarTab} />}
      {buscaAberta !== null && <LimiteCarregamentoArea contexto={modoBusca} aviso={buscaAberta && (
        <ModalTerrano icone={Search} titulo="Busca indisponível" largura="compacta" onFechar={() => setBuscaAberta(null)}>
          <p role="alert">Não foi possível abrir a busca. Confira sua conexão e recarregue a página depois de salvar seu trabalho.</p>
        </ModalTerrano>
      )}>
      <Suspense fallback={buscaAberta && <div role="status" className="fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-card px-4 py-2 shadow">Abrindo busca…</div>}>
      <CommandPalette
        key={`busca:${usuario.id}:${propAtiva ?? "all"}`}
        escopo={propAtiva == null ? "Todos os sítios" : "Sítio selecionado"}
        propriedadeId={propAtiva}
        podeLancar={podeLancarNaSessao(effectiveUser)}
        podeVerValores={podeVerValores}
        podeVerCaminho={caminhoDisponivel}
        aberto={buscaAberta}
        modo={modoBusca}
        onFechar={() => setBuscaAberta(false)}
        onNav={(t, _entidadeId, caminho) => {
          if (!caminho || (eixoAvisos(t) && caminho === tabToPath(t))) { navegarTab(t); return; }
          void executarComGuardaNavegacao(() => {
            if (!caminhoDisponivel(caminho)) return;
            const destino = new URL(caminho, window.location.origin);
            const sitio = Number(destino.searchParams.get("propriedadeId"));
            if (Number.isInteger(sitio) && sitio > 0 && sitio <= 2147483647) { setPropriedadeAtiva(sitio); setPropAtiva(sitio); }
            setDeepLinkFiltros(null);
            if (caminho === "/pecuaria/rebanho/animais/novo" && validarRetornoRebanho(contextoRebanhoAtual())) abrirNovoAnimal();
            else navegarPara(isConfiguracaoFolha(destino.pathname) ? caminhoFolha("configuracao") : caminho);
          });
        }}
        podeVer={tabDisponivel}
      />
      </Suspense>
      </LimiteCarregamentoArea>}
    </div>
    </PrivacidadeFinanceiraContexto.Provider>
    </UsuarioBuscaContexto.Provider>
    </Fragment>
    </ColunasProvider>
  );
}

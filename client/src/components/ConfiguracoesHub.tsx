import { ChevronRight, Wallet, Landmark, MapPin, Users, Settings, Tags, Contact } from "lucide-react";
import { paginasConfiguracao, type PaginaConfiguracao } from "../financeiro/paginasConfiguracao";
import { BuscaLista } from "./BuscaLista";
import { lazy, Suspense, useEffect, useState } from "react";
import { CONFIG_FINANCEIRO, isSubrotaFinanceira, navegarPara } from "../router";
import { LinkCadastro } from "./LinkCadastro";
import { ConfiguracoesPecuaria } from "./ConfiguracoesPecuaria";
import type { Tab } from "./Shell";
import { SubTabs, type SubTab } from "./SubTabs";
import { EmptyState } from "./EmptyState";
import { EsqueletoCartoes, EsqueletoLinhas, EsqueletoPagina } from "./Esqueleto";
import { PageHeader } from "../financeiro/financeiro-ui";
import { ConfiguracaoInicial } from "./configuracao-inicial/ConfiguracaoInicial";
import { BannerConfiguracaoInicial, useStatusConfiguracaoInicial } from "./configuracao-inicial/BannerConfiguracaoInicial";
import { ROTA_CONFIGURACAO_INICIAL } from "./configuracao-inicial/catalogo";

const Acessos = lazy(() => import("./Acessos").then(m => ({ default: m.Acessos })));
const Sitios = lazy(() => import("./configuracoes/Sitios").then(m => ({ default: m.Sitios })));

const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

type ConfSub = "financeiro" | "sitios" | "acessos" | "pecuaria";

// mapeamento bidirecional sub-aba <-> Tab
const TAB_BY_SUB: Record<ConfSub, Tab> = {
  financeiro: "config",
  sitios: "sitios",
  acessos: "acessos",
  pecuaria: "config",
};
const SUB_BY_TAB: Partial<Record<Tab, ConfSub>> = {
  cadastros: "financeiro",
  sitios: "sitios",
  acessos: "acessos",
};

// O aviso pode ocupar quase meia tela no celular ou nem existir. Mostrar os
// cartões junto dele evita deslocar um atalho que a pessoa já ia tocar.
// Se a leitura opcional demorar, liberar os atalhos mesmo assim.
function useAguardarProgresso(carregando: boolean) {
  const [demorou, setDemorou] = useState(false);
  useEffect(() => {
    if (!carregando) {
      setDemorou(false);
      return;
    }
    const id = setTimeout(() => setDemorou(true), 750);
    return () => clearTimeout(id);
  }, [carregando]);
  return carregando && !demorou;
}

export function ConfiguracoesHub({ tab, onNav, pessoasHref, folhaHref, isAdmin, podeCategorias = false, podeCadastros = false, mostraContas = true, podePecuaria = false, podeLancarPecuaria = false, podeGerenciarAlertas = false, onSelecionarSitio }: {
  tab: Tab;
  pessoasHref?: string;
  folhaHref?: string;
  onNav: (t: Tab) => void;
  isAdmin: boolean;
  // Categorias (plano de contas) segue o gate de permissão financeira do perfil.
  podeCategorias?: boolean;
  podeCadastros?: boolean;
  mostraContas?: boolean;
  podePecuaria?: boolean;
  podeLancarPecuaria?: boolean;
  podeGerenciarAlertas?: boolean;
  onSelecionarSitio?: (id: number | null) => void;
}) {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => { const sync = () => setPath(window.location.pathname); window.addEventListener("popstate", sync); return () => window.removeEventListener("popstate", sync); }, []);
  const [busca, setBusca] = useState("");
  const tabs: SubTab<ConfSub>[] = [
    ...(podePecuaria ? [{ id: "pecuaria" as const, label: "Pecuária", icon: Settings }] : []),
    ...(pessoasHref || folhaHref || podeCadastros || podeCategorias ? [{ id: "financeiro" as const, label: "Financeiro", icon: Wallet }] : []),
    ...(isAdmin ? [{ id: "sitios" as const, label: "Sítios", icon: MapPin }, { id: "acessos" as const, label: "Acessos", icon: Users }] : []),
  ];
  const mostrarProgresso = /^\/(configuracoes(\/pecuaria)?|acessos|configuracoes\/sitios|financeiro\/configuracoes\/categorias)\/?$/.test(path);
  const statusInicial = useStatusConfiguracaoInicial(mostrarProgresso && tabs.length > 0);
  const aguardando = useAguardarProgresso(statusInicial === undefined);
  // Configuração inicial (#412): página própria, sem as sub-abas.
  if (path.startsWith(ROTA_CONFIGURACAO_INICIAL)) {
    return <div className="shell-wide pagina-financeira financeiro-colorido"><ConfiguracaoInicial onSelecionarSitio={onSelecionarSitio} /></div>;
  }
  // Sem acesso à área pedida, abre a primeira disponível para o perfil.
  const pedida = isSubrotaFinanceira("config", path) ? "financeiro" : path.startsWith("/configuracoes/pecuaria") ? "pecuaria" : SUB_BY_TAB[tab];
  const atual: ConfSub | null = tabs.some((t) => t.id === pedida) ? pedida! : tabs[0]?.id ?? null;

  if (!atual) {
    return (
      <div className="px-[var(--gutter)] pt-7">
        <EmptyState titulo="Nada para configurar" descricao="Seu perfil não tem configurações disponíveis." />
      </div>
    );
  }

  function pagina(id: PaginaConfiguracao) {
    if (id === "categorias" && !podeCadastros && podeCategorias) return { nome: paginasConfiguracao[id], href: "/financeiro/configuracoes/categorias" };
    if (!podeCadastros || (id === "contas" && !mostraContas)) return;
    return { nome: paginasConfiguracao[id], href: "/financeiro/configuracoes?aba=" + id };
  }
  const termo = normalizar(busca);
  const grupos = [
    { titulo: "Operação e contas", Icone: Landmark, itens: [pagina("modo"), pagina("contas")] },
    { titulo: "Pessoas e folha de pagamento", Icone: Users, itens: [
      pessoasHref ? { nome: "Pessoas", href: pessoasHref } : undefined,
      folhaHref ? { nome: "Configurar folha", href: folhaHref } : undefined,
    ] },
    { titulo: "Cadastros", Icone: Contact, itens: [pagina("parceiros"), pagina("produtos")] },
    { titulo: "Classificação financeira", Icone: Tags, itens: [pagina("categorias"), pagina("grupos"), pagina("centros")] },
  ].map(grupo => ({ ...grupo, itens: grupo.itens.filter(item => item !== undefined)
    .filter(item => normalizar(grupo.titulo + " " + item.nome).includes(termo)) }))
    .filter(grupo => grupo.itens.length > 0);

  // As views trazem a própria casca (shell-wide). Alinhamos a barra de sub-abas a ela.
  return (
    <>
      {/* Abas gerais só na central (#413); as páginas internas da Pecuária mostram o caminho a partir de Configurações. */}
      {!/^\/configuracoes\/pecuaria\/.+/.test(path) && <><div className="shell-wide pagina-financeira configuracoes-cabecalho" style={{ paddingBottom: 0 }}><PageHeader titulo="Configurações" /></div>
      <div className="configuracoes-navegacao px-[var(--gutter)] pt-2">
        <SubTabs tabs={tabs} active={atual} ariaLabel="Áreas de configurações" variant="financeiro" onSelect={(id) => id === "financeiro" ? navegarPara(CONFIG_FINANCEIRO) : id === "pecuaria" ? navegarPara("/configuracoes/pecuaria") : onNav(TAB_BY_SUB[id])} />
      </div>
      {aguardando ? (
        <EsqueletoCartoes label="Carregando progresso da configuração inicial" className="px-[var(--gutter)] pt-4" />
      ) : statusInicial === undefined ? (
        <EsqueletoLinhas linhas={1} label="Carregando progresso da configuração inicial" className="px-[var(--gutter)] pt-4" />
      ) : statusInicial?.podeConfigurar && statusInicial.pendente && <div className="px-[var(--gutter)] pt-4"><BannerConfiguracaoInicial status={statusInicial} /></div>}</>}
      {!aguardando && atual === "financeiro" && <div className="shell-wide pagina-financeira financeiro-colorido">
        <div className="pec-config-busca">
          <BuscaLista rotulo="Buscar configuração" placeholder="Buscar configuração" valor={busca} onChange={setBusca} />
        </div>
        <div className="pec-config-grid">
          {grupos.map(({ titulo, Icone, itens }) => <section key={titulo} className="pec-config-grupo">
            <h2><span className="fin-section-icon"><Icone size={20} aria-hidden /></span>{titulo}</h2>
            {itens.map(({ nome, href }) => <LinkCadastro key={href} href={href}><span>{nome}</span><ChevronRight size={16} aria-hidden /></LinkCadastro>)}
          </section>)}
        </div>
        {!grupos.length && <EmptyState titulo="Nenhuma configuração encontrada" descricao="Tente outro termo de busca." />}
      </div>}
      {!aguardando && atual === "pecuaria" && <div className="shell-wide pagina-financeira financeiro-colorido"><ConfiguracoesPecuaria podeLancar={podeLancarPecuaria} podeGerenciarAlertas={podeGerenciarAlertas} statusInicial={statusInicial} podeConfigurarSecagem={isAdmin && podeGerenciarAlertas} /></div>}
      {/* As listas já consultam em paralelo. O aviso não desloca uma ação visível ao chegar. */}
      {isAdmin && (atual === "sitios" || atual === "acessos") && (
        <div style={{ display: aguardando ? "none" : "contents" }}>
          <Suspense fallback={<EsqueletoPagina label={atual === "sitios" ? "Carregando sítios" : "Carregando acessos"} />}>
            {atual === "sitios" ? <Sitios /> : <Acessos />}
          </Suspense>
        </div>
      )}
    </>
  );
}

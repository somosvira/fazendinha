import { Landmark, MapPin, Users, Settings } from "lucide-react";
/* Rio Novo — Configurações (hub).
 *
 * Dobra as telas raras de setup/admin numa página só, com sub-abas:
 *   Categorias (plano de contas) · Sítios (admin) · Acessos (admin). A antiga
 *   sub-aba "Geral" (modo de produção e parâmetros do rebanho legado) saiu com o
 *   módulo legado.
 * Reaproveita as views existentes inteiras — cada uma traz seu próprio cabeçalho;
 * a barra de sub-abas por cima é a navegação. As rotas /configuracoes,
 * /configuracoes/sitios, /categorias e /acessos continuam válidas: o App roteia
 * todas para cá e o hub abre a sub-aba correspondente (deep-link e ⌘K preservados). */

import { useEffect, useState } from "react";
import { navegarPara } from "../router";
import { ConfiguracoesPecuaria } from "./ConfiguracoesPecuaria";
import type { Tab } from "./Shell";
import { SubTabs, type SubTab } from "./SubTabs";
import { EmptyState } from "./EmptyState";
import { PlanoContas } from "./PlanoContas";
import { Acessos } from "./Acessos";
import { PageHeader } from "../financeiro/financeiro-ui";
import { Sitios } from "./configuracoes/Sitios";
import { ConfiguracaoInicial } from "./configuracao-inicial/ConfiguracaoInicial";
import { BannerConfiguracaoInicial, useStatusConfiguracaoInicial } from "./configuracao-inicial/BannerConfiguracaoInicial";
import { ROTA_CONFIGURACAO_INICIAL } from "./configuracao-inicial/catalogo";

type ConfSub = "categorias" | "sitios" | "acessos" | "pecuaria";

// mapeamento bidirecional sub-aba <-> Tab
const TAB_BY_SUB: Record<ConfSub, Tab> = {
  categorias: "plano",
  sitios: "sitios",
  acessos: "acessos",
  pecuaria: "config",
};
const SUB_BY_TAB: Partial<Record<Tab, ConfSub>> = {
  plano: "categorias",
  sitios: "sitios",
  acessos: "acessos",
};

export function ConfiguracoesHub({ tab, onNav, isAdmin, podeCategorias = true, podePecuaria = false, podeLancarPecuaria = false, podeGerenciarAlertas = false, onSelecionarSitio }: {
  tab: Tab;
  onNav: (t: Tab) => void;
  isAdmin: boolean;
  // Categorias (plano de contas) segue o gate de permissão financeira do perfil.
  podeCategorias?: boolean;
  podePecuaria?: boolean;
  podeLancarPecuaria?: boolean;
  podeGerenciarAlertas?: boolean;
  onSelecionarSitio?: (id: number | null) => void;
}) {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => { const sync = () => setPath(window.location.pathname); window.addEventListener("popstate", sync); return () => window.removeEventListener("popstate", sync); }, []);
  const tabs: SubTab<ConfSub>[] = [
    ...(podeCategorias ? [{ id: "categorias" as const, label: "Categorias", icon: Landmark }] : []),
    ...(podePecuaria ? [{ id: "pecuaria" as const, label: "Pecuária", icon: Settings }] : []),
    ...(isAdmin ? [{ id: "sitios" as const, label: "Sítios", icon: MapPin }, { id: "acessos" as const, label: "Acessos", icon: Users }] : []),
  ];
  // sub pedida pela rota (/configuracoes cai na primeira disponível); se o perfil
  // não pode a pedida (acessos sem admin, categorias sem permissão), usa a primeira
  // que ele pode. Sem nenhuma, mostra o estado vazio.
  const statusInicial = useStatusConfiguracaoInicial();
  // Configuração inicial (#412): página própria, sem as sub-abas.
  if (path.startsWith(ROTA_CONFIGURACAO_INICIAL)) {
    return <div className="shell-wide pagina-financeira financeiro-colorido"><ConfiguracaoInicial onSelecionarSitio={onSelecionarSitio} /></div>;
  }
  const pedida = path.startsWith("/configuracoes/pecuaria") ? "pecuaria" : SUB_BY_TAB[tab];
  const atual: ConfSub | null = tabs.some((t) => t.id === pedida) ? pedida! : tabs[0]?.id ?? null;

  if (!atual) {
    return (
      <div className="px-[var(--gutter)] pt-7">
        <EmptyState titulo="Nada para configurar" descricao="Seu perfil não tem configurações disponíveis." />
      </div>
    );
  }

  // As views trazem a própria casca (shell-wide). Alinhamos a barra de sub-abas a ela.
  return (
    <>
      {/* Abas gerais só na central (#413); as páginas internas da Pecuária mostram o caminho a partir de Configurações. */}
      {!/^\/configuracoes\/pecuaria\/.+/.test(path) && <><div className="shell-wide pagina-financeira configuracoes-cabecalho" style={{ paddingBottom: 0 }}><PageHeader titulo="Configurações" /></div>
      <div className="configuracoes-navegacao px-[var(--gutter)] pt-2">
        <SubTabs tabs={tabs} active={atual} ariaLabel="Áreas de configurações" variant="financeiro" onSelect={(id) => id === "pecuaria" ? navegarPara("/configuracoes/pecuaria") : onNav(TAB_BY_SUB[id])} />
      </div>
      {statusInicial?.pendente && /^\/(configuracoes(\/pecuaria)?|acessos|configuracoes\/sitios|financeiro\/configuracoes\/categorias)\/?$/.test(path) && <div className="px-[var(--gutter)] pt-4"><BannerConfiguracaoInicial status={statusInicial} /></div>}</>}
      {atual === "pecuaria" && <div className="shell-wide pagina-financeira financeiro-colorido"><ConfiguracoesPecuaria podeLancar={podeLancarPecuaria} podeGerenciarAlertas={podeGerenciarAlertas} statusInicial={statusInicial} /></div>}
      {atual === "categorias" && <PlanoContas onNav={onNav} />}
      {atual === "sitios" && isAdmin && <Sitios />}
      {atual === "acessos" && isAdmin && <Acessos />}
    </>
  );
}

import { ChevronRight, Wallet, Landmark, MapPin, Users, Settings } from "lucide-react";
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
import { CONFIG_FINANCEIRO, isSubrotaFinanceira, navegarPara } from "../router";
import { ConfiguracoesPecuaria, LinkCadastro } from "./ConfiguracoesPecuaria";
import type { Tab } from "./Shell";
import { SubTabs, type SubTab } from "./SubTabs";
import { EmptyState } from "./EmptyState";
import { PlanoContas } from "./PlanoContas";
import { Acessos } from "./Acessos";
import { PageHeader } from "../financeiro/financeiro-ui";
import { Sitios } from "./configuracoes/Sitios";

type ConfSub = "financeiro" | "categorias" | "sitios" | "acessos" | "pecuaria";

// mapeamento bidirecional sub-aba <-> Tab
const TAB_BY_SUB: Record<ConfSub, Tab> = {
  financeiro: "config",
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

export function ConfiguracoesHub({ tab, onNav, pessoasHref, folhaHref, isAdmin, podeCategorias = true, podePecuaria = false, podeLancarPecuaria = false, podeGerenciarAlertas = false }: {
  tab: Tab;
  pessoasHref?: string;
  folhaHref?: string;
  onNav: (t: Tab) => void;
  isAdmin: boolean;
  // Categorias (plano de contas) segue o gate de permissão financeira do perfil.
  podeCategorias?: boolean;
  podePecuaria?: boolean;
  podeLancarPecuaria?: boolean;
  podeGerenciarAlertas?: boolean;
}) {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => { const sync = () => setPath(window.location.pathname); window.addEventListener("popstate", sync); return () => window.removeEventListener("popstate", sync); }, []);
  const tabs: SubTab<ConfSub>[] = [
    ...(podeCategorias ? [{ id: "categorias" as const, label: "Categorias", icon: Landmark }] : []),
    ...(podePecuaria ? [{ id: "pecuaria" as const, label: "Pecuária", icon: Settings }] : []),
    ...(pessoasHref || folhaHref ? [{ id: "financeiro" as const, label: "Financeiro", icon: Wallet }] : []),
    ...(isAdmin ? [{ id: "sitios" as const, label: "Sítios", icon: MapPin }, { id: "acessos" as const, label: "Acessos", icon: Users }] : []),
  ];
  // sub pedida pela rota (/configuracoes cai na primeira disponível); se o perfil
  // não pode a pedida (acessos sem admin, categorias sem permissão), usa a primeira
  // que ele pode. Sem nenhuma, mostra o estado vazio.
  const pedida = isSubrotaFinanceira("config", path) ? "financeiro" : path.startsWith("/configuracoes/pecuaria") ? "pecuaria" : SUB_BY_TAB[tab];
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
        <SubTabs tabs={tabs} active={atual} ariaLabel="Áreas de configurações" variant="financeiro" onSelect={(id) => id === "financeiro" ? navegarPara(CONFIG_FINANCEIRO) : id === "pecuaria" ? navegarPara("/configuracoes/pecuaria") : onNav(TAB_BY_SUB[id])} />
      </div></>}
      {atual === "financeiro" && <div className="shell-wide pagina-financeira financeiro-colorido">
        <div className="pec-config-grid">
          <section className="pec-config-grupo">
            <h2><span className="fin-section-icon"><Users size={20} aria-hidden /></span>Folha de pagamento</h2>
            {pessoasHref && <LinkCadastro href={pessoasHref}><span>Pessoas</span><ChevronRight size={16} aria-hidden /></LinkCadastro>}
            {folhaHref && <LinkCadastro href={folhaHref}><span>Configurar folha</span><ChevronRight size={16} aria-hidden /></LinkCadastro>}
          </section>
        </div>
      </div>}
      {atual === "pecuaria" && <div className="shell-wide pagina-financeira financeiro-colorido"><ConfiguracoesPecuaria podeLancar={podeLancarPecuaria} podeGerenciarAlertas={podeGerenciarAlertas} /></div>}
      {atual === "categorias" && <PlanoContas onNav={onNav} />}
      {atual === "sitios" && isAdmin && <Sitios />}
      {atual === "acessos" && isAdmin && <Acessos />}
    </>
  );
}

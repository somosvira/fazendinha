import { eixoAvisos } from "./avisos/navegacao";
import { ACESSO_IA_METAS_ATIVO } from "./featureFlags";
import type { Tab } from "./components/Shell";
import { ABAS } from "./data/acessos";
import type { UsuarioSessao } from "./lib/auth";
import { pecuariaSomenteLeitura, areaDaTab, temAcessoArea, temAcessoEstoque } from "./lib/areas";
import { isConfiguracaoFolha, isNovoAnimalRebanho, isNovoArremate, pathToTab, tabToPath, normalizarRotaLegada, isNovaOperacaoFinanceira, isNovoRelatorioFinanceiro } from "./router";
import { modoAppAtivo, somenteConsulta, tabPermitidaNoApp } from "./lib/modoApp";

export type RotaAuth =
  | { kind: "signin"; returnTo: string | null }
  | { kind: "forgot-password" }
  | { kind: "invite"; token: string; alias: boolean }
  | { kind: "reset-password"; token: string; alias: boolean };

const PUBLIC_PATHS = new Set(["/signin", "/forgot-password"]);

export function interpretarRotaAuth(pathname: string, search = ""): RotaAuth | null {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (path === "/signin") {
    return { kind: "signin", returnTo: new URLSearchParams(search).get("returnTo") };
  }
  if (path === "/forgot-password") return { kind: "forgot-password" };

  const match = /^\/(invite|convite|reset-password|senha)\/([^/]+)\/?$/.exec(pathname);
  if (!match) return null;
  let token: string;
  try {
    token = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  if (match[1] === "invite" || match[1] === "convite") {
    return { kind: "invite", token, alias: match[1] === "convite" };
  }
  return { kind: "reset-password", token, alias: match[1] === "senha" };
}

/** Aceita somente um caminho da própria aplicação e nunca uma URL absoluta/protocol-relative. */
export function returnToInterna(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  try {
    const base = "https://terrano.internal";
    const url = new URL(raw, base);
    const decodedPath = decodeURIComponent(url.pathname);
    if (url.origin !== base || decodedPath.startsWith("//") || decodedPath.includes("\\") || PUBLIC_PATHS.has(url.pathname) || interpretarRotaAuth(url.pathname, url.search)) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function podeAcessarTab(usuario: UsuarioSessao, tab: Tab): boolean {
  const dono = !!usuario.dono;
  // O app do celular mostra só Financeiro e Estoque, mesmo para o dono.
  if (modoAppAtivo() && !tabPermitidaNoApp(tab)) return false;
  const eixo = eixoAvisos(tab);
  if (eixo) {
    if (usuario.id < 1 || usuario.status !== "ATIVO") return false;
    if (eixo === "geral") return podeAcessarTab(usuario, "estoque-avisos") || podeAcessarTab(usuario, "financeiro-avisos") || podeAcessarTab(usuario, "pec-avisos");
    if (eixo === "estoque") return podeAcessarTab(usuario, "estoque");
    if (eixo === "pecuaria") return podeAcessarTab(usuario, "pec-rebanho");
    return dono || (podeAcessarTab(usuario, "gastos") && usuario.flags.includes("verValores"));
  }
  if ((tab === "recorrentes" || tab === "pessoas" || tab === "relatorios") && (usuario.id <= 0 || usuario.status !== "ATIVO")) return false;
  const admin = dono || usuario.flags.includes("gerenciarAcessos");
  const gestao = admin || !usuario.flags.includes("restringirGestao");
  if (tab === "assistente" || tab === "metas") return ACESSO_IA_METAS_ATIVO && gestao && usuario.id > 0 && usuario.status === "ATIVO";
  if (tab === "config") return gestao;
  // Sítios é estrutura da fazenda (raramente muda): mesmo público de Acessos.
  if (tab === "acessos" || tab === "sitios") return admin;
  if (tab === "gerencial") return gestao && (
    temAcessoArea(usuario.areas, "pecuaria", dono) ||
    (temAcessoArea(usuario.areas, "financeiro", dono) && (dono || usuario.abas.includes("dashboard")))
  );
  if (tab === "estoque") return temAcessoEstoque(usuario.areas, dono);
  // A central exibe somente as fontes autorizadas pelo servidor. Estoque é
  // compartilhado e Administração também atende quem não tem área operacional.
  if (tab === "relatorios") return admin || temAcessoEstoque(usuario.areas, dono);

  const area = areaDaTab(tab);
  if (area && !temAcessoArea(usuario.areas, area, dono)) return false;
  if (area === "financeiro") {
    if (tab === "recorrentes" || tab === "pessoas") return true;
    if (tab === "relatorio") return dono || (usuario.abas.includes("relatorio") && usuario.flags.includes("verValores"));
    if (tab === "balanco") return dono || (usuario.abas.includes("caixinha") && usuario.flags.includes("verValores"));
    const abasFinanceiras = new Set(ABAS.map((aba) => aba.id));
    if (tab === "caixinha" && usuario.abas.includes("cadastros")) return true;
    return abasFinanceiras.has(tab) && usuario.abas.includes(tab);
  }
  return area !== null;
}

export function podeAcessarCaminho(usuario: UsuarioSessao, caminho: string): boolean {
  const url = new URL(normalizarRotaLegada(caminho), "https://terrano.internal");
  const tab = pathToTab(url.pathname);
  if (isNovoArremate(url.pathname) && !usuario.dono && !usuario.flags.includes("lancar")) return false;
  if (tab && eixoAvisos(tab) && url.searchParams.has("filtro")) {
    const filtro = url.searchParams.get("filtro");
    const local = filtro === "pecuaria" ? "pec-avisos" : filtro === "financeiro" ? "financeiro-avisos" : filtro === "estoque" ? "estoque-avisos" : null;
    if (!local || (tab !== "avisos" && tab !== local) || !podeAcessarTab(usuario, local)) return false;
  }
  const tablet = /^\/pecuaria\/sanidade\/tablet(?:\/(aprovacao|templates))?\/?$/.exec(url.pathname);
  if (pecuariaSomenteLeitura(usuario) && (tablet || isNovoAnimalRebanho(url.pathname) || /^\/pecuaria\/visitas\/nova\/?$/.test(url.pathname))) return false;
  if (tablet) {
    const flag = tablet[1] === "aprovacao" ? "revisarAplicacoesTablet" : tablet[1] === "templates" ? "gerenciarTemplatesTablet" : "enviarAplicacoesTablet";
    return usuario.id > 0 && podeAcessarTab(usuario, "pec-sanidade") && (!!usuario.dono || usuario.flags.includes(flag));
  }
  if (isConfiguracaoFolha(url.pathname) && (!podeAcessarTab(usuario, "config") || !podeAcessarTab(usuario, "recorrentes")
    || somenteConsulta() || (!usuario.dono && (!usuario.flags.includes("verValores") || !usuario.flags.includes("lancar"))))) return false;
  // O app do celular é só de consulta: os formulários de criação não abrem nem por link.
  if (somenteConsulta() && (isNovaOperacaoFinanceira(url.pathname) || isNovoRelatorioFinanceiro(url.pathname))) return false;
  if (isNovoRelatorioFinanceiro(url.pathname) && !usuario.dono && !usuario.flags.includes("exportar")) return false;
  return !!tab && podeAcessarTab(usuario, tab)
    && (!url.pathname.startsWith("/configuracoes/pecuaria") || podeAcessarTab(usuario, "pec-rebanho"));
}

export function paginaInicialAutorizada(usuario: UsuarioSessao): string {
  for (const aba of ABAS) {
    const tab = aba.id as Tab;
    if (podeAcessarTab(usuario, tab)) return tabToPath(tab === "relatorio" && podeAcessarTab(usuario, "relatorios") ? "relatorios" : tab);
  }
  if (podeAcessarTab(usuario, "pessoas")) return tabToPath("pessoas");
  if (podeAcessarTab(usuario, "pec-rebanho")) return tabToPath("pec-rebanho");
  if (podeAcessarTab(usuario, "lei-arremates")) return tabToPath("lei-arremates");
  if (!podeAcessarTab(usuario, "config") && podeAcessarTab(usuario, "estoque")) return tabToPath("estoque");
  return tabToPath("config");
}

export function destinoDepoisDoLogin(rawReturnTo: string | null | undefined, usuario: UsuarioSessao): string {
  const interno = returnToInterna(rawReturnTo);
  if (!interno) return paginaInicialAutorizada(usuario);
  const pathname = new URL(interno, "https://terrano.internal").pathname;
  const tab = pathToTab(pathname);
  return tab && podeAcessarCaminho(usuario, interno) ? normalizarRotaLegada(interno) : paginaInicialAutorizada(usuario);
}

export function urlSigninPara(pathname: string, search = ""): string {
  const returnTo = returnToInterna(`${pathname}${search}`);
  return returnTo ? `/signin?returnTo=${encodeURIComponent(returnTo)}` : "/signin";
}

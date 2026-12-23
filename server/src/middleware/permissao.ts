import type { Context, MiddlewareHandler } from "hono";
import { pecuariaSomenteLeitura, temArea, temPermissao, type Area, type Flag } from "../services/auth/papeis.js";
import type { UsuarioContexto } from "../services/auth/sessao.js";

export function getUsuario(c: Context): UsuarioContexto | null {
  return (c.get("usuario") as UsuarioContexto | undefined) ?? null;
}

// A busca e as prévias também são aceitas como consultas pelo roteador do Rebanho.
export function consultaPecuaria(c: Context): boolean {
  if (c.req.method === "POST" && c.req.path === "/api/pecuaria/rebanho/animais/consulta") return true;
  return c.req.method === "GET" || c.req.method === "HEAD" ||
    (c.req.method === "POST" && /\/(?:visitas\/selecoes\/previa|protocolos\/operacao\/(?:participacoes\/previa|modelos\/estimativa))\/?$/.test(c.req.path));
}

export const exigeAcessoRebanho: MiddlewareHandler = async (c, next) => {
  const u = getUsuario(c);
  if (!u) return c.json({ error: "não autenticado" }, 401);
  if (!temArea(u, "pecuaria")) return c.json({ error: "sem acesso a esta área" }, 403);
  if (pecuariaSomenteLeitura(u) && !consultaPecuaria(c)) return c.json({ error: "Pecuária disponível somente para consulta" }, 403);
  return next();
};

/** Pessoas e folha pertencem ao Financeiro, mas a ponte compartilhada não identifica um usuário. */
export const exigeContaFinanceira: MiddlewareHandler = async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  const usuario = getUsuario(c);
  if (!usuario || usuario.id <= 0 || usuario.status !== "ATIVO") return c.json({ error: "Entre com sua conta para acessar a folha e Pessoas." }, 401);
  if (!temArea(usuario, "financeiro")) return c.json({ error: "sem acesso a esta área" }, 403);
  return next();
};

export function exigeArea(area: Area): MiddlewareHandler {
  return async (c, next) => {
    const u = getUsuario(c);
    if (!u) return c.json({ error: "não autenticado" }, 401);
    if (!temArea(u, area)) return c.json({ error: "sem acesso a esta área" }, 403);
    return next();
  };
}

/** Gate por qualquer uma das áreas informadas (ex.: Estoque, visível a pecuária/financeiro). */
export function exigeQualquerArea(areas: Area[]): MiddlewareHandler {
  return async (c, next) => {
    const u = getUsuario(c);
    if (!u) return c.json({ error: "não autenticado" }, 401);
    if (!areas.some((area) => temArea(u, area))) return c.json({ error: "sem acesso a esta área" }, 403);
    return next();
  };
}

export function exigePermissao(flag: Flag): MiddlewareHandler {
  return async (c, next) => {
    const u = getUsuario(c);
    if (!u) return c.json({ error: "não autenticado" }, 401);
    if (!temPermissao(u, flag)) return c.json({ error: "sem permissão" }, 403);
    return next();
  };
}

/** Gate por aba (ex.: "relatorio"). Dono sempre passa; demais precisam da aba liberada. */
export function exigeAba(aba: string): MiddlewareHandler {
  return async (c, next) => {
    const u = getUsuario(c);
    if (!u) return c.json({ error: "não autenticado" }, 401);
    if (!u.dono && !u.abas.includes(aba)) return c.json({ error: "sem permissão" }, 403);
    return next();
  };
}

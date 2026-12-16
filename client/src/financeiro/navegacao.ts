import { parseProdutoEstoqueId } from "../router";

export function validarRetornoInterno(valor: string | null | undefined): string | null {
  if (!valor || !valor.startsWith("/") || valor.startsWith("//") || /[\\\u0000-\u001f]/.test(valor)) return null;
  try {
    const url = new URL(valor, "https://fazendinha.local");
    const fichaPessoa = /^\/gestao\/pessoas\/[a-z0-9-]+\/?$/i.test(url.pathname);
    if (url.origin !== "https://fazendinha.local" || (!fichaPessoa && !parseProdutoEstoqueId(url.pathname) && !["/pecuaria/rebanho/sanidade", "/estoque", "/financeiro/operacoes", "/financeiro/balanco", "/financeiro/gastos-recorrentes"].includes(url.pathname))) return null;
    if (url.pathname === "/financeiro/balanco") {
      const lancamento = url.searchParams.get("lancamento");
      if (lancamento != null) {
        url.searchParams.delete("lancamento");
        if (!url.searchParams.get("linha") && lancamento) url.searchParams.set("linha", lancamento);
      }
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return null; }
}

export function linkOperacaoFinanceira(id: string, returnTo?: string): string {
  const retorno = validarRetornoInterno(returnTo);
  return `/financeiro/operacoes/${encodeURIComponent(id)}${retorno ? `?${new URLSearchParams({ returnTo: retorno })}` : ""}`;
}

export function linkTransacaoAvulsa(id?: string) {
  const params = new URLSearchParams({ visao: "avulsos" });
  if (id) params.set("transacao", id);
  return `/financeiro/operacoes?${params}`;
}

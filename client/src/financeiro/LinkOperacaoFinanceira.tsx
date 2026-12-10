import type { MouseEvent } from "react";
import { navegarPara } from "../router";
import { linkOperacaoFinanceira } from "./navegacao";
import { codigoOperacao } from "../estoque/navegacao";

export function LinkOperacaoFinanceira({ id, numero, propriedadeId, retorno }: { id: string; numero: number; propriedadeId?: number; retorno?: string }) {
  const destino = linkOperacaoFinanceira(id, retorno);
  const href = propriedadeId == null ? destino : `${destino}${destino.includes("?") ? "&" : "?"}${new URLSearchParams({ propriedadeId: String(propriedadeId) })}`;
  const navegar = (evento: MouseEvent<HTMLAnchorElement>) => {
    evento.stopPropagation();
    if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    navegarPara(href);
  };
  return <a href={href} onClick={navegar} className="whitespace-nowrap font-semibold text-green-800 underline underline-offset-4 hover:text-green-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
    {codigoOperacao(numero)}
  </a>;
}

import type { Tab } from "../components/Shell";
import { tabToPath } from "../router";

export type EixoAvisos = "geral" | "estoque" | "financeiro" | "pecuaria";

export function eixoAvisos(tab: Tab): EixoAvisos | undefined {
  switch (tab) {
    case "avisos": return "geral";
    case "estoque-avisos": return "estoque";
    case "financeiro-avisos": return "financeiro";
    case "pec-avisos": return "pecuaria";
  }
}

/** A origem muda com a rota. Busca, subeixo e demais filtros pertencem à consulta anterior. */
export function caminhoEntreAvisos(destino: Tab, busca: string): string {
  const anterior = new URLSearchParams(busca);
  const proxima = new URLSearchParams();
  for (const chave of ["visao", "data"]) {
    const valor = anterior.get(chave);
    if (valor) proxima.set(chave, valor);
  }
  return tabToPath(destino) + (proxima.size ? "?" + proxima : "");
}

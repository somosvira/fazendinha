import { useCallback, useEffect, useState } from "react";
import { TODOS_CICLOS } from "./ciclo-reprodutivo";

type ConsultaHistorico = {
  ciclo: string;
  visual: "linha" | "tabela" | null;
  busca: string;
  tipos: string[];
  inicio: string;
  fim: string;
  pagina: number;
  tamanho: 5 | 7 | 10;
  recentesPrimeiro: boolean;
};

const sufixos = ["Ciclo", "Visual", "Busca", "Tipos", "Inicio", "Fim", "Pagina", "Tamanho", "Ordem"];
const prefixo = "historico";
const legados = ["tentativas", "partos"];

function ler(p: URLSearchParams): ConsultaHistorico {
  const marcacao = p.has("historicoCiclo");
  const legado = marcacao ? undefined : legados.find(chave => sufixos.some(s => p.has(chave + s)));
  const fonte = legado ?? prefixo;
  const pagina = Number(p.get(fonte + "Pagina"));
  const tipos = p.getAll(fonte + "Tipos");
  const visual = p.get("historicoVisual");
  const tamanho = p.get(fonte + "Tamanho");
  // URLs antigas omitiam o tamanho de 10. Gravar 7 explicitamente preserva sua paginação.
  const acessoNovo = !legado && !sufixos.some(s => p.has(prefixo + s));
  return {
    recentesPrimeiro: acessoNovo || p.get("historicoOrdem") === "recentes",
    ciclo: p.get("historicoCiclo") ?? TODOS_CICLOS,
    visual: legado || visual === "tabela" ? "tabela" : visual === "linha" || visual === "visual" ? "linha" : null,
    busca: p.get("historicoBusca") ?? "",
    tipos: [...new Set(tipos.length ? tipos : legado === "partos" ? ["Parto"] : legado === "tentativas" ? ["Tentativa"] : [])],
    inicio: p.get(fonte + "Inicio") ?? "",
    fim: p.get(fonte + "Fim") ?? "",
    pagina: Number.isSafeInteger(pagina) && pagina > 0 ? pagina : 1,
    tamanho: tamanho === "5" ? 5 : acessoNovo || tamanho === "7" ? 7 : 10,
  };
}

export function useConsultaHistoricoAnimal() {
  const [consulta, setConsulta] = useState(() => ler(new URLSearchParams(window.location.search)));
  useEffect(() => {
    function restaurar() { setConsulta(ler(new URLSearchParams(window.location.search))); }
    window.addEventListener("popstate", restaurar);
    return () => window.removeEventListener("popstate", restaurar);
  }, []);
  const atualizar = useCallback((mudancas: Partial<ConsultaHistorico>) => {
    const url = new URL(window.location.href);
    const p = url.searchParams;
    const proxima = { ...ler(p), ...mudancas };
    for (const chave of [prefixo, ...legados]) for (const sufixo of sufixos) p.delete(chave + sufixo);
    // A presença do parâmetro distingue filtros atuais dos filtros de links antigos.
    p.set("historicoCiclo", proxima.ciclo);
    for (const tipo of proxima.tipos) p.append("historicoTipos", tipo);
    for (const [sufixo, valor] of [
      ["Visual", proxima.visual === "linha" ? "visual" : proxima.visual],
      ["Busca", proxima.busca], ["Inicio", proxima.inicio], ["Fim", proxima.fim],
      ["Pagina", proxima.pagina > 1 ? String(proxima.pagina) : ""],
      ["Ordem", proxima.recentesPrimeiro ? "recentes" : ""],
      ["Tamanho", proxima.tamanho === 10 ? "" : String(proxima.tamanho)],
    ]) if (valor) p.set(prefixo + sufixo, valor);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setConsulta(proxima);
  }, []);
  return [consulta, atualizar] as const;
}

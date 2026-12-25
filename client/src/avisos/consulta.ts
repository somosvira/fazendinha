import { useEffect, useState } from "react";
import { modoAppAtivo } from "../lib/modoApp";
import { comPropriedade } from "../propriedadeScope";
import { navegarPara } from "../router";
import type { EixoAvisos } from "./navegacao";

export type Eixo = Exclude<EixoAvisos, "geral">;
export type Grupo = "anteriores" | "hoje" | "amanha" | "proximos" | "atuais" | "dia";
export type Visao = "hoje" | "amanha" | "agenda" | "kanban";
export type Cartao = {
  chave: string; eixo: Eixo; subeixo: string; titulo: string; resumo: string; situacao: string;
  data: string | null; hora?: string; sitio: string; atencao?: string; compartilhado?: boolean;
};
export type Detalhe = Pick<Cartao, "titulo" | "resumo" | "situacao" | "data" | "hora" | "sitio"> & {
  origem: string; detalhes: [string, string][];
};
export type Bloco = { grupo: Grupo; total: number; cursor: number | null; itens: Cartao[] };
export type Painel = {
  hoje: string; amanha: string; data: string; dias: Record<string, number>; consultadoEm: string;
  eixos: Eixo[]; folha: boolean; consolidado: boolean; falhas: string[];
  contagens: Record<EixoAvisos, number>; totais: Record<Grupo, number>; blocos: Bloco[];
};
export const eixos = { geral: "Avisos gerais", estoque: "Estoque", financeiro: "Financeiro", pecuaria: "Pecuária" };
export const visoes = { hoje: "Hoje", amanha: "Amanhã", agenda: "Agenda", kanban: "Kanban" };
export function parametros() {
  const p = new URLSearchParams(window.location.search);
  const v = p.get("visao") || "";
  const visao: Visao = Object.hasOwn(visoes, v) ? v as Visao : "kanban";
  return { visao, data: p.get("data") || "", filtro: p.get("filtro") || "", subeixo: p.get("subeixo") || "" };
}

export function useFiltros(eixo: EixoAvisos) {
  const [filtros, definir] = useState(parametros);
  useEffect(() => {
    const voltar = () => definir(parametros());
    window.addEventListener("popstate", voltar);
    return () => window.removeEventListener("popstate", voltar);
  }, []);
  function mudar(novo: Partial<typeof filtros>) {
    const p = new URLSearchParams();
    const estado = { ...filtros, ...novo };
    for (const [k, v] of Object.entries(estado)) if (v && (k !== "data" || estado.visao === "agenda")) p.set(k, v);
    navegarPara(window.location.pathname + "?" + p);
  }
  const params = new URLSearchParams({ eixo, visao: filtros.visao });
  if (filtros.data && filtros.visao === "agenda") params.set("data", filtros.data);
  if (eixo === "geral" && filtros.filtro) params.set("filtro", filtros.filtro);
  if (filtros.subeixo) params.set("subeixo", filtros.subeixo);
  if (modoAppAtivo()) params.set("app", "1");
  return { ...filtros, mudar, consulta: params.toString() };
}

export async function consultar<T>(consulta: string, busca: string, signal: AbortSignal, chave?: string): Promise<T> {
  const res = await fetch("/api/avisos" + (chave ? "/" + encodeURIComponent(chave) : "") + "?" + consulta, {
    signal, cache: "no-store", headers: comPropriedade(busca ? { "X-Busca-Avisos": encodeURIComponent(busca) } : {}),
  });
  if (!res.ok) {
    const corpo = await res.json().catch(() => null);
    throw new Error(corpo?.error || "Não foi possível consultar os avisos.");
  }
  return res.json();
}

export function usePainel(consulta: string, busca: string, eixo: EixoAvisos) {
  const [rodada, atualizar] = useState(0);
  const [resultado, definir] = useState<{ id: string; painel?: Painel; erro?: string }>();
  const [carregando, paginar] = useState<Grupo>();
  const [erroPagina, informar] = useState("");
  const [mais, carregar] = useState<Bloco>();
  const id = consulta + "|" + busca;
  const painel = resultado?.id === id ? resultado.painel : undefined;
  const recarregar = () => atualizar(n => n + 1);
  useEffect(() => {
    const controle = new AbortController();
    carregar(undefined);
    informar("");
    consultar<Painel>(consulta, busca, controle.signal).then(valor => {
      if (controle.signal.aborted) return;
      definir({ id, painel: valor });
      const contagens = valor.falhas.length ? null : eixo === "geral" ? valor.contagens : { [eixo]: valor.contagens[eixo] };
      window.dispatchEvent(new CustomEvent("avisos:contagens", { detail: contagens }));
    }).catch(e => {
      if (!controle.signal.aborted) definir({ id, erro: e.message });
    });
    return () => {
      controle.abort();
      window.dispatchEvent(new CustomEvent("avisos:contagens", { detail: null }));
    };
  }, [id, busca, consulta, rodada, eixo]);

  useEffect(() => {
    if (!mais?.cursor) { paginar(undefined); return; }
    const controle = new AbortController();
    paginar(mais.grupo);
    informar("");
    consultar<Painel>(consulta + "&grupo=" + mais.grupo + "&cursor=" + mais.cursor, busca, controle.signal).then(proxima => {
      if (controle.signal.aborted) return;
      const extra = proxima.blocos[0];
      if (!extra || extra.total !== mais.total || proxima.falhas.length) { recarregar(); return; }
      definir(anterior => {
        if (!anterior?.painel || anterior.id !== id) return anterior;
        const blocos = anterior.painel.blocos.map(b => b.grupo === extra.grupo
          ? { ...extra, itens: [...new Map([...b.itens, ...extra.itens].map(a => [a.chave, a])).values()] } : b);
        return { id, painel: { ...anterior.painel, blocos } };
      });
    }).catch(() => {
      if (!controle.signal.aborted) informar("Não foi possível carregar mais avisos. Tente novamente.");
    }).finally(() => { if (!controle.signal.aborted) carregar(undefined); });
    return () => controle.abort();
  }, [mais, id, busca, consulta, rodada]);

  useEffect(() => {
    const visivel = () => { if (document.visibilityState === "visible") recarregar(); };
    const intervalo = window.setInterval(visivel, 300000);
    document.addEventListener("visibilitychange", visivel);
    window.addEventListener("focus", visivel);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", visivel);
      window.removeEventListener("focus", visivel);
    };
  }, []);
  useEffect(() => {
    if (!painel) return;
    const virada = Date.parse(painel.amanha + "T00:00:00-03:00");
    const timer = setTimeout(recarregar, Math.max(1000, virada - Date.parse(painel.consultadoEm) + 500));
    return () => clearTimeout(timer);
  }, [painel]);
  return { painel, erro: resultado?.id === id ? resultado.erro : undefined, recarregar, carregar, carregando, erroPagina };
}

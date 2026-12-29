import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EVENTO_CONFIGURACAO_GASTOS, obterCoberturaModosFinanceiros, type AvisoConfiguracaoGastos, type CoberturaModosFinanceiros, type ModoFinanceiro } from "./novo-api";

type Estado = {
  usuario: string;
  modos: CoberturaModosFinanceiros["modosPorPropriedade"];
  modosHistoricos?: Record<number, ModoFinanceiro>;
  revisao: number;
  revisoesPorSitio: Record<number, number>;
  revisoesCatalogos: Record<number, number>;
  verificando: boolean;
  pendentes: number[];
  errosPorSitio: Record<number, string>;
  erro?: string;
};

const inicio = (usuario: string): Estado => ({ usuario, modos: undefined, revisao: 0, revisoesPorSitio: {}, revisoesCatalogos: {}, verificando: true, pendentes: [], errosPorSitio: {} });
const ERRO = "Não foi possível consultar o modo financeiro do sítio.";

export function useCoberturaFinanceira(usuario: string | null, tentativa: number, podeVerHistorico = false) {
  const [estado, setEstado] = useState<Estado | null>(null);
  useEffect(() => {
    if (!usuario) return;
    let controle: AbortController | null = null;
    const carregar = (aviso?: AvisoConfiguracaoGastos) => {
      controle?.abort();
      const pedido = new AbortController();
      controle = pedido;
      setEstado(anterior => {
        const atual = anterior?.usuario === usuario ? anterior : inicio(usuario);
        if (aviso && atual.modos) {
          const id = aviso.propriedadeId;
          // Uma notificação nunca concede acesso. Só a consulta confirma o modo.
          if (atual.modos[id] === aviso.modo) return { ...atual, revisoesCatalogos: { ...atual.revisoesCatalogos, [id]: (atual.revisoesCatalogos[id] ?? 0) + 1 } };
          if (atual.pendentes.includes(aviso.propriedadeId)) return atual;
          return { ...atual, pendentes: [...atual.pendentes, aviso.propriedadeId] };
        }
        return { ...atual, verificando: true, erro: undefined };
      });
      obterCoberturaModosFinanceiros(pedido.signal).then(dados => {
        if (pedido.signal.aborted) return;
        const modos = dados?.modosPorPropriedade;
        const modosHistoricos = podeVerHistorico ? dados?.modosHistoricos : undefined;
        if (!modos || [...Object.values(modos), ...Object.values(modosHistoricos ?? {})].some(modo => modo !== "CONTAS" && modo !== "GASTOS")
          || Object.keys(modosHistoricos ?? {}).some(id => modos[Number(id)])) throw new Error();
        setEstado(anterior => {
          const atual = anterior?.usuario === usuario ? anterior : inicio(usuario);
          const ids = new Set([atual.modos, modos, atual.modosHistoricos, modosHistoricos].flatMap(mapa => Object.keys(mapa ?? {}).map(Number)));
          const mudaram = [...ids].filter(id => atual.pendentes.includes(id) || (atual.modos &&
            (atual.modos[id] !== modos[id] || atual.modosHistoricos?.[id] !== modosHistoricos?.[id])));
          const revisao = mudaram.length ? atual.revisao + 1 : atual.revisao;
          const revisoesPorSitio = { ...atual.revisoesPorSitio };
          for (const id of mudaram) revisoesPorSitio[id] = revisao;
          return { ...atual, usuario, modos, modosHistoricos, revisao, revisoesPorSitio, verificando: false, erro: undefined, pendentes: [], errosPorSitio: {} };
        });
      }).catch(() => {
        if (pedido.signal.aborted) return;
        setEstado(anterior => {
          const atual = anterior?.usuario === usuario ? anterior : inicio(usuario);
          if (!aviso || atual.verificando) return { ...atual, verificando: false, erro: ERRO };
          // Cada pedido substitui o anterior e confere todos os sítios pendentes.
          const errosPorSitio = { ...atual.errosPorSitio, [aviso.propriedadeId]: ERRO };
          for (const id of atual.pendentes) errosPorSitio[id] = ERRO;
          return { ...atual, errosPorSitio };
        });
      }).finally(() => { if (controle === pedido) controle = null; });
    };
    const mudou = (evento: Event) => carregar((evento as CustomEvent<AvisoConfiguracaoGastos>).detail);
    const outraAba = (evento: StorageEvent) => {
      if (evento.key !== EVENTO_CONFIGURACAO_GASTOS) return;
      let aviso: AvisoConfiguracaoGastos | undefined;
      try {
        const dado = JSON.parse(evento.newValue ?? "null");
        if (Number.isSafeInteger(dado?.propriedadeId) && ["CONTAS", "GASTOS"].includes(dado?.modo)) aviso = dado;
      } catch { /* Notificações de versões anteriores exigem conferência completa. */ }
      carregar(aviso);
    };
    const voltou = () => {
      if (document.visibilityState !== "hidden" && !controle) carregar();
    };
    // pageshow também ocorre na primeira carga, quando fontes ou imagens acabam
    // de baixar. Só uma página restaurada do histórico precisa revalidar aqui.
    const restaurou = (e: PageTransitionEvent) => { if (e.persisted) voltou(); };
    const mudouSitio = () => carregar();
    carregar();
    window.addEventListener(EVENTO_CONFIGURACAO_GASTOS, mudou);
    window.addEventListener("storage", outraAba);
    window.addEventListener("terrano:propriedades-mudaram", mudouSitio);
    window.addEventListener("focus", voltou);
    window.addEventListener("pageshow", restaurou);
    document.addEventListener("visibilitychange", voltou);
    return () => {
      controle?.abort();
      window.removeEventListener(EVENTO_CONFIGURACAO_GASTOS, mudou);
      window.removeEventListener("storage", outraAba);
      window.removeEventListener("terrano:propriedades-mudaram", mudouSitio);
      window.removeEventListener("focus", voltou);
      window.removeEventListener("pageshow", restaurou);
      document.removeEventListener("visibilitychange", voltou);
    };
  }, [usuario, tentativa, podeVerHistorico]);

  if (!usuario) return null;
  return estado?.usuario === usuario ? estado : inicio(usuario);
}

export const PrivacidadeFinanceiraContexto = createContext<Estado | null>(null);
export const usePrivacidadeFinanceira = () => useContext(PrivacidadeFinanceiraContexto);
export type PrivacidadeFinanceira = ReturnType<typeof usePrivacidadeFinanceira>;

export function modoFinanceiroVigente(privacidade: PrivacidadeFinanceira, sitio: number | null, modoAnterior?: ModoFinanceiro) {
  if (!privacidade) return modoAnterior;
  if (privacidade.erro || privacidade.verificando || sitio == null || privacidade.pendentes.includes(sitio)) return undefined;
  return privacidade.modos?.[sitio];
}

export function revisaoFinanceira(privacidade: PrivacidadeFinanceira, sitio?: number | null) {
  return (sitio != null ? privacidade?.revisoesPorSitio[sitio] : privacidade?.revisao) ?? 0;
}

export function erroPrivacidadeFinanceira(privacidade: PrivacidadeFinanceira, sitio?: number | null) {
  return privacidade?.erro ?? (sitio == null ? undefined : privacidade?.errosPorSitio[sitio]);
}

export function contasVisiveis<T extends { propriedadeId?: number | null }>(contas: T[], privacidade: PrivacidadeFinanceira, sitio: number | null, revisaoDaConsulta: number) {
  if (!privacidade) return contas;
  return contas.filter(conta => {
    const id = conta.propriedadeId ?? sitio;
    return modoFinanceiroVigente(privacidade, id) === "CONTAS" && revisaoFinanceira(privacidade, id) <= revisaoDaConsulta;
  });
}

export function vinculoBancarioVigente(privacidade: PrivacidadeFinanceira, sitioDaTransacao: number | null, sitioDaConta: number | null, revisaoDaConsulta: number) {
  return !privacidade || [sitioDaTransacao, sitioDaConta].every(sitio =>
    modoFinanceiroVigente(privacidade, sitio) === "CONTAS" && revisaoFinanceira(privacidade, sitio) <= revisaoDaConsulta,
  );
}

export function conferindoModoRelatorio(privacidade: PrivacidadeFinanceira, sitio: number) {
  return !!privacidade && !erroPrivacidadeFinanceira(privacidade, sitio) && (privacidade.verificando || privacidade.pendentes.includes(sitio));
}

export function modoFinanceiroRelatorio(privacidade: PrivacidadeFinanceira, sitio: number) {
  if (!privacidade || erroPrivacidadeFinanceira(privacidade, sitio) || conferindoModoRelatorio(privacidade, sitio)) return undefined;
  return privacidade.modos?.[sitio] ?? privacidade.modosHistoricos?.[sitio];
}

export function useVerificadorDownloadFinanceiro(podeExportar = true) {
  const estado = usePrivacidadeFinanceira();
  const atual = useRef(estado);
  const autorizacao = useRef<symbol | null>(null);
  useLayoutEffect(() => { atual.current = estado; }, [estado]);
  // Revogar a exportação ou sair da tela invalida inclusive um PDF já em trânsito.
  useLayoutEffect(() => {
    autorizacao.current = podeExportar ? Symbol() : null;
    return () => { autorizacao.current = null; };
  }, [podeExportar, estado?.usuario]);
  return (sitio: number) => {
    const anterior = atual.current;
    const permissao = autorizacao.current;
    const modo = modoFinanceiroRelatorio(anterior, sitio);
    const revisao = revisaoFinanceira(anterior, sitio);
    return () => {
      if (!permissao || permissao !== autorizacao.current) return false;
      if (!anterior) return true;
      return modo != null && modo === modoFinanceiroRelatorio(atual.current, sitio) && revisao === revisaoFinanceira(atual.current, sitio);
    };
  };
}

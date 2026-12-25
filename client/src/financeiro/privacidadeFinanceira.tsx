import { createContext, useContext, useEffect, useRef, useState } from "react";
import { EVENTO_CONFIGURACAO_GASTOS, obterCoberturaModosFinanceiros, type AvisoConfiguracaoGastos, type CoberturaModosFinanceiros, type ModoFinanceiro } from "./novo-api";

type Estado = {
  usuario: string;
  modos: CoberturaModosFinanceiros["modosPorPropriedade"];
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

export function useCoberturaFinanceira(usuario: string | null, tentativa: number) {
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
        if (!modos || Object.values(modos).some(modo => modo !== "CONTAS" && modo !== "GASTOS")) throw new Error();
        setEstado(anterior => {
          const atual = anterior?.usuario === usuario ? anterior : inicio(usuario);
          const ids = new Set([...Object.keys(atual.modos ?? {}), ...Object.keys(modos)].map(Number));
          const mudaram = [...ids].filter(id => (atual.modos && atual.modos[id] !== modos[id]) || atual.pendentes.includes(id));
          const revisao = mudaram.length ? atual.revisao + 1 : atual.revisao;
          const revisoesPorSitio = { ...atual.revisoesPorSitio };
          for (const id of mudaram) revisoesPorSitio[id] = revisao;
          return { ...atual, usuario, modos, revisao, revisoesPorSitio, verificando: false, erro: undefined, pendentes: [], errosPorSitio: {} };
        });
      }).catch(() => {
        if (pedido.signal.aborted) return;
        setEstado(anterior => {
          const atual = anterior?.usuario === usuario ? anterior : inicio(usuario);
          if (!aviso || atual.verificando) return { ...atual, verificando: false, erro: ERRO };
          return { ...atual, errosPorSitio: { ...atual.errosPorSitio, [aviso.propriedadeId]: ERRO } };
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
  }, [usuario, tentativa]);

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

export function useVerificadorDownloadFinanceiro() {
  const estado = usePrivacidadeFinanceira();
  const atual = useRef(estado);
  atual.current = estado;
  return (sitio: number) => {
    const anterior = atual.current;
    const modo = modoFinanceiroVigente(anterior, sitio);
    const revisao = revisaoFinanceira(anterior, sitio);
    return () => !anterior || (modo != null && modo === modoFinanceiroVigente(atual.current, sitio)
      && revisao === revisaoFinanceira(atual.current, sitio) && anterior.usuario === atual.current?.usuario);
  };
}

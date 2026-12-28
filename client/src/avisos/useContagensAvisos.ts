import { useLayoutEffect, useState } from "react";
import type { Tab } from "../components/Shell";
import { eixoAvisos, type EixoAvisos } from "./navegacao";

type Contagens = Partial<Record<EixoAvisos, number | null>>;

/** A própria consulta publica os totais autorizados. O menu não consulta nem mantém cache. */
export function useContagensAvisos(atual: Tab) {
  const [totais, setTotais] = useState<Contagens | null>(null);
  const ativo = !!eixoAvisos(atual);
  useLayoutEffect(() => {
    if (!ativo) {
      setTotais(null);
      return;
    }
    const receber = (evento: Event) => setTotais((evento as CustomEvent<Contagens | null>).detail);
    window.addEventListener("avisos:contagens", receber);
    return () => window.removeEventListener("avisos:contagens", receber);
  }, [ativo]);
  return (tab: Tab) => {
    const eixo = eixoAvisos(tab);
    return ativo && eixo ? totais?.[eixo] ?? undefined : undefined;
  };
}

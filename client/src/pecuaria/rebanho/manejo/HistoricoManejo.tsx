import { createContext, useLayoutEffect, useRef, type ReactNode } from "react";

export type GuardaPlanilha = { current: ((evento: PopStateEvent) => void) | null };
export const HistoricoManejo = createContext<GuardaPlanilha | undefined>(undefined);

// Registre a captura antes dos listeners que podem trocar a página e desmontar a grade.
export function ProtecaoHistoricoManejo({ children }: { children: ReactNode }) {
  const guarda = useRef<GuardaPlanilha["current"]>(null);
  useLayoutEffect(() => {
    const proteger = (evento: PopStateEvent) => guarda.current?.(evento);
    window.addEventListener("popstate", proteger, true);
    return () => window.removeEventListener("popstate", proteger, true);
  }, []);
  return <HistoricoManejo.Provider value={guarda}>{children}</HistoricoManejo.Provider>;
}

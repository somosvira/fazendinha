import { useEffect, useRef, useState } from "react";
import type { FiltrosAlertas } from "./api";

/** Lista e participantes compartilham a mesma busca. A digitação invalida o
 * pedido imediatamente, mesmo se o transporte não respeitar o cancelamento. */
export function useConsultaCuidados<T>(
  filtros: FiltrosAlertas,
  revisao: number,
  consultar: (filtros: FiltrosAlertas, signal: AbortSignal) => Promise<T>,
) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ultimaBusca = useRef(filtros.busca);

  useEffect(() => {
    const controle = new AbortController();
    const { signal } = controle;
    const digitando = filtros.busca && filtros.busca !== ultimaBusca.current;
    ultimaBusca.current = filtros.busca;
    setDados(null);
    setErro(null);

    const carregar = () => {
      consultar(filtros, signal).then(resultado => {
        if (!signal.aborted) setDados(resultado);
      }).catch(falha => {
        if (!signal.aborted) setErro(falha instanceof Error ? falha.message : "Falha ao consultar alertas.");
      });
    };
    const espera = digitando ? window.setTimeout(carregar, 250) : undefined;
    if (!digitando) carregar();
    return () => {
      window.clearTimeout(espera);
      controle.abort();
    };
  }, [filtros, revisao, consultar]);

  return { dados, erro, carregando: !dados && !erro };
}

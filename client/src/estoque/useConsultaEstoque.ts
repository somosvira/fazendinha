import { useCallback, useEffect, useRef, useState } from "react";
import { acessoNegado, chaveConsulta, consultarComCache, lerConsulta } from "./cacheConsulta";

function leitura<T>(chave: string, vazio: T) {
  const guardado = lerConsulta<T>(chave);
  return { chave, data: guardado ?? vazio, loading: guardado === undefined, erro: null as string | null };
}

/** Saldos e histórico atualizam em segundo plano. Os dados de outro recorte
 * saem da tela já na renderização em que o filtro, sítio ou acesso muda. */
export function useConsultaEstoque<F, T>(tipo: string, filtros: F, consultar: (filtros: F) => Promise<T>, vazio: T, habilitada = true) {
  const chave = chaveConsulta(tipo, filtros);
  const [estado, setEstado] = useState(() => leitura(chave, vazio));
  const sequencia = useRef(0);
  const recarregar = useCallback(() => {
    const pedido = ++sequencia.current;
    const inicial = leitura(chave, vazio);
    setEstado(anterior => inicial.loading && anterior.chave === chave ? { ...inicial, data: anterior.data } : inicial);
    consultarComCache(chave, consultar(filtros)).then(data => {
      if (pedido === sequencia.current) setEstado({ chave, data, loading: false, erro: null });
    }).catch((e: unknown) => {
      if (pedido !== sequencia.current) return;
      // Uma falha na recarga não deve remover os campos da conferência em curso.
      setEstado(anterior => ({
        chave, data: anterior.chave === chave && !acessoNegado(e) ? anterior.data : vazio,
        loading: false, erro: e instanceof Error ? e.message : String(e),
      }));
    });
    // A chave já inclui os filtros, reconstruídos pelo chamador em cada renderização.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, consultar, vazio]);
  useEffect(() => {
    if (!habilitada) return;
    recarregar();
    return () => { sequencia.current++; };
  }, [habilitada, recarregar]);
  const { data, loading, erro } = estado.chave === chave ? estado : leitura(chave, vazio);
  return { data, loading, erro, recarregar };
}

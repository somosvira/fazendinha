import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { listarColunas, type ConfiguracaoColunasDTO } from "./api";

type ContextoColunas = {
  /** A leitura terminou (com ou sem sucesso): só então a escolha pode ser editada. */
  carregado: boolean;
  porTabela: ReadonlyMap<string, ConfiguracaoColunasDTO>;
  gravar: (configuracao: ConfiguracaoColunasDTO) => void;
  remover: (tabela: string) => void;
};

const Contexto = createContext<ContextoColunas | null>(null);

/** Carrega uma vez as colunas escolhidas pela fazenda. Sem resposta, as telas seguem o padrão. */
export function ColunasProvider({ children }: { children: ReactNode }) {
  const [porTabela, setPorTabela] = useState<ReadonlyMap<string, ConfiguracaoColunasDTO>>(new Map());
  const [carregado, setCarregado] = useState(false);
  useEffect(() => {
    const controle = new AbortController();
    listarColunas(controle.signal)
      .then(lista => { if (!controle.signal.aborted && Array.isArray(lista)) setPorTabela(new Map(lista.map(item => [item.tabela, item]))); })
      .catch(() => { /* Falha de leitura: as tabelas continuam no padrão. */ })
      .finally(() => { if (!controle.signal.aborted) setCarregado(true); });
    return () => controle.abort();
  }, []);
  const gravar = useCallback((configuracao: ConfiguracaoColunasDTO) => setPorTabela(atual => new Map(atual).set(configuracao.tabela, configuracao)), []);
  const remover = useCallback((tabela: string) => setPorTabela(atual => { const novo = new Map(atual); novo.delete(tabela); return novo; }), []);
  const valor = useMemo(() => ({ carregado, porTabela, gravar, remover }), [carregado, porTabela, gravar, remover]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export const useContextoColunas = () => useContext(Contexto);

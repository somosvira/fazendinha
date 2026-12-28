import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { listarColunas, type ConfiguracaoColunasDTO } from "./api";

type ContextoColunas = {
  solicitar: () => void;
  recarregar: () => void;
  falhou: boolean;
  /** Só uma leitura bem-sucedida autoriza editar a escolha da fazenda. */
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
  const [falhou, setFalhou] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const solicitar = useCallback(() => setRevisao(v => v || 1), []);
  const recarregar = useCallback(() => setRevisao(v => v + 1), []);
  useEffect(() => {
    if (!revisao) return;
    setFalhou(false);
    setCarregado(false);
    const controle = new AbortController();
    listarColunas(controle.signal)
      .then(lista => {
        if (controle.signal.aborted) return;
        if (!Array.isArray(lista)) throw new Error("Resposta de colunas inválida.");
        setPorTabela(new Map(lista.map(item => [item.tabela, item])));
        setCarregado(true);
      })
      .catch(() => { if (!controle.signal.aborted) setFalhou(true); });
    return () => controle.abort();
  }, [revisao]);
  const gravar = useCallback((configuracao: ConfiguracaoColunasDTO) => setPorTabela(atual => new Map(atual).set(configuracao.tabela, configuracao)), []);
  const remover = useCallback((tabela: string) => setPorTabela(atual => { const novo = new Map(atual); novo.delete(tabela); return novo; }), []);
  const valor = useMemo(() => ({ carregado, porTabela, gravar, remover, falhou, solicitar, recarregar }), [carregado, porTabela, gravar, remover, falhou, solicitar, recarregar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** Só as tabelas com colunas configuráveis precisam desta leitura. */
export function useContextoColunas(ativo = true) {
  const contexto = useContext(Contexto);
  const solicitar = ativo ? contexto?.solicitar : undefined;
  useEffect(() => { solicitar?.(); }, [solicitar]);
  return contexto;
}

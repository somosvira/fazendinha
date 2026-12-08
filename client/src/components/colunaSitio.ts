import { usePropriedadesConhecidas } from "../api/propriedadesConhecidas";
import { getPropriedadeAtiva } from "../propriedadeScope";

/**
 * Em Todos os sítios (com 2+ sítios ativos), listas que somam sítios mostram de qual sítio
 * é cada linha. Com um sítio escolhido, a coluna sairia repetida e fica de fora.
 */
export function useColunaSitio() {
  const lista = usePropriedadesConhecidas();
  const mostrar = getPropriedadeAtiva() == null && lista.filter((p) => p.ativo).length >= 2;
  const nome = (id: number | null | undefined) => (id == null ? "—" : lista.find((p) => p.id === id)?.nome ?? `Sítio ${id}`);
  return { mostrar, nome };
}

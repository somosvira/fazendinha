// Última lista de sítios ativos já carregada (pelo seletor ou por qualquer tela). Telas que só
// precisam do nome de um sítio leem daqui, sem disparar outra requisição.
import { useEffect, useState } from "react";

type SitioConhecido = { id: number; nome: string; ativo: boolean; principal: boolean };
const EVENTO_CACHE = "terrano:propriedades-cache";
let _cache: SitioConhecido[] = [];

export function guardarPropriedadesConhecidas(lista: SitioConhecido[]): void {
  _cache = lista;
  window.dispatchEvent(new Event(EVENTO_CACHE));
}

/** Sítios já conhecidos pela aplicação; atualiza quando o seletor recarrega a lista. */
export function usePropriedadesConhecidas(): SitioConhecido[] {
  const [lista, setLista] = useState(_cache);
  useEffect(() => {
    const ouvir = () => setLista(_cache);
    ouvir();
    window.addEventListener(EVENTO_CACHE, ouvir);
    return () => window.removeEventListener(EVENTO_CACHE, ouvir);
  }, []);
  return lista;
}

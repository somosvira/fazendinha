// Última lista de sítios ativos já carregada (pelo seletor ou por qualquer tela). Telas que só
// precisam do nome de um sítio leem daqui, sem disparar outra requisição.
import { useSyncExternalStore } from "react";
import { getToken } from "../lib/auth";

type SitioConhecido = { id: number; nome: string; ativo: boolean; principal: boolean };
const EVENTO_CACHE = "terrano:propriedades-cache";
const vazia: SitioConhecido[] = [];
let ultima: { token: string | null; lista: SitioConhecido[] } | undefined;

export function guardarPropriedadesConhecidas(lista: SitioConhecido[]): void {
  ultima = { token: getToken(), lista };
  window.dispatchEvent(new Event(EVENTO_CACHE));
}

function observar(ouvir: () => void) {
  window.addEventListener(EVENTO_CACHE, ouvir);
  window.addEventListener("storage", ouvir);
  return () => {
    window.removeEventListener(EVENTO_CACHE, ouvir);
    window.removeEventListener("storage", ouvir);
  };
}

// Não mostre nomes da sessão anterior durante a abertura da nova conta.
function atuais() {
  return ultima && ultima.token === getToken() ? ultima.lista : vazia;
}

/** Sítios já conhecidos pela aplicação. O seletor atualiza a lista. */
export function usePropriedadesConhecidas(): SitioConhecido[] {
  return useSyncExternalStore(observar, atuais, () => vazia);
}

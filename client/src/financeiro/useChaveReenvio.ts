import { useRef } from "react";

export type TentativaReenvio = { assinatura: string; chave: string };

/** Compare o corpo normalizado no momento de enviar. Um evento do controle
 * (inclusive do select oculto) não implica uma nova intenção de gravação. */
export function identificarTentativa(dados: object, anterior?: TentativaReenvio | null): TentativaReenvio {
  const assinatura = JSON.stringify(dados);
  return anterior?.assinatura === assinatura ? anterior : { assinatura, chave: crypto.randomUUID() };
}

export function useChaveReenvio() {
  const tentativa = useRef<TentativaReenvio | null>(null);
  function chavePara(dados: object) {
    tentativa.current = identificarTentativa(dados, tentativa.current);
    return tentativa.current.chave;
  }
  function concluir() { tentativa.current = null; }
  return { chavePara, concluir };
}

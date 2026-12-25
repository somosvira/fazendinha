import { useCallback, useEffect, useRef, useState } from "react";
import { obterReproducao, type PainelReprodutivo } from "./api";

/** Os formulários ficam montados durante uma atualização bem-sucedida.
 * Uma falha invalida os comandos baseados no estado clínico anterior. */
export function usePainelAnimal(animalId: string, propriedadeId: number | null | undefined, revisao: number) {
  const geracao = useRef(0);
  const [painel, setPainel] = useState<PainelReprodutivo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const carregar = useCallback(async () => {
    const pedido = ++geracao.current;
    setErro(null);
    setCarregando(true);
    try {
      const dados = await obterReproducao(animalId, propriedadeId ?? undefined);
      if (pedido === geracao.current) setPainel(dados);
    } catch (e) {
      if (pedido !== geracao.current) return;
      setPainel(null);
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      if (pedido === geracao.current) setCarregando(false);
    }
  }, [animalId, propriedadeId]);
  useEffect(() => {
    void carregar();
    return () => { geracao.current++; };
  }, [carregar, revisao]);
  return { painel, carregando, erro, carregar };
}

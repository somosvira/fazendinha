import { useEffect, useState } from "react";
import { obterConfiguracaoEstoque, type ConfiguracaoEstoqueDTO } from "./api";

export function useConfiguracaoEstoque(habilitada = true) {
  const [dados, setDados] = useState<ConfiguracaoEstoqueDTO | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(habilitada);
  const [revisao, setRevisao] = useState(0);

  useEffect(() => {
    if (!habilitada) return;
    const controle = new AbortController();
    setCarregando(true);
    setErro(null);
    obterConfiguracaoEstoque(controle.signal).then(dados => {
      if (!controle.signal.aborted) setDados(dados);
    }).catch(falha => {
      if (!controle.signal.aborted) setErro(falha instanceof Error ? falha.message : String(falha));
    }).finally(() => {
      if (!controle.signal.aborted) setCarregando(false);
    });
    return () => controle.abort();
  }, [habilitada, revisao]);

  return { dados, setDados, erro, carregando, recarregar: () => { setCarregando(true); setRevisao(r => r + 1); } };
}

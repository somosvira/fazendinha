import { useEffect, useState } from "react";
import { obterConfiguracaoEstoque, type ConfiguracaoEstoqueDTO } from "./api";
import { acessoNegado, chaveConsulta, consultarComCache, lerConsulta } from "./cacheConsulta";

export function useConfiguracaoEstoque(habilitada = true, { exigirAtual = false } = {}) {
  const [dados, setDados] = useState<ConfiguracaoEstoqueDTO | null>(() => exigirAtual ? null : lerConsulta<ConfiguracaoEstoqueDTO>(chaveConsulta("configuracao")) ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(habilitada && !dados);
  const [revisao, setRevisao] = useState(0);

  useEffect(() => {
    if (!habilitada) return;
    const controle = new AbortController();
    const chave = chaveConsulta("configuracao");
    const guardada = exigirAtual ? null : lerConsulta<ConfiguracaoEstoqueDTO>(chave);
    if (guardada || exigirAtual) setDados(guardada ?? null);
    setCarregando(!guardada);
    setErro(null);
    consultarComCache(chave, obterConfiguracaoEstoque(controle.signal)).then(dados => {
      if (!controle.signal.aborted) setDados(dados);
    }).catch(falha => {
      if (controle.signal.aborted) return;
      if (acessoNegado(falha)) setDados(null);
      setErro(falha instanceof Error ? falha.message : String(falha));
    }).finally(() => {
      if (!controle.signal.aborted) setCarregando(false);
    });
    return () => controle.abort();
  }, [habilitada, revisao, exigirAtual]);

  return { dados, setDados, erro, carregando, recarregar: () => { setCarregando(true); setRevisao(r => r + 1); } };
}

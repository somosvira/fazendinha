import { useEffect, useState } from "react";
import { FormOperacao } from "../financeiro/FormOperacao";
import { ErrorBox, PaginaCarregando, PaginaFinanceira } from "../financeiro/financeiro-ui";
import { obterConfiguracoesFinanceiras, type ConfiguracoesFinanceiras } from "../financeiro/novo-api";
import { navegarPara } from "../router";

/**
 * "Ajustar quantidade" dentro do Estoque: o mesmo formulário de operação do Financeiro
 * (mesma regra, mesmo registro como Operação), sem trocar de página.
 */
export function AjusteOperacaoEstoque({ produtoId, retorno }: { produtoId?: string; retorno: string }) {
  const [config, setConfig] = useState<ConfiguracoesFinanceiras | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    const controle = new AbortController();
    obterConfiguracoesFinanceiras(undefined, controle.signal, "cadastro")
      .then(setConfig)
      .catch(falha => { if (!controle.signal.aborted) setErro(falha instanceof Error ? falha.message : String(falha)); });
    return () => controle.abort();
  }, []);
  if (erro) return <PaginaFinanceira><ErrorBox erro={erro} /></PaginaFinanceira>;
  if (!config) return <PaginaCarregando label="Carregando o ajuste de quantidade" />;
  return <FormOperacao key={`ajuste-${produtoId ?? ""}`} config={config} tipoInicial="AJUSTE_ESTOQUE" produtoInicial={produtoId}
    retornoEstoque={retorno} onSalvo={() => navegarPara(retorno)} />;
}

import { lerRespostaJson } from "../../../lib/respostaJson";
// Pessoas da fazenda que podem ser responsáveis por um procedimento (#404). Módulo próprio para o campo
// funcionar em qualquer tela da Pecuária sem depender do cliente completo da API do Rebanho.
import { comPropriedade } from "../../../propriedadeScope";

export type PessoaResponsavel = { id: number; nome: string };

export async function listarResponsaveis(): Promise<{ itens: PessoaResponsavel[] }> {
  const resposta = await fetch("/api/pecuaria/rebanho/responsaveis", { headers: comPropriedade({}) });
  const corpo = await lerRespostaJson(resposta);
  if (!resposta.ok) throw new Error(corpo.error ?? `Erro HTTP ${resposta.status}`);
  return corpo as { itens: PessoaResponsavel[] };
}

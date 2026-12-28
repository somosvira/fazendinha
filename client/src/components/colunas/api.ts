import { comAuth } from "../../lib/auth";
import { ApiError } from "../../financeiro/novo-api";

export type ConfiguracaoColunasDTO = { tabela: string; colunas: string[]; alteradoPorNome: string; alteradoEm: string };

// A escolha vale para a fazenda inteira: sem cabeçalho de sítio.
async function req<T>(caminho: string, init?: RequestInit): Promise<T> {
  const headers = comAuth(init?.body ? { "content-type": "application/json" } : {});
  const resposta = await fetch(`/api${caminho}`, { ...init, headers });
  if (!resposta.ok) {
    const corpo: { error?: unknown } | null = await resposta.json().catch(() => null);
    const mensagem = typeof corpo?.error === "string" ? corpo.error : "Não foi possível salvar as colunas. Tente de novo.";
    throw new ApiError(mensagem, resposta.status);
  }
  return (resposta.status === 204 ? undefined : await resposta.json()) as T;
}

export const listarColunas = (signal?: AbortSignal) => req<ConfiguracaoColunasDTO[]>("/colunas", { signal });
export const salvarColunas = (tabela: string, colunas: string[]) =>
  req<ConfiguracaoColunasDTO>(`/colunas/${encodeURIComponent(tabela)}`, { method: "PUT", body: JSON.stringify({ colunas }) });
export const restaurarColunas = (tabela: string) => req<void>(`/colunas/${encodeURIComponent(tabela)}`, { method: "DELETE" });

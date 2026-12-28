import { lerRespostaJson } from "../../../lib/respostaJson";
import { comPropriedade } from "../../../propriedadeScope";
import { RebanhoApiError } from "../api";
import type {
  ConfiguracaoInput,
  ConfiguracaoOrdenha,
  FolhaLeite,
  SalvarFolhaInput,
} from "./types";
async function req<T>(
  path: string,
  propriedadeId: number | null,
  body?: unknown,
): Promise<T> {
  const resposta = await fetch(`/api/pecuaria/rebanho/leite${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...comPropriedade(body ? { "content-type": "application/json" } : {}),
      ...(propriedadeId ? { "X-Propriedade-Id": String(propriedadeId) } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const dados = await lerRespostaJson(resposta, body ? "POST" : "GET");
  if (!resposta.ok)
    throw new RebanhoApiError(
      dados.error ?? `Erro HTTP ${resposta.status}`,
      resposta.status,
      dados.code,
      dados.campo,
    );
  return dados as T;
}
export const obterFolha = (data: string, propriedadeId: number | null) =>
  req<FolhaLeite>(
    `/folha?dataOperacional=${encodeURIComponent(data)}`,
    propriedadeId,
  );
export const salvarFolha = (input: SalvarFolhaInput) =>
  req<FolhaLeite>("/folha", input.propriedadeId, input);
export const obterConfiguracao = (data: string, propriedadeId: number | null) =>
  req<{ vigente: ConfiguracaoOrdenha; historico: ConfiguracaoOrdenha[] }>(
    `/configuracoes?data=${encodeURIComponent(data)}`,
    propriedadeId,
  );
export const salvarConfiguracao = (input: ConfiguracaoInput) =>
  req<ConfiguracaoOrdenha>("/configuracoes", input.propriedadeId, input);
export const obterCandidatos = (
  data: string,
  busca: string,
  pagina: number,
  propriedadeId: number,
) =>
  req<import("./types").CandidatosLeite>(
    `/candidatos?${new URLSearchParams({ dataOperacional: data, busca, pagina: String(pagina) })}`,
    propriedadeId,
  );

export const obterAvisosAplicacoes = (data: string, propriedadeId: number | null) =>
  req<{ id: string; brinco: string; nome: string | null }[]>(
    `/avisos-aplicacoes?dataOperacional=${encodeURIComponent(data)}`,
    propriedadeId,
  );

export type TotalDeclarado = {
  data: string; propriedadeId: number; versao: number;
  litros: number | null; litrosBezerreiro: number | null; referencia: string | null;
  plantel: { vacasLactantes: number; mediaPorLactante: number | null; emRevisao: boolean; horarioEstimado: boolean };
};
export const obterTotalDiario = (sitio: number, data: string) =>
  req<TotalDeclarado>(`/total-diario?dataOperacional=${encodeURIComponent(data)}`, sitio);
export const salvarTotalDiario = (dados: {
  chave: string; propriedadeId: number; data: string; litros: number; litrosBezerreiro: number | null;
  referencia: string | null; versaoEsperada: number; motivo?: string;
}) => req<TotalDeclarado>("/total-diario", dados.propriedadeId, dados);

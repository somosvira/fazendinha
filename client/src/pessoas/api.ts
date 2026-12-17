import { requisicaoComSitio, type ParceiroInput } from "../financeiro/novo-api";
import type { ResultadoPaginado, UnidadeRemuneracao } from "../financeiro/folha/api";

export type Remuneracao = { id: string; inicio: string; fim: string | null; valor: string; unidade: UnidadeRemuneracao };
export type RecorrenciaVinculo = { habilitada: boolean; valorLiquido: string | null; vigencia: string };
export type ParticipacaoFolha = "NA_FOLHA" | "FORA_DA_FOLHA";
export type Vinculo = {
  id: string;
  propriedadeId: number;
  propriedadeNome: string;
  funcao: string | null;
  admissao: string;
  saida: string | null;
  remuneracoes: Remuneracao[] | null;
  recorrenciaFolha?: RecorrenciaVinculo | null;
  recorrenciaFolhaAtual?: RecorrenciaVinculo | null;
};
export type CadastroPessoa = Omit<ParceiroInput, "nome" | "papeis" | "tipo">;
export type Funcionario = { cadastro?: CadastroPessoa | null; id: string; nome: string; parceiroId: string | null; vinculos: Vinculo[] };
export type SituacaoPessoas = "ATIVOS" | "TODOS" | "SAIDOS";
export type VinculoInput = { funcao?: string | null; admissao: string; saida?: string | null; valor?: string; unidade?: UnidadeRemuneracao; chave: string };
type CriarFuncionario = VinculoInput & { nome: string; parceiroId?: string; cadastro?: CadastroPessoa };

export type DecisaoImportacao = "CRIAR" | "VINCULAR" | "IGNORAR";
export type SugestaoImportacao = {
  funcionarioId?: string | null;
  parceiroId?: string | null;
  nome: string;
  vinculoId?: string | null;
  admissao?: string | null;
  valor?: string | null;
};
export type LinhaImportacao = {
  id: string;
  token: string;
  aba: string;
  linha: number;
  nome: string;
  admissao: string | null;
  valor: string | null;
  erros: string[];
  avisos?: string[];
  podeCriar: boolean;
  sugestoes: SugestaoImportacao[];
  decisaoSugerida: DecisaoImportacao | null;
};
export type ConfirmacaoLinha = Pick<LinhaImportacao, "id" | "token" | "aba" | "linha" | "nome" | "admissao" | "valor"> & {
  decisao: DecisaoImportacao;
  funcionarioId?: string;
  parceiroId?: string;
};
export type PreviaImportacao = { linhas: LinhaImportacao[]; ignoradas: number };
export type ResultadoImportacao = { criados: number; vinculados: number; ignorados: number };

const base = "/pessoas";
const pessoa = (id: string) => `${base}/${encodeURIComponent(id)}`;
const vinculo = (id: string, vinculoId: string) => `${pessoa(id)}/vinculos/${encodeURIComponent(vinculoId)}`;

export const listarPessoas = (sitio: number | null, busca: string, situacao: SituacaoPessoas, pagina: number, participacao?: ParticipacaoFolha, signal?: AbortSignal) =>
  requisicaoComSitio<ResultadoPaginado<Funcionario> & { podeVerSalarios: boolean; podeLancar: boolean }>(
    `${base}?${new URLSearchParams({ q: busca, situacao, pagina: String(pagina), ...(participacao ? { participacao } : {}) })}`, { signal }, sitio,
  );

export const obterPessoa = (sitio: number | null, id: string, signal?: AbortSignal) =>
  requisicaoComSitio<Funcionario>(pessoa(id), { signal }, sitio);

export const criarPessoa = (sitio: number, dados: CriarFuncionario) =>
  requisicaoComSitio<Funcionario>(base, { method: "POST", body: JSON.stringify(dados) }, sitio);

export const adicionarVinculo = (sitio: number, id: string, dados: VinculoInput) =>
  requisicaoComSitio<Funcionario>(`${pessoa(id)}/vinculos`, { method: "POST", body: JSON.stringify(dados) }, sitio);

type CamposEditaveisVinculo = Partial<Pick<Vinculo, "funcao" | "saida">>;
export const atualizarVinculo = (sitio: number, id: string, vinculoId: string, dados: CamposEditaveisVinculo & { anterior: CamposEditaveisVinculo }) =>
  requisicaoComSitio<Funcionario>(vinculo(id, vinculoId), { method: "PATCH", body: JSON.stringify(dados) }, sitio);

export const registrarRemuneracao = (sitio: number, id: string, vinculoId: string, dados: { inicio: string; valor: string; unidade: UnidadeRemuneracao; chave: string }) =>
  requisicaoComSitio<Funcionario>(`${vinculo(id, vinculoId)}/remuneracoes`, { method: "POST", body: JSON.stringify(dados) }, sitio);

export const buscarParceirosPessoas = (sitio: number, busca: string, signal?: AbortSignal) =>
  requisicaoComSitio<{ id: string; nome: string }[]>(`${base}/parceiros?${new URLSearchParams({ q: busca })}`, { signal }, sitio);

export function preverImportacaoPessoas(sitio: number, arquivo: File) {
  const form = new FormData();
  form.append("arquivo", arquivo);
  return requisicaoComSitio<PreviaImportacao>(`${base}/importacao/previa`, { method: "POST", body: form }, sitio);
}

export const confirmarImportacaoPessoas = (sitio: number, chave: string, linhas: ConfirmacaoLinha[]) =>
  requisicaoComSitio<ResultadoImportacao>(`${base}/importacao/confirmacao`, { method: "POST", body: JSON.stringify({ chave, linhas }) }, sitio);

export const registrarRecorrenciaVinculo = (sitio: number, id: string, vinculoId: string, dados: { habilitada: boolean; valorLiquido?: string; vigencia: string }) =>
  requisicaoComSitio<RecorrenciaVinculo>(`${vinculo(id, vinculoId)}/recorrencia-folha`, { method: "POST", body: JSON.stringify(dados) }, sitio);

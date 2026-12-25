import { lerRespostaJson } from "../../../lib/respostaJson";
import type { ConfirmacaoImpacto } from "./impactos-api";
import type { ResumoCustos } from "../custos/api";
import { comPropriedade } from "../../../propriedadeScope";

type EstadoCarencia = { estado: "NENHUMA" | "NAO_APLICAVEL" | "NAO_INFORMADO" } | { estado: "CONHECIDO"; ate: string; precisaoAproximada: boolean; prazoZero?: boolean };
export type CarenciaAnimal = { leite: EstadoCarencia; carne: EstadoCarencia; revisaoLeitePendente?: boolean; revisaoAdministracaoPendente?: boolean };
export type AplicacaoSanitaria = {
  animal?: { id: string; brinco: string; nome: string | null }; produtoId?: string | null;
  produto?: { id: string; nome: string; unidade: string } | null;
  id: string; animalId: string; propriedadeId?: number | null; data: string; aplicadaEm: string | null; finalidade: "TRATAMENTO" | "VACINA" | "VERMIFUGO" | null;
  nomeProdutoAplicado: string; dose: string; unidadeDose: string | null; origemInsumo: string;
  resumoCusto?: ResumoCustos | null;
  ocorrencia?: { id: string; doencaNomeSnapshot: string | null } | null;
  tarefa?: { execucaoId: string } | null;
  consumoMantido?: boolean;
  consumoOriginalId?: string | null;
  administracaoMantida?: boolean | null;
  operacaoServicoId: string | null; status: "VALIDO" | "ANULADO";
  loteNome?: string | null; partidaCodigoSnapshot: string | null; partidaValidadeSnapshot: string | null; justificativaSemOrigem: string | null;
  tipoAplicacaoNomeSnapshot: string | null; responsavel: string | null;
  estadoCarenciaLeite: EstadoPrazo; estadoCarenciaCarne: EstadoPrazo;
  carenciaLeiteHoras: number | null; carenciaCarneHoras: number | null; justificativaCarenciaCarne: string | null;
};
export type ServicoSanitario = { id: string; numero: number; data: string; descricao: string | null; propriedadeId?: number | null; propriedade?: { id: number; nome: string } | null; valorTotal?: string; parceiro: { nome: string } | null };

export class SanidadeApiError extends Error {
  constructor(message: string, public readonly code?: string, public readonly campo?: string, public readonly produtoExistente?: { id: string; nome: string }, public readonly status?: number) {
    super(message);
    this.name = "SanidadeApiError";
  }
}

export async function reqSanidade<T>(caminho: string, init?: RequestInit, propriedadeId?: number): Promise<T> {
  const resposta = await fetch(`/api/pecuaria/rebanho/sanidade${caminho}`, {
    ...init, headers: { ...comPropriedade({ ...(init?.body ? { "content-type": "application/json" } : {}), ...((init?.headers as Record<string, string>) ?? {}) }), ...(propriedadeId ? { "X-Propriedade-Id": String(propriedadeId) } : {}) },
  });
  const dados = await lerRespostaJson(resposta, init?.method);
  if (!resposta.ok) throw new SanidadeApiError(dados.error ?? `Erro HTTP ${resposta.status}`, dados.code, dados.campo, dados.produtoExistente, resposta.status);
  return dados as T;
}
const req = reqSanidade;

export type AlteracaoExame = {
  id: string; acao: string; criadoEm: string; usuarioId: number | null;
  autor: { id: number; nome: string } | null; motivo: string | null;
  antes: unknown; depois: unknown;
};
export type HistoricoExame = { exameId: string; itens: AlteracaoExame[]; total: number; pagina: number; tamanho: number };
export const consultarHistoricoExame = (id: string, propriedadeId?: number, pagina = 1, tamanho = 20) =>
  req<HistoricoExame>(`/exames/${encodeURIComponent(id)}/historico?pagina=${pagina}&tamanho=${tamanho}${propriedadeId != null ? `&propriedadeId=${propriedadeId}` : ""}`);

export const listarAplicacoes = (animalId: string) => req<AplicacaoSanitaria[]>(`/aplicacoes?animalId=${encodeURIComponent(animalId)}`);
export const consultarCarencia = (animalId: string, dataReferencia?: string) => req<CarenciaAnimal>(`/animais/${encodeURIComponent(animalId)}/carencia${dataReferencia ? `?dataReferencia=${encodeURIComponent(dataReferencia)}` : ""}`);
export const listarServicos = (propriedadeId?: number) => req<ServicoSanitario[]>(`/servicos${propriedadeId != null ? `?propriedadeId=${propriedadeId}` : ""}`, undefined, propriedadeId);
export type TipoAplicacao = { id: string; nome: string; ativo: boolean };
export type CompraDireta = { id: string; produtoId: string; disponivel: string; unidade: string; produto: { nome: string }; operacao: { numero: number; data: string } };
export const listarTiposAplicacao = (propriedadeId?: number) => req<TipoAplicacao[]>("/tipos-aplicacao", undefined, propriedadeId);
export const salvarTipoAplicacao = (body: { nome?: string; ativo?: boolean }, id?: string) => req<TipoAplicacao>(`/tipos-aplicacao${id ? `/${id}` : ""}`, { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
export const listarComprasDiretas = (propriedadeId: number) => req<CompraDireta[]>(`/compras-diretas?propriedadeId=${propriedadeId}`, undefined, propriedadeId);
export type EstadoPrazo = "INFORMADO" | "NAO_INFORMADO" | "NAO_APLICAVEL";
export type AplicacaoInput = {
  chave?: string; impacto?: ConfirmacaoImpacto;
  animalId: string; propriedadeId: number; data: string; aplicadaEm?: string; tipoAplicacaoId: string;
  tarefaId?: string;
  ocorrenciaId?: string;
  origemInsumo: "BAIXA_ESTOQUE" | "INCLUSO_SERVICO" | "COMPRA_CONSUMO_DIRETO" | "SEM_ORIGEM_JUSTIFICADA";
  nomeProdutoAplicado: string; produtoId?: string; /** Item do catálogo adotado ao confirmar; `categoriaId` só junto dele. Nunca com `produtoId`. */ produtoCatalogoId?: string; categoriaId?: string; dose: string; unidadeDose: string; responsavel?: string | null; responsavelUsuarioId?: number | null; via?: string; referenciaCarencia?: string;
  operacaoServicoId?: string; itemCompraDiretaId?: string; partidaId?: string; partidaCodigo?: string; partidaValidade?: string; cienciaValidadeDesconhecida?: boolean;
  justificativaSemOrigem?: string; estadoCarenciaLeite: EstadoPrazo; estadoCarenciaCarne: EstadoPrazo;
  documentacaoExcepcional?: boolean; motivoDocumentacaoExcepcional?: string;
  carenciaLeiteHoras: number | null; carenciaCarneHoras: number | null; justificativaCarenciaCarne?: string;
};
export const registrarAplicacao = (body: AplicacaoInput) => req<AplicacaoSanitaria>("/aplicacoes", { method: "POST", body: JSON.stringify(body) });
export const registrarAplicacaoServico = (input: {
  animalId: string; propriedadeId: number; data: string; aplicadaEm: string; finalidade: AplicacaoSanitaria["finalidade"];
  nomeProdutoAplicado: string; dose: string; unidadeDose: string; operacaoServicoId: string;
  carenciaLeiteHoras: number | null; carenciaCarneHoras: number | null; partidaCodigo?: string;
}) => req<AplicacaoSanitaria>("/aplicacoes", { method: "POST", body: JSON.stringify({ ...input, origemInsumo: "INCLUSO_SERVICO" }) });

import { lerRespostaJson } from "../../../lib/respostaJson";
import type { ConfirmacaoImpacto } from "../sanidade/impactos-api";
import type { CamposAvaliacaoContextual } from "./avaliacao-contextual-api";
import { comPropriedade } from "../../../propriedadeScope";
import { RebanhoApiError } from "../api";
import type { Aptidao } from "../types";

export type PrecisaoPesoSecagem = "MEDIDO" | "ESTIMADO" | "INFORMADO" | "NAO_INFORMADO";
export type NovoPesoSecagem = { acao: "REGISTRAR"; data: string; pesoKg: number; origem: "MANUAL" | "BALANCA"; precisao: PrecisaoPesoSecagem; observacao?: string | null };
export type EscolhaPesoSecagem = NovoPesoSecagem | { acao: "VINCULAR"; pesagemId: string };
export type PesoSecagemInput = EscolhaPesoSecagem | { acao: "NAO_INFORMAR" }
  | { acao: "CORRIGIR"; vinculoId: string; data: string; pesoKg: number; origem?: "MANUAL" | "BALANCA"; precisao?: PrecisaoPesoSecagem; observacao?: string | null; motivo: string }
  | { acao: "DESVINCULAR"; vinculoId: string; motivo: string }
  | { acao: "SUBSTITUIR"; vinculoId: string; motivo: string; pesagem: EscolhaPesoSecagem };
export type PesagemSecagem = Omit<import("../types").HistoricoPesagem, "pesoKg"> & { pesoKg: number | string; animalId?: string };
export type VinculoPesagemSecagem = {
  id: string; lactacaoId: string; pesagemId: string; propriedadeId: number;
  criadoEm: string; criadoPorId: number | null; revogadoEm: string | null; revogadoPorId: number | null;
  motivoRevogacao: string | null; evidenciaSnapshot: unknown; pesagem: PesagemSecagem;
};
export type LactacaoReprodutiva = {
  partoDeclaradoId?: string | null; origem?: string;
  inicioHorario?: string | null; encerramentoHorario?: string | null;
  revisaoSecagemPendente?: boolean; encerramentoPorPartoId?: string | null; encerramentoPropriedadeId?: number | null;
  id: string; versao?: number; animalId: string; propriedadeId: number | null;
  inicio: string; encerradaEm: string | null; partoId?: string | null; motivoEncerramento?: string | null;
  vinculosPesagemSecagem?: VinculoPesagemSecagem[];
};

export type Gestacao = {
  animal?: { id: string; brinco: string | null; nome: string | null };
  animalId?: string;
  propriedadeId?: number | null;
  id: string;
  status: string;
  confirmadaEm?: string;
  encerradaEm?: string | null;
  sexoFetal?: string | null;
  previsaoParto?: string | null;
  tentativaId?: string | null;
  temTentativaVinculada?: boolean;
  tipoEncerramento?:string|null;motivoEncerramento?:string|null;
  causaClinica?: { estado: "DESCONHECIDA" | "SUSPEITA" | "CONFIRMADA"; descricao?: string; evidencias?: string[] } | null;
};
export type Restricao = {
  id: string;
  animalId: string;
  tipo: string;
  motivo: string;
  data?: string;
  ate?: string | null;
  acoes?: string[];
  status?: string;
  propriedadeId?: number | null;
  doencaId?: string | null;
};
export type ContextoTemporalAnimal = {
  dataReferencia?: string;
  versaoContexto?: number;
  convencaoDel?: "D0";
  del?: number | null;
  situacaoProdutiva?: "LACTANTE" | "SECA" | "SEM_LACTACAO" | "NAO_INFORMADA";
  diasPosParto?: number | null;
  diasDesdeConfirmacao?: number | null;
  idadeGestacionalDias?: number | null;
  retencaoPlacenta?: boolean | null;
  grauRetencaoPlacenta?: number | null;
  pendenciasContexto?: string[];
};
export type PesoPartoInput =
  | { acao: "CORRIGIR"; vinculoId: string; data: string; pesoKg: number; observacao?: string | null }
  | { acao: "VINCULAR"; pesagemId: string }
  | { acao: "REGISTRAR"; data: string; pesoKg: number; observacao?: string | null }
  | { acao: "DESVINCULAR"; vinculoId: string; motivo: string };
export type OcorrenciaRetencaoInput =
  | { acao: "VINCULAR"; ocorrenciaId: string }
  | { acao: "CRIAR"; doencaId: string; inicio: string; observacao?: string | null; impacto?: ConfirmacaoImpacto }
  | { acao: "DESVINCULAR"; ocorrenciaId: string; motivo: string };
export type DadosEscoreParto = { data?: string; valor: number; escalaMin?: number; escalaMax?: number; escalaDescricao?: string | null; responsavel?: string | null };
export type EscorePartoInput =
  | ({ acao: "REGISTRAR" } & DadosEscoreParto)
  | ({ acao: "SUBSTITUIR"; exameId: string; motivo: string; data: string } & DadosEscoreParto)
  | { acao: "ANULAR"; exameId: string; motivo: string };
export type CamposParto = {
  desfecho?: "NASCIMENTO" | "ABORTO" | null;
  induzido?: boolean | null;
  dificuldade?: boolean | null;
  assistenciaDescricao?: string | null;
  ocorridoEm?: string | null;
  horarioEstimado?: boolean;
  retencaoPlacenta?: boolean | null;
  grauRetencaoPlacenta?: number | null;
  responsavel?: string | null;
  observacao?: string | null;
};
export type AnimalReprodutivo = ContextoTemporalAnimal & {
  /** Presença de fatos, papéis, protocolos ou vínculos reprodutivos; não é liberação clínica. */
  temHistoricoReprodutivo?: boolean;
  propriedadeId?: number | null;
  animalId: string;
  brinco: string;
  nome: string | null;
  situacao: string;
  categoria?: { id: string; nome: string } | null;
  lote?: { id: string; nome: string } | null;
  diasTentativa?: number | null;
  diasParto?: number | null;
  diasGestacao?: number | null;
  motivos?: string[];
  motivosInclusao?: string[];
  partos: number;
  tentativasCiclo: number;
  partosAntesDaEntrada?: number;
  totalPartosHistorico?: number;
  saldoSemDetalhe?: number;
  resumoAcompanhamento?: {
    dataReferencia: string;
    tentativas: number;
    referencia: { tipo: "PARTO" | "ABORTO" | "SITUACAO_INICIAL"; data: string } | null;
  };
  ultimaTentativa?: FatoReprodutivo | null;
  gestacao: Gestacao | null;
  restricoes: Restricao[];
};
export type FatoReprodutivo = CamposParto & {
  idadeEmbriaoDias?: number | null;
  versao?: number;
  vinculosPesagem?: Array<{ id: string; sujeito: "MATRIZ" | "CRIA"; criaId: string | null; revogadoEm: string | null; pesagem: { id: string; data: string; pesoKg: number | string } }>;
  ocorrenciasRetencaoPlacenta?: Array<{ id: string; animalId: string; inicio: string; fim: string | null; status: string; doenca: { id: string; nome: string } }>;
  examesPosParto?: Array<{ id: string; data: string; status: string; resultados: Array<{ campo: string; valor: string | number | boolean }> }>;
  pesosMatriz?: Array<{ id: string; pesagemId: string; data: string; pesoKg: number | string; sujeito?: string }>;
  exame?: { id: string; tipoExameId?: string; finalidades: string[]; finalidadePrincipal: string | null; realizacao: string; responsavel: string | null; formatoSnapshot: { nome?: string; campos?: import("../sanidade/CamposExame").CampoExame[] }; resultados: Array<{ campo:string; valor:string | number | boolean; unidade:string | null }> } | null;
  id: string;
  animalId: string;
  data: string;
  tipo?: string;
  resultado?: string;
  resultadoAptidao?: "APTO" | "NAO_APTO" | "INCONCLUSIVO" | null;
  retornoAptidaoEm?: string | null;
  motivo?: string | null;
  anotacaoOriginal?: string | null;
  sexoFetal?: string | null;
  retornoEm?: string | null;
  conduta?: string | null;
  decisaoIatf?: "INDICAR" | "NAO_INDICAR" | null;
  origem?: string;
  origemMaterial?: string;
  origemManejo?: "AVULSA" | "PROTOCOLO" | "DESCONHECIDA";
  vinculoProtocolo?: { tarefaId: string | null; participacaoId: string; propriedadeId: number | null;
    protocolo: { id: string; nome: string }; programacao: { id: string; nome: string } | null } | null;
  materialUtilizado?: { nome: string | null; nomeProduto: string | null; unidade: string | null;
    partida: { id: string | null; codigo: string | null } | null } | null;
  numeroTentativa?: number | null;
  status?: string;
  ciclo?: number;
  ordem?: number;
  gestacaoId?: string | null;
  gestacaoCriada?: boolean;
  tentativaId?: string | null;
  tentativaConfirmadaId?: string | null;
  tentativaDesconhecida?: boolean;
  previsaoPartoNaData?: string | null;
  incluidoSaldoAnterior?: boolean;
  materialId?: string | null;
  propriedadeId?: number | null;
  quantidade?: string | number | null;
  partidaId?: string | null;
  operacaoServicoId?: string | null;
  movimentoEstoqueId?: string | null;
  valorProdutoAtribuido?: string | null;
  valorServicoAtribuido?: string | null;
  responsavel?: string | null;
  /** Tentativa: pessoa da fazenda escolhida como responsável (#404); nulo para alguém de fora ou registro antigo. */
  responsavelUsuarioId?: number | null;
  observacao?: string | null;
  criadoEm?: string;
  criadoPorId?: number | null;
  geneticaSnapshot?: {
    mae?: { id: string; nome: string | null; brinco?: string; codigo?: string | null; externo: boolean };
    pai?: { id: string; nome: string | null; brinco?: string; codigo?: string | null; externo: boolean };
    receptoraId?: string | null;
    receptora?: { id: string; brinco: string; nome?: string | null } | null;
    justificativaSemOrigem?: string | null;
    material?: { id: string; tipo: string; nome?: string; nomeProduto?: string | null; produtoId: string | null; unidadeProduto?: string | null;
      partida?: { id?: string; numero?: string; codigo?: string; validade?: string | null } | null } | null;
    ultimoPartoId?: string | null;
  };
  crias?: Array<{
    id?: string;
    pesoKg?: number | string | null;
    filiacaoSnapshot?: { pesoKg?: number | null; brincoInformado?: string | null; nomeInformado?: string | null };
    animalId?: string | null;
    viva: boolean;
    sexo: string;
    brinco?: string | null;
    animal?: {
      id: string;
      brinco: string;
      nome?: string | null;
      identificacaoProvisoria: boolean;
      codigoProvisorio?: string | null;
    } | null;
  }>;
};
export type ReversaoHistorica = {
  gestacaoId: string; avaliacaoId: string; novaAvaliacaoId: string | null;
  situacaoDepois: string; motivo: string; justificativa: string;
  data: string; criadoEm: string; criadoPorId: number | null;
};
export type PainelReprodutivo = {
  reversoes?: ReversaoHistorica[];
  marcos?:import("./CirculoMarcosReprodutivos").CirculoMarcosReprodutivosProps|null;
  animais: AnimalReprodutivo[];
  identidadesHistoricas?: Array<{ id: string; brinco: string | null; nome: string | null }>;
  tentativas: FatoReprodutivo[];
  avaliacoes: FatoReprodutivo[];
  partos: FatoReprodutivo[];
  restricoes: Restricao[];
  lactacoes?: LactacaoReprodutiva[];
  gestacoes?: Gestacao[];
  situacoesIniciais?: Array<
    FatoReprodutivo & { situacao: string; aptaDesde?: string | null }
  >;
  regrasSanitarias?: Array<{
    id: string;
    doencaId: string;
    acao: string;
    efeito: string;
    motivo: string;
    ativo: boolean;
    propriedadeId: number;
  }>;
  exposicoes?: Array<{
    id: string;
    loteId: string;
    inicio: string;
    fim: string | null;
    observacao: string | null;
    touroId?: string | null;
    touroExternoId?: string | null;
  }>;
};
export type FatoBase = {
  chave: string;
  propriedadeId: number;
  animalId: string;
  data: string;
};
export type SituacaoInicialInput = FatoBase & {
  situacao: "VAZIA" | "DESCONHECIDA";
  classeReprodutiva?: "NOVILHA" | "VACA" | null;
  observacao?: string | null;
  aptaDesde?: string | null;
};
export type TentativaInput = FatoBase & {
  idadeEmbriaoDias?: number;
  motivoQuantidadeExcepcional?: string;
  tipo: "IA" | "TE" | "COBERTURA";
  origem: "ESTOQUE" | "SERVICO" | "DOCUMENTADA";
  materialId?: string;
  produtoId?: string;
  touroId?: string;
  touroExternoId?: string;
  quantidade?: number;
  partidaId?: string;
  operacaoServicoId?: string;
  valorServicoAtribuido?: string;
  responsavel?: string;
  /** Pessoa da fazenda responsável (#404); sem ela, `responsavel` é o nome de alguém de fora. */
  responsavelUsuarioId?: number;
  observacao?: string;
  justificativaSemOrigem?: string;
  cienciaValidadeDesconhecida?: boolean;
  cienciaSanitaria?: boolean;
  revisaoSanitaria?: string;
  documentacaoExcepcional?: boolean;
  motivoDocumentacaoExcepcional?: string;
};
export type AvaliacaoInput = FatoBase & CamposAvaliacaoContextual & {
  situacaoInicial?: true;
  revisaoPrevisao?: string;
  responsavel?: string | null;
  responsavelUsuarioId?: number;
  demandaAcompanhamentoId?:string;
  formatoExameHash?: string;
  finalidade?: "DIAGNOSTICO" | "RECONFIRMACAO" | "SEXAGEM";
  tipoExameId?: string;
  resultados?: Array<{ campo: string; valor: string | number | boolean }>;
  cienciaSanitaria?: boolean;
  resultado:
    | "POSITIVO"
    | "NEGATIVO"
    | "RECONFIRMACAO"
    | "SEXAGEM"
    | "INCONCLUSIVO"
    | "NAO_AVALIADO";
  tentativaId?: string;
  gestacaoId?: string;
  sexoFetal?: "F" | "M";
  conduta?: "AGUARDAR" | "IATF" | "DESCARTE";
  resultadoAptidao?: "APTO" | "NAO_APTO" | "INCONCLUSIVO" | null;
  retornoAptidaoEm?: string | null;
  decisaoIatf?: "INDICAR" | "NAO_INDICAR" | null;
  motivo?: string;
  anotacaoOriginal?: string;
  observacao?: string;
  retornoEm?: string;
  previsaoParto?: string;
  motivoVinculoDesconhecido?: string;
};
export type CriaInput = {
  animalExistenteId?: string;
  viva: boolean;
  sexo: "F" | "M";
  aptidao: Aptidao;
  brinco?: string;
  nome?: string;
  loteId?: string;
  pesoKg?: number;
};
export type LactacaoAnteriorPartoInput = { id: string; versaoEsperada: number } & (
  | { decisao: "DATA_DESCONHECIDA" }
  | { decisao: "SECAGEM_REAL"; data: string; horario?: string | null; motivo: string; propriedadeId?: number }
  | { decisao: "SEM_PERIODO_SECO"; motivo: string }
);
export type PartoRegistrado = FatoReprodutivo & { lactacaoAberta?: { id: string; inicio: string | null } | null };
export type PartoInput = FatoBase & CamposParto & {
  lactacaoAnterior?: LactacaoAnteriorPartoInput | null;
  previsaoPartoConferida?: string | null;
  partosConferidosNaData?: Array<{ id: string; versao: number; comLactacao: boolean }>;
  tentativaConfirmadaId?: string;
  semTentativa?: true;
  declaracaoId?: string;
  declaracaoVersao?: number;
  escoreMatriz?: EscorePartoInput;
  gestacaoId?: string;
  tipo?: "NORMAL" | "DISTOCICO" | "ABORTO" | "NATIMORTO" | "NASCIMENTO";
  pesoMatriz?: PesoPartoInput;
  ocorrenciaRetencao?: OcorrenciaRetencaoInput;
  crias: CriaInput[];
  iniciarLactacao?: boolean;
};
export async function reqV4<T>(
  path: string,
  body?: object,
  method = "POST",
  propriedadeId?: number,
  signal?: AbortSignal,
): Promise<T> {
  const resposta = await fetch(`/api/pecuaria/rebanho${path}`, {
    method: body ? method : "GET",
    signal,
    headers: { ...comPropriedade(body ? { "content-type": "application/json" } : {}),
      ...(propriedadeId ? { "X-Propriedade-Id": String(propriedadeId) } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const resultado = await lerRespostaJson(resposta, body ? method : "GET");
  if (!resposta.ok)
    throw new RebanhoApiError(
      resultado.error ?? `Erro HTTP ${resposta.status}`,
      resposta.status,
      resultado.code,
      resultado.campo,
    );
  return resultado as T;
}
export type PainelFilasManejo = {
  animais: (Pick<AnimalReprodutivo, "animalId" | "situacao" | "partos" | "tentativasCiclo" | "temHistoricoReprodutivo" | "pendenciasContexto"> & {
    ultimaTentativa?: Pick<FatoReprodutivo, "data"> | null;
    gestacao: Pick<Gestacao, "id"> | null;
    resumoAcompanhamento?: { referencia: unknown };
    restricoes: Pick<Restricao, "id">[];
  })[];
  avaliacoes: Pick<FatoReprodutivo, "animalId" | "data" | "status">[];
};

export const consultarMatrizesManejo = (propriedadeId: number) =>
  reqV4<PainelFilasManejo>("/reproducao?recorte=filas-manejo", undefined, "GET", propriedadeId);

export type MatrizProgramacao = Pick<AnimalReprodutivo, "animalId" | "brinco" | "nome"> & { temRestricao: boolean };
export const obterMatrizesProgramacao = (propriedadeId: number | null, signal: AbortSignal) =>
  reqV4<MatrizProgramacao[]>("/reproducao?recorte=matrizes-programacao", undefined, "GET", propriedadeId ?? undefined, signal);

export const obterRegrasSanitarias = (propriedadeId: number) =>
  reqV4<Pick<PainelReprodutivo, "regrasSanitarias">>("/reproducao?recorte=regras-sanitarias", undefined, "GET", propriedadeId);

export const obterReproducao = (animalId?: string, propriedadeId?: number) =>
  reqV4<PainelReprodutivo>(
    `/reproducao${animalId ? `?animalId=${encodeURIComponent(animalId)}` : ""}`,
    undefined, "GET", propriedadeId,
  );
export type ParametrosPrevisaoParto = { duracaoGestacaoDias: number; idadeEmbriaoReferenciaDias: number };
export const obterConfiguracaoPrevisaoParto = (propriedadeId: number, signal?: AbortSignal) =>
  reqV4<ParametrosPrevisaoParto>("/reproducao/configuracao-previsao-parto", undefined, "GET", propriedadeId, signal);
export const salvarConfiguracaoPrevisaoParto = (propriedadeId: number, parametros: ParametrosPrevisaoParto) =>
  reqV4<ParametrosPrevisaoParto>("/reproducao/configuracao-previsao-parto", { ...parametros, propriedadeId }, "PUT", propriedadeId);
export const registrarTentativa = (input: TentativaInput) =>
  reqV4<FatoReprodutivo>("/reproducao/tentativas", input);
export type ReprodutorInterno = { id: string; brinco: string };
export function listarReprodutoresInternos(animalId: string, data: string, propriedadeId: number, signal: AbortSignal) {
  const query = new URLSearchParams({ animalId, data, propriedadeId: String(propriedadeId) });
  return reqV4<ReprodutorInterno[]>(`/reproducao/tentativas/reprodutores-internos?${query}`, undefined, "GET", propriedadeId, signal);
}
export const registrarAvaliacao = (input: AvaliacaoInput) =>
  reqV4<FatoReprodutivo>("/reproducao/avaliacoes", input);
export async function registrarParto(input: PartoInput) {
  const parto = await reqV4<PartoRegistrado>("/reproducao/partos", input, "POST", input.propriedadeId);
  // Uma resposta truncada pode chegar depois do commit. A planilha deve preservar a chave para conferir o envio.
  if (typeof parto?.id !== "string" || !parto.id.trim() || parto.animalId !== input.animalId) {
    throw new Error("Não foi possível confirmar o parto desta matriz. Tente novamente para conferir o envio.");
  }
  return parto;
}

export type DestinoReversao = "VAZIA" | "RESTAURAR";
export type EntradaReversao = {
  propriedadeId: number;
  destino: DestinoReversao;
  dataAvaliacao?: string;
};
export type ImpactoReversao = {
  gestacaoId: string;
  animalId: string;
  avaliacaoId: string | null;
  situacaoAnterior: string;
  situacaoDepois: string;
  impedimentos: string[];
  avaliacaoBloqueioId: string | null;
  efeitos: string[];
  alteracoes: { registro: string; antes: string; depois: string }[];
  fingerprint: string;
};
export type ConfirmacaoReversao = EntradaReversao & {
  chave: string;
  fingerprint: string;
  motivo: string;
  justificativa: string;
};
export const preverReversao = (id: string, entrada: EntradaReversao, signal?: AbortSignal) =>
  reqV4<ImpactoReversao>(`/reproducao/gestacoes/${id}/reversao/previa`, entrada, "POST", entrada.propriedadeId, signal);
export const reverterGestacao = (id: string, entrada: ConfirmacaoReversao) =>
  reqV4<ImpactoReversao>(`/reproducao/gestacoes/${id}/reversao`, entrada, "POST", entrada.propriedadeId);

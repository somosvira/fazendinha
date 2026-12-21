import { requisicaoComSitio } from "../novo-api";

export type UnidadeRemuneracao = "MES" | "DIARIA";
export const limiteItensFolha = 500;
export type OperacaoFolha = {
  id: string;
  numero: number;
  data: string;
  valor: string;
  valorEstornado?: string;
  status: string;
  contaNome?: string | null;
  bancoReferencia?: string | null;
};
export type ItemFolha = {
  id: string;
  vinculoId: string;
  nome: string;
  funcao: string | null;
  compromissoId: string;
  devido: string;
  pago: string;
  emAberto: string;
  vencimento: string;
  adotado: boolean;
  podeRetirar: boolean;
  podeCorrigir?: boolean;
  podeAlterarVencimento?: boolean;
  situacao: "PENDENTE" | "PARCIAL" | "LIQUIDADO" | "CANCELADO";
  operacoes: OperacaoFolha[];
};
export type ResultadoPaginado<T> = { itens: T[]; pagina: number; porPagina: number; total: number };
type ResumoFolha = { devido: string; pago: string; emAberto: string };
export type ParcelaFolha = {
  id: string;
  vencimento: string;
  situacao: ItemFolha["situacao"];
  resumo: ResumoFolha & { pessoas: number; pendentes: number };
};
export type DetalheParcelaFolha = ParcelaFolha & { itens: ItemFolha[] };
export type ConfiguracaoRecorrenciaFolha = {
  habilitada: boolean;
  diaVencimento: number;
  antecedenciaDias: number;
  competenciaInicio: string | null;
};
export type Folha = ResultadoPaginado<ItemFolha> & {
  id: string;
  competencia: string;
  operacaoId: string;
  parcelas?: ParcelaFolha[];
  resumo: ResumoFolha;
};
export type DetalhePreparacaoFolha = ResumoFolha & { competencia: string };
export type CandidatoFolha = {
  vinculoId: string;
  nome: string;
  funcao: string | null;
  remuneracaoBase: string | null;
  pendenciaRecorrencia?: string | null;
  unidade: UnidadeRemuneracao | null;
};
export type ItemPreparacao = { vinculoId: string; devido: string; vencimento: string; compromissoId?: string };
export type ReferenciaPrevia = { itemId: string; valor?: string };
export type ItemPrevia = { itemId: string; vinculoId: string; nome: string; emAberto: string; valor: string };
export type PreviaPagamento = { itens: ItemPrevia[]; total: string };
type Alocacao = { itemId: string; valor: string };
export type DebitoPagamento = {
  data: string;
  contaId?: string;
  bancoReferencia?: string;
  formaPagamento?: string;
  transacaoId?: string;
  alocacoes: Alocacao[];
};
export type PagamentoFolha = { operacaoId: string; numero: number; valor: string; data: string; folhaId: string };
export type DetalhePagamentoFolha = {
  folhaId: string;
  compromissoId?: string | null;
  competencia: string;
  baixas: { itemId: string; vinculoId: string; nome: string; valor: string; transacaoId: string; conciliado: boolean; ativo: boolean }[];
  debitos: { transacaoId: string; seq: number; data: string; valor: string; contaId: string | null; contaNome: string | null; bancoReferencia: string | null; formaPagamento: string | null; conciliado: boolean; ativo: boolean }[];
};
export type DebitoConciliavel = {
  id: string;
  seq: number;
  data: string;
  valor: string;
  disponivel: string;
  contaId: string | null;
  contaNome: string | null;
  bancoReferencia: string | null;
  descricao: string | null;
  formaPagamento: string | null;
};
export type ObrigacaoConciliavel = {
  id: string;
  seq: number;
  vencimento: string;
  devido: string;
  pago: string;
  emAberto: string;
  descricao: string | null;
};
export type CompetenciaVinculo = {
  competencia: string;
  folhaItemId: string;
  devido: string;
  pago: string;
  emAberto: string;
  operacoes: OperacaoFolha[];
  retiradoEm: string | null;
  situacao: ItemFolha["situacao"] | "RETIRADO";
};

const base = "/financeiro/folha";
const rotaFolha = (id: string) => `${base}/${encodeURIComponent(id)}`;

type SituacaoFolha = Pick<ItemFolha, "id" | "nome" | "funcao" | "vencimento" | "situacao">;
export const consultarFolha = (competencia: string, pagina: number, sitio: number, signal?: AbortSignal) =>
  requisicaoComSitio<{ folha: Folha | null; candidatos: CandidatoFolha[]; situacoes?: ResultadoPaginado<SituacaoFolha> | null }>(
    `${base}?${new URLSearchParams({ competencia, pagina: String(pagina) })}`, { signal }, sitio,
  );

export const consultarParcelaFolha = (sitio: number, folhaId: string, compromissoId: string, signal?: AbortSignal) =>
  requisicaoComSitio<DetalheParcelaFolha>(`${rotaFolha(folhaId)}/compromissos/${encodeURIComponent(compromissoId)}`, { signal }, sitio);

export const consultarRecorrenciaFolha = (sitio: number, signal?: AbortSignal) =>
  requisicaoComSitio<ConfiguracaoRecorrenciaFolha>(`${base}/recorrencia`, { signal }, sitio);

export const atualizarRecorrenciaFolha = (sitio: number, dados: Omit<ConfiguracaoRecorrenciaFolha, "competenciaInicio">) =>
  requisicaoComSitio<ConfiguracaoRecorrenciaFolha>(`${base}/recorrencia`, { method: "PATCH", body: JSON.stringify(dados) }, sitio);

export const prepararFolha = (sitio: number, competencia: string, chave: string, itens: ItemPreparacao[], folhaId?: string) =>
  requisicaoComSitio<{ id: string; competencia: string; operacaoId: string }>(
    folhaId ? `${rotaFolha(folhaId)}/itens` : `${base}/preparacao`,
    { method: "POST", body: JSON.stringify(folhaId ? { chave, itens } : { competencia, chave, itens }) }, sitio,
  );

export const corrigirItemFolha = (sitio: number, folhaId: string, itemId: string, dados: { devido: string; vencimento: string; devidoEsperado: string; vencimentoEsperado: string; motivo: string }) =>
  requisicaoComSitio(`${rotaFolha(folhaId)}/itens/${encodeURIComponent(itemId)}`, { method: "PATCH", body: JSON.stringify(dados) }, sitio);

export const retirarItemFolha = (sitio: number, folhaId: string, itemId: string, dados: { devidoEsperado: string; vencimentoEsperado: string; motivo: string }) =>
  requisicaoComSitio<{ id: string; retiradoEm: string }>(`${rotaFolha(folhaId)}/itens/${encodeURIComponent(itemId)}/retirada`,
    { method: "POST", body: JSON.stringify(dados) }, sitio);

export const consultarPreviaPagamento = (sitio: number, folhaId: string, itens: ReferenciaPrevia[], compromissoId: string, signal?: AbortSignal) =>
  requisicaoComSitio<PreviaPagamento>(`${rotaFolha(folhaId)}/previa`, { method: "POST", body: JSON.stringify({ itens, compromissoId }), signal }, sitio);

export const confirmarPagamentoFolha = (
  sitio: number, folhaId: string, dados: { chave: string; compromissoId: string; folhaInteira?: boolean; itens: (Alocacao & { saldoEsperado: string })[]; debitos: DebitoPagamento[] },
) => requisicaoComSitio<PagamentoFolha>(`${rotaFolha(folhaId)}/pagamentos`, { method: "POST", body: JSON.stringify(dados) }, sitio);

export const consultarDebitosFolha = (sitio: number, inicio: string, fim: string, signal?: AbortSignal) =>
  requisicaoComSitio<{ itens: DebitoConciliavel[]; truncado?: boolean }>(`${base}/debitos?${new URLSearchParams({ inicio, fim })}`, { signal }, sitio);

export const consultarObrigacoesFolha = (sitio: number, vinculoId: string, signal?: AbortSignal) =>
  requisicaoComSitio<{ itens: ObrigacaoConciliavel[] }>(`${base}/obrigacoes?${new URLSearchParams({ vinculoId })}`, { signal }, sitio);

export const consultarHistoricoFolha = (sitio: number, vinculoId: string, pagina: number, signal?: AbortSignal) =>
  requisicaoComSitio<ResultadoPaginado<CompetenciaVinculo>>(
    `${base}/vinculos/${encodeURIComponent(vinculoId)}/historico?${new URLSearchParams({ pagina: String(pagina) })}`, { signal }, sitio,
  );

export const consultarOperacoesFolha = (sitio: number, folhaId: string, pagina: number, compromissoId: string, signal?: AbortSignal) =>
  requisicaoComSitio<ResultadoPaginado<OperacaoFolha>>(`${rotaFolha(folhaId)}/operacoes?${new URLSearchParams({ pagina: String(pagina), compromissoId })}`, { signal }, sitio);

export const atualizarVencimentosFolha = (
  sitio: number, folhaId: string, dados: { vencimento: string; motivo: string; itens: { itemId: string; devidoEsperado: string; vencimentoEsperado: string }[] },
) => requisicaoComSitio(`${rotaFolha(folhaId)}/vencimentos`, { method: "PATCH", body: JSON.stringify(dados) }, sitio);

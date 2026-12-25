import { lerRespostaJson } from "../../../lib/respostaJson";
import { getUsuario } from "../../../lib/auth";
import type { Lote } from "../types";
import { buscarLote, listarLotes } from "../api";
import { comPropriedade, getPropriedadeAtiva } from "../../../propriedadeScope";

export type Ingrediente = { produtoId: string; quantidadeCabecaDia: string; unidade: string; materiaSecaPercentualSnapshot?: string | null; produto?: { nome: string } };
export type Dieta = { id: string; nome: string; versao: number; publicadaEm: string | null; itens: Ingrediente[]; /** Usa leite produzido na fazenda: o lote fecha por período. */ usaLeiteProprio?: boolean; lotesEmUso?: Array<{ id: string; nome: string; propriedade: { id: number; nome: string } }> };
export type Vigencia = { id: string; desde: string; ate: string | null; dieta: { id: string; nome: string; versao: number } };
export type Pagina<T> = { itens: T[]; total: number; pagina: number; limite: number };
export type PaginaVigencias = Pagina<Vigencia> & { vigente: Vigencia | null; programada: Vigencia | null };
export type ParcelaConsumo = { produtoId: string; unidade: string; quantidadeAtribuida: string; quantidadePorDia: string; custoConhecido: string | null };
export type ParticipacaoConsumo = { animalId: string; dias: number; animal: { brinco: string }; custoConhecido: string | null; custoConhecidoPorDia: string | null; coberturaCustoCompleta: boolean; itens: ParcelaConsumo[] };
export type ProdutoNutricional = { id: string; nome: string; unidade: string; rastrearPartidas: boolean };
export type CentroNutricional = { id: string; nome: string; ativo: boolean };
export type PartidaNutricional = { id: string; codigo: string; nome?: string; validade: string | null; saldo: string; origemRastreio: string; aliases?: Array<{ id: string; codigo: string }> };
export type PreviaLeiteNutricional = { quantidadeDisponivelLitros: string; quantidadePrevistaLitros: string; quantidadeAtendivelLitros: string;
 custoPrevisto: string | null; origens: { entradaId: string; produtoId: string; produtoNome: string; natureza: string; data: string; quantidadeDisponivelLitros: string }[];
 composicaoPrevista: { entradaId: string; natureza: string; quantidadeLitros: string }[] };
export type ReferenciaLeiteNutricional = { id: string; versao: number; fechamentoId: string; precoUnitario: string | null; valorTotal: string | null; provisoria: boolean; periodoInicio: string; periodoFim: string; motivo: string | null; criadoEm: string; criadoPorId: number | null };
export type FornecimentoLeiteNutricional = { id: string; status: string; quantidadeLitros: string; custoProducao: string | null; referencia: ReferenciaLeiteNutricional | null; referencias: ReferenciaLeiteNutricional[];
 movimentos: { movimentoId: string; entradaId: string; natureza: string; quantidadeLitros: string }[];
 parcelas: { animalId: string; dias: number; baseQuantidade: string; quantidadeLitros: string; valorGerencial: string | null }[] };
export type CandidatoReferenciaLeite = { fechamentoId: string; versao: number; comprador: string; periodoInicio: string; periodoFim: string; precoUnitario: string; provisoria: boolean };
export type OfertaBezerreiroNoPeriodo = { ofertaId: string; fornecimentoId: string; data: string; quantidadeLitros: string; animalIds: string[] };
export type Previa = { ofertasBezerreiro?: OfertaBezerreiroNoPeriodo[]; orientacaoLeiteBezerreiro?: string | null; loteId: string; vigenciaId: string; dieta: { nome: string; versao: number }; inicio: string; fim: string;
  verValores?: boolean;
  centroCustoId: string; animalDias: number; participantes: Array<{ animalId: string; dias: number; brinco: string }>;
  materiaSecaConhecidaKg: string; coberturaMateriaSecaCompleta: boolean;
  itens: Array<{ leite?: PreviaLeiteNutricional | null; produtoId: string; nome: string; unidade: string; quantidadePrevista: string; rastrearPartidas: boolean; saldo: string; materiaSecaKg: string | null; custoPrevisto: string | null }> };
export type Fechamento = { id: string; inicio: string; fim: string; animalDias: number; status: "CONFIRMADO" | "ESTORNADO";
  propriedadeId: number; propriedade: { id: number; nome: string }; lote: { id: string; nome: string }; verValores: boolean; verReferenciasComerciais?: boolean; custoConhecido: string | null; coberturaCustoCompleta: boolean;
  centroCusto: { nome: string }; vigencia: { dieta: { nome: string; versao: number } }; participacoes: ParticipacaoConsumo[];
  motivoEstorno?: string | null; estornadoEm?: string | null;
  itens: Array<{ leite?: FornecimentoLeiteNutricional | null; produtoId: string; quantidadePrevista: string; quantidadeConfirmada: string; unidade: string; situacaoCusto: string; produto: { nome: string }; movimentoEstoque: { quantidade: string; valorTotal: string | null; custoUnitario: string | null; alocacaoPartidaEstoques: Array<{ quantidade: string; partida: { codigo: string; nome?: string | null; validade: string | null } }> } | null }> };

/** Várias seções da mesma tela pedem os mesmos dados; a leitura é feita uma vez e reaproveitada por alguns segundos. */
const leituras = new Map<string, { em: number; valor: Promise<unknown> }>();
/** Esquece as leituras guardadas (troca de usuário, testes). */
export const limparLeiturasCompartilhadas = () => leituras.clear();
export function compartilhada<T>(chave: string, ler: () => Promise<T>, ms = 4000): Promise<T> {
  const u = getUsuario();
  const k = JSON.stringify([u?.id, u?.dono, u?.areas, u?.flags, getPropriedadeAtiva(), chave]);
  const atual = leituras.get(k);
  if (atual && (ms === 0 || Date.now() - atual.em < ms)) return atual.valor as Promise<T>;
  const valor = ler();
  leituras.set(k, { em: Date.now(), valor });
  const descartar = () => { if (leituras.get(k)?.valor === valor) leituras.delete(k); };
  // Páginas de histórico podem ser grandes. Compartilhar apenas enquanto estão em trânsito.
  void valor.then(ms === 0 ? descartar : undefined, descartar);
  return valor;
}
export async function req<T>(path: string, init?: RequestInit, consolidado = false, propriedadeId?: number): Promise<T> {
  const headers = comPropriedade({ ...(init?.body ? { "content-type": "application/json" } : {}), ...((init?.headers as Record<string, string>) ?? {}) });
  if (consolidado) delete headers["X-Propriedade-Id"];
  else if (propriedadeId) headers["X-Propriedade-Id"] = String(propriedadeId);
  // Qualquer escrita invalida as leituras compartilhadas, para a tela não mostrar dado antigo.
  const escrevendo = init?.method && init.method !== "GET";
  if (escrevendo) leituras.clear();
  try {
    const r = await fetch(`/api${path}`, { ...init, headers });
    const data = await lerRespostaJson(r, init?.method);
    if (!r.ok) throw new Error(data.error ?? `Erro HTTP ${r.status}`);
    return data as T;
  } finally {
    // Descarta leituras simultâneas mesmo quando a confirmação se perde.
    if (escrevendo) leituras.clear();
  }
}
export const post = <T>(path: string, body: unknown) => req<T>(path, { method: "POST", body: JSON.stringify(body) });

export const listarProdutosNutricionais = () => req<ProdutoNutricional[]>("/estoque/produtos?uso=nutricional&ativo=true");
export const listarCentrosNutricionais = () => req<CentroNutricional[]>("/estoque/centros-custo");
export const listarPartidasNutricionais = (produtoId: string, propriedadeId?: number | null) => req<PartidaNutricional[]>(`/estoque/partidas?produtoId=${encodeURIComponent(produtoId)}${propriedadeId == null ? "" : `&propriedadeId=${propriedadeId}`}`, undefined, propriedadeId === null, propriedadeId ?? undefined);
/** Partidas de vários ingredientes numa só chamada. */
export const listarPartidasPorProduto = (produtoIds: string[], propriedadeId: number | null) =>
  req<Record<string, PartidaNutricional[]>>(`/estoque/partidas/lote?produtoIds=${produtoIds.map(encodeURIComponent).join(",")}${propriedadeId == null ? "" : `&propriedadeId=${propriedadeId}`}`, undefined, propriedadeId === null, propriedadeId ?? undefined);
export type EstoqueLeiteNutricional = {
  produtoIds: string[];
  itens: { produtoId: string; propriedadeId: number; saldo: number | null; valor: number | null }[];
  produtosPorSitio: { propriedadeId: number; produtoIds: string[] }[];
  saldosPorSitio: { propriedadeId: number; saldo: number | null; valor: number | null }[];
};
export const consultarEstoqueLeiteNutricional = () =>
  compartilhada("estoque-leite-consolidado", () => req<EstoqueLeiteNutricional>("/pecuaria/rebanho/nutricao/estoque-leite", undefined, true));
export const listarDietas = (): Promise<Dieta[]> => compartilhada("dietas", () => req<Dieta[]>("/pecuaria/rebanho/nutricao/dietas"));
export const criarDieta = (body: { nome: string; itens: Array<{ produtoId: string; quantidadeCabecaDia: number }> }) =>
  post<Dieta>("/pecuaria/rebanho/nutricao/dietas", body);
export const publicarDieta = (id: string) => post<Dieta>(`/pecuaria/rebanho/nutricao/dietas/${id}/publicacao`, {});
export const editarDieta = (id: string, body: { nome: string; itens: Array<{ produtoId: string; quantidadeCabecaDia: number }> }) => req<Dieta>(`/pecuaria/rebanho/nutricao/dietas/${id}`, { method: "PATCH", body: JSON.stringify(body) });
export const estornarConsumo = (id: string, body: { propriedadeId: number; motivo: string }) => post(`/pecuaria/rebanho/nutricao/consumo/fechamentos/${id}/estorno`, body);
export const listarVigencias = (loteId: string, pagina = 1, limite?: number) => req<PaginaVigencias>(`/pecuaria/rebanho/nutricao/vigencias?loteId=${encodeURIComponent(loteId)}&pagina=${pagina}${limite ? `&limite=${limite}` : ""}`);
export const atribuirDieta = (body: { loteId: string; propriedadeId: number; dietaId: string; desde: string }) =>
  post<Vigencia>("/pecuaria/rebanho/nutricao/vigencias", body);
export const corrigirVigencia = (id: string, body: { propriedadeId: number; desde: string; motivo: string }) => post<Vigencia>(`/pecuaria/rebanho/nutricao/vigencias/${id}/correcao`, body);
export const previaConsumo = (body: { loteId: string; propriedadeId: number; inicio: string; fim: string; centroCustoId?: string | null }) =>
  post<Previa>("/pecuaria/rebanho/nutricao/consumo/previa", body);
export const confirmarConsumo = (body: { chave?: string; loteId: string; propriedadeId: number; inicio: string; fim: string; centroCustoId?: string | null;
  itens: Array<{ origensLeite?: string[]; produtoId: string; quantidadeConfirmada: number; motivoAjuste?: string; modoEstoque: "BAIXA_ESTOQUE" | "SEM_BAIXA_JUSTIFICADA"; justificativaSemBaixa?: string;
    partidas?: Array<{ partidaId: string; quantidade: number; cienciaValidadeDesconhecida?: boolean }> }> }) =>
  post<Pick<Fechamento, "id" | "inicio" | "fim" | "animalDias" | "status">>("/pecuaria/rebanho/nutricao/consumo/confirmacao", body);
export const listarFechamentos = (loteId?: string, pagina = 1, status?: Fechamento["status"], periodo?: {de?:string;ate?:string}, limite?: number): Promise<Pagina<Fechamento>> => {
  const caminho = `/pecuaria/rebanho/nutricao/consumo/fechamentos?${loteId ? `loteId=${encodeURIComponent(loteId)}&` : ""}pagina=${pagina}${limite ? `&limite=${limite}` : ""}${status ? `&status=${status}` : ""}${periodo?.de ? `&de=${encodeURIComponent(periodo.de)}` : ""}${periodo?.ate ? `&ate=${encodeURIComponent(periodo.ate)}` : ""}`;
  return compartilhada(caminho, async () => {
    const resultado = await req<Pagina<Fechamento>>(caminho);
    if (resultado.itens.every(f => f.propriedade)) return resultado;
    const lotes = await listarLotes({ incluirInativos: true });
    return { ...resultado, itens: resultado.itens.map((f) => ({ ...f, propriedade: f.propriedade ?? lotes.find((l) => l.id === f.lote.id)?.propriedade ?? { id: f.propriedadeId, nome: "Sítio do registro" } })) };
  }, 0);
};
export type FechamentoAlerta = Pick<Fechamento, "id" | "inicio" | "fim" | "status" | "verValores" | "custoConhecido"> & {
  lote: { nome: string };
  itens: Pick<Fechamento["itens"][number], "produto" | "unidade" | "quantidadeConfirmada" | "quantidadePrevista">[];
};
export const listarFechamentosParaAlertas = () => compartilhada("alertas-fechamentos", () =>
  req<{ itens: FechamentoAlerta[] }>("/pecuaria/rebanho/nutricao/consumo/fechamentos?formato=alertas&pagina=1&status=CONFIRMADO"));
/** Último fechamento confirmado do lote (a lista vem do mais recente para o mais antigo). */
/** Último dia fechado de cada lote do escopo, numa chamada só. */
export const ultimosFechamentos = () => compartilhada("ultimos", () => req<Record<string, string | null>>("/pecuaria/rebanho/nutricao/consumo/ultimos"));
export const ultimoFechamentoConfirmado = (loteId: string): Promise<Fechamento | null> =>
  req<Pagina<Fechamento>>(`/pecuaria/rebanho/nutricao/consumo/fechamentos?loteId=${encodeURIComponent(loteId)}&pagina=1&status=CONFIRMADO`).then(r => r.itens[0] ?? null);
export const obterFechamento = async (id: string): Promise<Fechamento> => {
  const fechamento = await req<Fechamento>(`/pecuaria/rebanho/nutricao/consumo/fechamentos/${encodeURIComponent(id)}`);
  if (fechamento.propriedade) return fechamento;
  const lote = await buscarLote(fechamento.lote.id);
  return { ...fechamento, propriedade: lote.propriedade };
};
export type ConsumoAnimal = Omit<ParticipacaoConsumo, "itens"> & { origem?: "DIARIO"; mesId?: string; id: string; participacaoId?: string; inicio: string; fim: string; status: Fechamento["status"]; lote: Fechamento["lote"]; dieta: { nome:string; versao:number|null }; propriedadeId: number; itens: Array<ParcelaConsumo & { nome: string }> };
export const consultarConsumoAnimal = (animalId: string, pagina = 1, limite?: number) => req<Pagina<ConsumoAnimal> & { verValores: boolean }>(`/pecuaria/rebanho/nutricao/consumo/animais/${encodeURIComponent(animalId)}?pagina=${pagina}${limite ? `&limite=${limite}` : ""}`);
export const previaPeriodos = (body: Parameters<typeof previaConsumo>[0]) => post<{ revisao: string; periodos: Previa[]; lacunas: Array<{ inicio: string; fim: string }> }>("/pecuaria/rebanho/nutricao/consumo/periodos/previa", body);
export const confirmarPeriodos = (body: { chave: string; revisao: string; loteId: string; propriedadeId: number; inicio: string; fim: string; centroCustoId?: string | null; periodos: Array<{ inicio: string; fim: string; itens: Parameters<typeof confirmarConsumo>[0]["itens"] }> }) => post("/pecuaria/rebanho/nutricao/consumo/periodos/confirmacao", body);

export type ResumoCusto = { fechamentos: number; animalDias: number; custoConhecido: string | null; custoPorAnimalDia: string | null; coberturaCustoCompleta: boolean };
export type ResumoReferenciaLeite = { quantidadeLitros: string; valorConhecido: string | null; coberturaCompleta: boolean; provisorios: number; pendentes: number };
export type ResumoNutricional = { referenciaLeite?: ResumoReferenciaLeite | null; lote: Lote; vigente: Vigencia | null; programada: Vigencia | null; verValores: boolean; custos: ResumoCusto };
export type VisaoNutricional = { lotes: ResumoNutricional[]; verValores: boolean };
// Adaptação dos catálogos de leitura; a agregação histórica fica no servidor.
type ResumosNutricionais = { verValores: boolean; lotes: Array<Omit<ResumoNutricional, "lote" | "verValores"> & { loteId: string }> };
const consultarResumos = (loteId?: string, consolidado = false) => req<ResumosNutricionais>(`/pecuaria/rebanho/nutricao/resumo${loteId ? `?loteId=${encodeURIComponent(loteId)}` : ""}`, undefined, consolidado);
export const consultarVisaoNutricional = (consolidado = false): Promise<VisaoNutricional> =>
  compartilhada(consolidado ? "visao-consolidada" : "visao", () => lerVisaoNutricional(consolidado));
async function lerVisaoNutricional(consolidado: boolean): Promise<VisaoNutricional> {
  const [lotes, resumo] = await Promise.all([consolidado ? listarLotes(undefined, null) : listarLotes(), consultarResumos(undefined, consolidado)]);
  const porLote = new Map(resumo.lotes.map(r => [r.loteId, r]));
  return { verValores: resumo.verValores, lotes: lotes.filter(l => l.ativo && porLote.has(l.id)).map(lote => ({ ...porLote.get(lote.id)!, lote, verValores: resumo.verValores })) };
}
export async function consultarResumoNutricional(loteId: string): Promise<ResumoNutricional> {
  const [lote, resumo] = await Promise.all([buscarLote(loteId), consultarResumos(loteId)]);
  const dados = resumo.lotes.find(r => r.loteId === loteId);
  if (!dados) throw new Error("Lote não encontrado neste sítio.");
  return { ...dados, lote, verValores: resumo.verValores };
}
export async function obterVigencia(id: string, loteId: string): Promise<Vigencia & { loteId: string }> {
  let pagina = 1;
  while (true) {
    const resultado = await listarVigencias(loteId, pagina);
    const vigencia = resultado.itens.find((v) => v.id === id);
    if (vigencia) return { ...vigencia, loteId };
    if (!resultado.itens.length || pagina * resultado.limite >= resultado.total) throw new Error("Vigência não encontrada neste lote.");
    pagina++;
  }
}

export const listarReferenciasLeite = (fornecimentoId: string) => req<{ itens: CandidatoReferenciaLeite[] }>(`/pecuaria/rebanho/nutricao/consumo/leite/${encodeURIComponent(fornecimentoId)}/referencias`);
export const revisarReferenciaLeite = (fornecimentoId: string, body: { chave: string; propriedadeId: number; fechamentoId: string; versaoEsperada: number; motivo: string }) => post(`/pecuaria/rebanho/nutricao/consumo/leite/${encodeURIComponent(fornecimentoId)}/referencia`, body);

export type CustoMedioNutricional = { inicio: string; fim: string; custoPorAnimalDia: string | null; custoConhecido: string | null; animalDias: number; lotesIncluidos: number; lotesTotal: number };
export const consultarCustoMedio = (mes: "anterior" | "atual" = "anterior") => req<CustoMedioNutricional | null>(`/pecuaria/rebanho/nutricao/custo-medio${mes === "atual" ? "?mes=atual" : ""}`);

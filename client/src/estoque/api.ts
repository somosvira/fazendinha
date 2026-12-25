import { useCallback, useEffect, useRef, useState } from "react";
import { comPropriedade } from "../propriedadeScope";
import { chaveConsulta, gravarConsulta, lerConsulta, limparConsultasEstoque } from "./cacheConsulta";
import { ApiError, type Categoria, type CentroCusto, type Parceiro, type Produto } from "../financeiro/novo-api";
import type { UnidadeMedida } from "../lib/unidades";
import type { ApresentacaoEmbalagem, EmbalagemConferida, EmbalagemItem } from "./embalagem";
import type { UnidadesProduto } from "./unidadesProduto";

export { ApiError };
// Tipos de referência do plano financeiro (categoria/centro de custo/parceiro) —
// mesmo contrato de `financeiro/novo-api.ts`, reusado aqui para não duplicar.
export type { Categoria, CentroCusto, Parceiro };

async function req<T>(path: string, init?: RequestInit, escopo?: number | null): Promise<T> {
  const headers: Record<string, string> = { ...((init?.headers as Record<string, string>) || {}) };
  if (init?.body) headers["content-type"] = "application/json";
  const envelope = comPropriedade(headers);
  if (escopo === null) delete envelope["X-Propriedade-Id"];
  else if (escopo != null) envelope["X-Propriedade-Id"] = String(escopo);
  const res = await fetch(`/api${path}`, { ...init, headers: envelope });
  // Escrita no Estoque (mesmo recusada, o saldo pode ter mudado por outro caminho): o cache recomeça.
  if (init?.method && init.method !== "GET" && !path.endsWith("/previa")) limparConsultasEstoque();
  if (!res.ok) {
    const b: any = await res.json().catch(() => null);
    let msg = `HTTP ${res.status}`;
    if (typeof b?.error === "string") msg = b.error;                                   // erro do service (ex.: número duplicado)
    else if (b?.error?.issues?.length) msg = b.error.issues.map((i: any) => i.message).join("; "); // ZodError do zValidator
    throw new ApiError(msg, res.status, b?.code, b?.campo, b?.produtoExistente);
  }
  return res.json();
}

// monta a query string a partir de um objeto (ignora undefined/null/"") — ?a=1&b=2 ou ""
function qs(f?: object): string {
  if (!f) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v != null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export type ModoEstoque = "POR_SITIO" | "UNICO";
export type ConfiguracaoEstoqueDTO = { modo: ModoEstoque; versao: string; impedimentos: string[] };

export const obterConfiguracaoEstoque = (signal?: AbortSignal) =>
  req<ConfiguracaoEstoqueDTO>("/estoque/configuracao", { signal }, null);

export const salvarConfiguracaoEstoque = (modo: ModoEstoque, versaoEsperada: string) =>
  req<ConfiguracaoEstoqueDTO>("/estoque/configuracao", { method: "PATCH", body: JSON.stringify({ modo, versaoEsperada }) }, null);

// ── Estoque: saldos + movimentos ───────────────────────────
export interface DisponibilidadeDTO {
  saldoParaContagem?: number;
  saldoDisponivel?: number;
  saldoComCiencia?: number;
  embalagensDisponiveis?: number;
  embalagensComCiencia?: number;
  saldoVencido?: number;
  saldoValidadeDesconhecida?: number;
}
interface ConferenciaAjusteDTO {
  ajustePositivoTemLastro?: boolean;
  validadesComLastroParaAjuste?: (string | null)[];
}
export interface SaldoDTO extends UnidadesProduto, DisponibilidadeDTO, ConferenciaAjusteDTO { usoGenetico?: boolean; usoSanitario?: boolean; usoNutricional?: boolean; produtoId: string; nome: string; materialGeneticoId: string | null; categoria: { id: string; nome: string; usoGenetico: boolean } | null; unidade: UnidadeMedida; centrosCusto: { id: string; nome: string }[]; saldo: number; /** Todos os sítios com estoque por sítio: saldo de cada sítio. */ porSitio?: { propriedadeId: number; saldo: number }[]; consumoVirtual?: number; saldoProjetado?: number;
  /** Embalagem de contagem resolvida no servidor (mesma da compra); só leitura. */
  conteudoEmbalagem?: string | null; rotuloEmbalagem?: string | null; embalagem?: ApresentacaoEmbalagem | null;
  /** Média ponderada das entradas valorizadas no sítio; null sem base (nenhuma compra/inventário com valor). */
  custoMedio: number | null;
  /** saldo × custoMedio (0 quando custoMedio é null). */
  valor: number | null; minimoEstoque: number | null; abaixoMinimo: boolean;
  rastrearPartidas?: boolean;
  apresentacao?: string | null;
  controlePorCaixa?: boolean;
  avisoReposicao?: number | null;
  fatorCaixa?: string | null;
  rotuloRetirada?: string | null;
  temMovimentacao?: boolean;
  porSitioReposicao?: (DisponibilidadeDTO & { propriedadeId: number; saldo: number })[];
}
export type OrigemMovimento = "COMPRA" | "CONSUMO_DIRETO" | "TRANSFERENCIA" | "PRODUCAO" | "DEVOLUCAO" | "BONIFICACAO" | "INVENTARIO_INICIAL" | "PERDA" | "AJUSTE_INVENTARIO" | "APLICACAO" | "SANIDADE" | "NUTRICAO" | "IDENTIFICACAO_PARTIDA" | "REPRODUCAO" | "RETIRADA_LEITE" | "RECLASSIFICACAO_EMBALAGEM" | "RETIRADA_CAIXA" | "CONSUMO_INTERNO";
export type TipoBaixaEstoque = "CONSUMO_INTERNO" | "PERDA";
export type MotivoPerdaEstoque = "VENCIMENTO" | "AVARIA" | "EXTRAVIO" | "OUTRO";
type UnidadeInformadaBaixa = "BASE" | "EMBALAGEM";
export type BaixaManualDTO = {
  tipo: TipoBaixaEstoque;
  modo: ModoEstoque;
  quantidadeInformada: string;
  unidadeInformada: UnidadeInformadaBaixa;
  unidadeEstoque: UnidadeMedida;
  embalagem: { conteudoEstoque: string; rotulo: string | null } | null;
  justificativa: string;
  pessoaVinculada: string | null;
  motivoPerda: MotivoPerdaEstoque | null;
  centroCusto: { id: string | null; nome: string } | null;
  registradoPor: { id: number | null; nome: string } | null;
  registradoEm: string;
  saldoApos: string;
};
export type BaixaEstoqueInput = {
  chave: string;
  produtoId: string;
  modo: ModoEstoque;
  origemId?: number;
  data: string;
  quantidade: string;
  justificativa: string;
  pessoaVinculada?: string;
  partidas?: { partidaId: string; quantidade: string; cienciaValidadeDesconhecida?: boolean }[];
} & ({ unidadeInformada: "BASE" } | { unidadeInformada: "EMBALAGEM"; embalagemConferida: EmbalagemConferida })
  & ({ tipo: "CONSUMO_INTERNO"; centroCustoId: string } | { tipo: "PERDA"; motivoPerda: MotivoPerdaEstoque });
type TransferenciaEstoqueInput = {
  chave: string; produtoId: string; origemId: number; destinoId: number;
  quantidade: string; data: string; motivo: string;
  partidas?: { partidaId: string; quantidade: number; cienciaValidadeDesconhecida?: boolean }[];
};
export const transferirEstoque = (input: TransferenciaEstoqueInput) =>
  req<{ operacaoId: string }>("/estoque/transferencias", { method: "POST", body: JSON.stringify(input) }, input.origemId);
export type BaixaEstoqueResult = { id: string; quantidade: string; saldoApos: string };
export const registrarBaixaEstoque = (input: BaixaEstoqueInput) =>
  req<BaixaEstoqueResult>("/estoque/baixas", { method: "POST", body: JSON.stringify(input) }, input.origemId ?? null);
export const estornarBaixaEstoque = (id: string, motivo: string, propriedadeId: number | null) =>
  req<{ id: string }>(`/estoque/baixas/${id}/estornos`, { method: "POST", body: JSON.stringify({ motivo }) }, propriedadeId);
export type VinculoMovimento =
  | { tipo: "TENTATIVA_REPRODUTIVA"; id: string; animalId: string }
  | { tipo: "APLICACAO_SANITARIA"; id: string; animalId: string }
  | { tipo: "MES_NUTRICIONAL"; id: string; loteId: string }
  | { tipo: "FECHAMENTO_NUTRICIONAL"; id: string; loteId: string };
export interface MovimentoDTO { id: string; propriedadeId?: number | null; seq: number; produtoId: string; produto: string; materialGeneticoId: string | null; centrosCusto: { id: string; nome: string }[]; tipo: "ENTRADA" | "SAIDA" | "AJUSTE"; origem: OrigemMovimento; status: "CONFIRMADO" | "REVERTIDO"; reversaoDeId: string | null; data: string; quantidade: number; custoUnitario: number | null; valorTotal: number | null; fornecedor: string | null; observacao: string | null;
  estorno?: { id: string } | null;
  quantidadeCaixasLancadas?: number;
  embalagemLancada?: { quantidade: number; rotulo: string | null };
  retiradaCaixa?: { quantidadeCaixas: number | null; quantidadeBase?: string | null; rotuloEmbalagem?: string | null; fatorCaixa: string; saldoAnterior: string; saldo: string } | null;
  baixaManual?: BaixaManualDTO | null;
  estornoBaixaManual?: { registradoPor: BaixaManualDTO["registradoPor"]; registradoEm: string } | null;
  partidas?: { partidaId: string; codigo: string; nome?: string | null; validade: string | null; quantidade: string }[];
  /** Operação financeira de origem (compra, ajuste, inventário…); null nas saídas automáticas. */
  operacaoId: string | null;
  operacaoNumero: number | null;
  /** Talhão de origem das saídas automáticas (aplicação agrícola); null nos demais. */
  vinculo: VinculoMovimento | null; }
/** `produtoId` ou `produtoCatalogoId` (adotado ao confirmar; `categoriaId` só junto do catálogo) — nunca os dois. */
export interface MovimentoInput { produtoId?: string; produtoCatalogoId?: string; categoriaId?: string; tipo: "AJUSTE"; data: string; quantidade: number; custoUnitario?: number; observacao?: string; centroCustoId?: string; }
export interface MovimentoResult { id: string; operacaoId: string; }
export type RetiradaCaixasInput = {
  produtoId: string;
  fatorCaixaConferido: string;
  chaveIdempotencia: string;
  propriedadeId?: number;
  partidas?: { partidaId: string; quantidade: number; cienciaValidadeDesconhecida?: boolean }[];
} & ({ quantidadeCaixas: number; quantidadeBase?: never } | { quantidadeBase: string; quantidadeCaixas?: never });
export type RetiradaCaixasDTO = {
  movimentoId: string;
  quantidadeCaixas: number | null;
  quantidadeBase?: string;
  quantidadeEstoque: string;
  saldoAnterior: string;
  saldo: string;
};
export const registrarRetiradaCaixas = (input: RetiradaCaixasInput) =>
  req<RetiradaCaixasDTO>("/estoque/retiradas-caixas", { method: "POST", body: JSON.stringify(input) }, input.propriedadeId ?? null);

export const listarSaldos = (f?: { centroCustoId?: string; propriedadeId?: number | null }) => req<SaldoDTO[]>(`/estoque/saldos${qs(f?.centroCustoId ? { centroCustoId: f.centroCustoId } : undefined)}`, undefined, f?.propriedadeId);
export type FiltroMovimentos = {
  movimentoId?: string; produtoId?: string; partidaId?: string; tipo?: string; q?: string; origem?: string;
  propriedadeId?: number | null;
  centroCustoId?: string;
  de?: string; ate?: string; pagina?: number; porPagina?: number;
};
export type PaginaMovimentos = { itens: MovimentoDTO[]; total: number };
export const listarMovimentos = (f?: FiltroMovimentos) => req<PaginaMovimentos>(`/estoque/movimentos${qs(f)}`, undefined, f?.propriedadeId);
export const registrarMovimento = (p: MovimentoInput) => req<MovimentoResult>(`/estoque/movimentos`, { method: "POST", body: JSON.stringify(p) });

// Descarta uma resposta que chegou depois de o filtro/parâmetro já ter mudado
// (ou o hook ter desmontado) — sem isso, uma busca sem filtro que só termina
// depois de uma busca já filtrada sobrescreveria a lista filtrada.
export function useSaldos(f?: { centroCustoId?: string; propriedadeId?: number | null }) {
  const key = JSON.stringify(f ?? {});
  const [data, setData] = useState<SaldoDTO[]>(() => lerConsulta<SaldoDTO[]>(chaveConsulta("saldos", key)) ?? []);
  const [loading, setLoading] = useState(() => !lerConsulta(chaveConsulta("saldos", key)));
  const [erro, setErro] = useState<string | null>(null);
  const idRef = useRef(0);
  const buscar = useCallback(() => {
    const id = ++idRef.current;
    const chave = chaveConsulta("saldos", key);
    const guardado = lerConsulta<SaldoDTO[]>(chave);
    // Com o último resultado na mão, mostra ele e atualiza por baixo, sem esqueleto.
    if (guardado) { setData(guardado); setLoading(false); } else setLoading(true);
    setErro(null);
    listarSaldos(f).then((d) => { gravarConsulta(chave, d); if (id === idRef.current) setData(d); })
      .catch((e) => { if (id === idRef.current) setErro(e.message); })
      .finally(() => { if (id === idRef.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { buscar(); return () => { idRef.current++; }; }, [buscar]);
  return { data, loading, erro, recarregar: buscar };
}

// ── Cadastros (Produtos + referências financeiras) ─────────────────────────
// Rotas `/estoque/*` (gate pecuária|financeiro) — ver
// server/src/routes/estoque.ts.
// Mesmo tipo de `financeiro/novo-api.ts` (contrato único de Produto na API) —
// `/estoque/produtos` e `/financeiro/produtos` são a mesma tabela e o mesmo service.
export type ProdutoDTO = Produto;
export type UsoProduto = "genetico" | "sanitario" | "nutricional";
export interface ProdutoInput extends UnidadesProduto {
  produtoCatalogoId?: string;
  materialGeneticoId?: string | null;
  codigoReferencia?: string | null; apresentacao?: string | null; observacao?: string | null; conservacao?: string | null; fabricanteId?: string | null; classificacaoTecnicaId?: string | null;
  conteudoEmbalagem?: string | null; unidadeConteudoEmbalagem?: UnidadeMedida | null; rotuloEmbalagem?: string | null;
  usoGenetico?: boolean; usoSanitario?: boolean; usoNutricional?: boolean; rastrearPartidas?: boolean;
  nome: string; unidade: UnidadeMedida;
  /** Produto adotado: restaura nome ou apresentação do catálogo. Fabricante e classificação voltam com `null`. */
  restaurarNome?: true;
  restaurarApresentacao?: true;
  // Categoria obrigatória para classificação financeira. Se o produto entra no estoque quem decide é a operação.
  minimoEstoque?: number | null; controlePorCaixa?: boolean; avisoReposicao?: number | null; ativo?: boolean; categoriaId: string; centroCustoIds?: string[]; fornecedorIds?: string[];
  perfilSanitario?: { carenciaLeiteHoras: number | null; carenciaCarneHoras: number | null; viaPadrao?: string | null; referenciaTecnica?: string | null; orientacaoUso?: string | null; tipoAplicacaoId?: string | null };
  perfilNutricional?: { materiaSecaPercentual: number | null };
}
export type TipoAplicacaoSanitariaProduto = { id: string; nome: string; ativo: boolean };
export const listarTiposAplicacaoSanitarios = (f: { pagina: number; porPagina?: number; busca?: string; selecionadoId?: string }) => req<{ itens: TipoAplicacaoSanitariaProduto[]; total: number; pagina: number; porPagina: number }>(`/estoque/tipos-aplicacao-sanitarios${qs({ ...f, porPagina: 10 })}`);
export const listarProdutos = (f?: { id?: string; uso?: UsoProduto; q?: string; ativo?: boolean; fabricanteId?: string; classificacaoTecnicaId?: string; principioAtivoId?: string }, propriedadeId?: number) => req<ProdutoDTO[]>(`/estoque/produtos${qs(f)}`, undefined, propriedadeId);

/** Item do catálogo do sistema ainda não adotado, como o seletor unificado o recebe. */
export type ItemCatalogoBusca = {
  servico?: boolean;
  id: string; nome: string; apresentacao: string | null; nomeCompleto: string;
  fabricante: { id: string; nome: string } | null; classificacaoTecnica: { id: string; nome: string } | null;
  conteudoEmbalagem?: string | null; rotuloEmbalagem?: string | null; embalagem?: ApresentacaoEmbalagem | null;
  embalagemParaEntrada?: EmbalagemItem | null;
  unidadeSugerida: UnidadeMedida; categoriaSugeridaId: string | null;
  usoSanitario: boolean; usoNutricional: boolean; usoGenetico: boolean;
};
export type BuscaProdutosDTO = { meus: ProdutoDTO[]; catalogo: ItemCatalogoBusca[] };
export const buscarProdutosUnificado = (f: { q?: string; uso?: UsoProduto; limite?: number }, opcoes?: { propriedadeId?: number; signal?: AbortSignal }) =>
  req<BuscaProdutosDTO>(`/estoque/produtos/busca${qs(f)}`, { signal: opcoes?.signal }, opcoes?.propriedadeId);
export type DestinoSelecaoProduto = "estoque" | "consumo_direto";
export const buscarPaginaProdutos = (f: { destino?: DestinoSelecaoProduto; q?: string; uso?: UsoProduto; origem: "meus" | "catalogo"; pagina: number; porPagina: number }, opcoes?: { propriedadeId?: number; signal?: AbortSignal }) =>
  req<{ itens: (ProdutoDTO | ItemCatalogoBusca)[]; total: number; pagina: number; porPagina: number }>(`/estoque/produtos/busca${qs(f)}`, { signal: opcoes?.signal }, opcoes?.propriedadeId);
export const criarProduto = (p: ProdutoInput) => req<ProdutoDTO>(`/estoque/produtos`, { method: "POST", body: JSON.stringify(p) });
export const editarProduto = (id: string, p: Partial<ProdutoInput>) => req<ProdutoDTO>(`/estoque/produtos/${id}`, { method: "PATCH", body: JSON.stringify(p) });

export type GenitorEstoqueDTO = { animalId: string | null; nome: string | null; brinco: string | null };
export type GeneticaProdutoDTO = { tipo: "SEMEN" | "EMBRIAO"; touro: GenitorEstoqueDTO | null; doadora?: GenitorEstoqueDTO | null; composicao?: { racaId: string; nome: string; sigla: string; fracao64: number }[] };

export type ProdutoEstoqueDTO = ProdutoDTO & DisponibilidadeDTO & ConferenciaAjusteDTO & {
  consumoOperacional30Dias?: number;
  porSitioReposicao?: SaldoDTO["porSitioReposicao"];
  genetica?: GeneticaProdutoDTO | null;
  saldo: string; custoMedio: string | null; valor: string | null; propriedadeId: number | null; totalLotes: number; lotesComSaldo: number;
  temMovimentacao?: boolean;
  porSitio?: SaldoDTO["porSitio"];
  produtoAnteriorEmbalagem?: { id: string; nome: string } | null;
  sucessorEmbalagem?: { id: string; nome: string } | null;
};
export type LoteProdutoDTO = import("../pecuaria/rebanho/nutricao/api").PartidaNutricional;
export type PaginaLotesProduto = { itens: LoteProdutoDTO[]; total: number; pagina: number; porPagina: number };
export type OrigemProdutoDTO = { id: string; movimentoId: string; seq: number; data: string; propriedadeId: number | null; origem: OrigemMovimento; status: string; quantidade: string; quantidadeMovimento?: string; custoUnitario: string | null; valorTotal: string | null; valorTotalMovimento?: string | null; fornecedor: string | null; fornecedorId: string | null; operacaoId: string | null; operacaoNumero: number | null; partidas: Array<{ partidaId: string; lotePrincipalId: string; nome: string; codigo: string; validade: string | null; quantidade: string }> };
export type PaginaOrigensProduto = { itens: OrigemProdutoDTO[]; total: number; pagina: number; porPagina: number };
export const obterProdutoEstoque = (id: string, propriedadeId?: number) => req<ProdutoEstoqueDTO>(`/estoque/produtos/${id}`, { cache: "no-store" }, propriedadeId ?? null);
export const listarLotesProduto = (id: string, filtros: { propriedadeId?: number; pagina?: number; porPagina?: number }) => req<PaginaLotesProduto>(`/estoque/produtos/${id}/lotes${qs(filtros)}`, undefined, filtros.propriedadeId ?? null);
export const listarOrigensProduto = (id: string, filtros: { propriedadeId?: number; partidaId?: string; pagina?: number; porPagina?: number }) => req<PaginaOrigensProduto>(`/estoque/produtos/${id}/origens${qs(filtros)}`, undefined, filtros.propriedadeId ?? null);
export const listarMovimentosProduto = (id: string, filtros: { propriedadeId?: number; partidaId?: string; tipo?: MovimentoDTO["tipo"]; origem?: string; q?: string; de?: string; ate?: string; pagina?: number; porPagina?: number }) => req<PaginaMovimentos>(`/estoque/produtos/${id}/movimentos${qs(filtros)}`, { cache: "no-store" }, filtros.propriedadeId ?? null);
export const renomearLoteProduto = (id: string, nome: string) => req<LoteProdutoDTO>(`/estoque/partidas/${id}`, { method: "PATCH", body: JSON.stringify({ nome }) });
export const previaLoteProduto = (id: string, validade: string | null) => req<{ existente: LoteProdutoDTO | null }>(`/estoque/produtos/${id}/lotes/previa${qs({ validade: validade ?? "nao-informada" })}`, undefined, null);

// Sugestão de preço na compra: último item comprado (operação confirmada) do
// produto, preferindo o fornecedor informado. null quando não há histórico.
export interface UltimoPrecoDTO { valorUnitario: string; valorUnitarioEmbalagem?: string; embalagemConferida?: EmbalagemConferida; data: string; parceiro: { id: string; nome: string } | null }
export const obterUltimoPreco = (produtoId: string, parceiroId?: string | null) =>
  req<UltimoPrecoDTO | null>(`/estoque/produtos/${produtoId}/ultimo-preco${qs({ parceiroId })}`);

// Custo médio atual do produto (mesma conta de `useSaldos`/`listarSaldos`, isolada
// por produto) — apoio quando não há última compra para sugerir preço.
export interface CustoMedioDTO { custoMedio: number | null }
export const obterCustoMedio = (produtoId: string) => req<CustoMedioDTO>(`/estoque/produtos/${produtoId}/custo-medio`);

export function useProdutosEstoque(f?: { uso?: UsoProduto; q?: string; ativo?: boolean }) {
  const [data, setData] = useState<ProdutoDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const key = JSON.stringify(f ?? {});
  const idRef = useRef(0);
  const recarregar = useCallback(() => {
    const id = ++idRef.current;
    setLoading(true); setErro(null);
    listarProdutos(f).then((d) => { if (id === idRef.current) setData(d); })
      .catch((e) => { if (id === idRef.current) setErro(e.message); })
      .finally(() => { if (id === idRef.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { recarregar(); return () => { idRef.current++; }; }, [recarregar]);
  return { data, loading, erro, recarregar };
}

export interface RefDTO { id: string; nome: string }
export const listarCategorias = (incluirInativos = false) => req<Categoria[]>(`/estoque/categorias${incluirInativos ? "?incluirInativos=1" : ""}`);
export const listarCentrosCusto = (incluirInativos = false) => req<CentroCusto[]>(`/estoque/centros-custo${incluirInativos ? "?incluirInativos=1" : ""}`);
export const listarFornecedores = () => req<Parceiro[]>(`/estoque/fornecedores`);
export function useCentrosCustoEstoque() {
  const [data, setData] = useState<CentroCusto[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = useCallback(() => {
    setErro(null);
    listarCentrosCusto().then(setData).catch((e) => setErro(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { data, erro, recarregar };
}

export type DiagnosticoValorizacao = { produtoId: string; propriedadeId: number; data: string; revisao: string;
  grupos: { partidaId: string | null; grupoNome: string; codigo: string | null; validade: string | null; quantidade: string; quantidadeValorizada: string; estadoValor: "CONHECIDO" | "DESCONHECIDO"; valor: string | null; metodo: string }[];
  retroatividade: { permitido: boolean; motivo: string | null }; legado: string };
export const consultarValorizacao = (produtoId: string, propriedadeId: number, data: string) => req<DiagnosticoValorizacao>(`/estoque/produtos/${produtoId}/valorizacao${qs({ data })}`, undefined, propriedadeId);
export const abrirValorEstoque = (produtoId: string, input: { chave: string; propriedadeId: number; data: string; revisao: string; motivo: string; evidencia: string;
  bases: { partidaId: string | null; quantidade: string; valor: string; disponivelDesde: string; referencia: string }[] }) => req<{ salvo: boolean; reenvio: boolean }>(`/estoque/produtos/${produtoId}/valorizacao/abertura`, { method: "POST", body: JSON.stringify(input) }, input.propriedadeId);

/** Grupos canônicos com saldo no escopo atual; aliases não são contados duas vezes. */
export const listarPartidasProduto = (produtoId: string, propriedadeId?: number | null) => req<LoteProdutoDTO[]>(`/estoque/partidas${qs({ produtoId })}`, { cache: "no-store" }, propriedadeId);

// ── Conferência rápida (ajuste sem sair do Estoque) ─────────────────────────
// Mesmo POST /estoque/ajustes do formulário de operação; aqui com `diferenca`
// (somar/retirar) e, para produto sem valor registrado, o custo documentado.
export type AjusteConferenciaInput = {
  chave?: string;
  produtoId: string; saldoEsperado: number; observacao: string;
  diferenca?: number; quantidadeContada?: number;
  custoUnitario?: number; referenciaValor?: string; evidenciaValor?: string;
  /** Produto com lotes: o lote que recebe ou perde a diferença (lote novo vai só com a validade). */
  partidas?: Array<{ partidaId: string; quantidade: number } | { validade: string | null; quantidade: number }>;
};
export type AjusteConferenciaResultado = { id: string; operacaoId: string; saldoAnterior: number; quantidadeContada: number; diferenca: number; valorTotal: number | null; custoUnitario: number | null };
export type PreviaAjusteDTO = {
  saldoAnterior: number; saldoNovo: number; diferenca: number; saldoMudou: boolean;
  /** Produto ainda sem valor registrado: a primeira entrada precisa do custo informado. */
  semBase: boolean;
  /** Produto com lotes: valor pela média do conjunto, o exato depende dos lotes. */
  estimado: boolean;
  valorTotal: number | null; custoUnitario: number | null; impedimento: string | null;
};
export const previaAjusteEstoque = (input: Pick<AjusteConferenciaInput, "produtoId" | "saldoEsperado" | "diferenca" | "quantidadeContada" | "custoUnitario" | "partidas">, signal?: AbortSignal) =>
  req<PreviaAjusteDTO>("/estoque/ajustes/previa", { method: "POST", body: JSON.stringify(input), signal });
export const confirmarAjusteConferencia = (input: AjusteConferenciaInput) =>
  req<AjusteConferenciaResultado>("/estoque/ajustes", { method: "POST", body: JSON.stringify(input) });

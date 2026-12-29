import { lerRespostaJson } from "../lib/respostaJson";
import { comPropriedade } from "../propriedadeScope";
import { mensagemErroHttp } from "../lib/erroHttp";
import type { RelatorioGerencialDTO } from "../components/relatorio-gerencial/types";
import { estadoRascunhoAtivo, prepararPublicacaoRascunho } from "./rascunhoAtivo";
import { getUsuario } from "../lib/auth";
import { removerCachesRascunhoUsuario } from "./cacheCadastroAnimal";
import { consultarRascunhoRelatorio, prepararPublicacaoRascunhoRelatorio } from "./rascunhoRelatorioAtivo";
import type { UnidadeMedida } from "../lib/unidades";
import { limparConsultasEstoque } from "../estoque/cacheConsulta";
import type { ApresentacaoEmbalagem, EmbalagemSnapshot } from "../estoque/embalagem";
import type { UnidadesProduto } from "../estoque/unidadesProduto";
import type { DistribuicaoPartida } from "../estoque/SelecaoPartidas";
import { SEM_VINCULO } from "../lib/ids";
import { reqSanidade } from "../pecuaria/rebanho/sanidade/api";
import { normalizarSnapshot } from "./lib/relatorios";

export type ProcedimentoServico = {
  id: string; tipo: "APLICACAO" | "EXAME" | "PROTOCOLO" | "TENTATIVA" | "MANEJO"; animalId: string;
  animal: { id: string; brinco: string; nome: string | null }; propriedade: { id: number; nome: string } | null;
  nome: string; dataHora: string; status: string; origem: string; valor: string | null;
  consumoMantido?: boolean;
  realizacaoMantida?: boolean;
  tipoProtocolo?: string; programacaoId?: string | null;
  vinculado: boolean; podeEditar: boolean; execucaoId: string | null; operacaoServicoId: string | null;
};
export type ConsultaProcedimentosServico = {
  servico: { id: string; numero: number; descricao: string | null; status: string; propriedadeId: number; propriedade?: { id: number; nome: string }; data?: string; valorConfirmado: string | null; totalAtribuido: string | null; disponivel: string | null };
  itens: ProcedimentoServico[]; total: number; pagina: number; limite: number; paginas: number;
};
export type FiltroProcedimentosServico = { grupo?: "VINCULADOS" | "ELEGIVEIS"; animalBusca?: string; tipo?: string; inicio?: string; fim?: string; pagina?: number; limite?: number };
export function listarProcedimentosServico(servicoId: string, propriedadeId: number, filtro: FiltroProcedimentosServico = {}, signal?: AbortSignal) {
  const params = new URLSearchParams({ propriedadeId: String(propriedadeId) });
  Object.entries(filtro).forEach(([chave, valor]) => { if (valor !== undefined && valor !== "") params.set(chave, String(valor)); });
  return reqSanidade<ConsultaProcedimentosServico>(`/servicos/${encodeURIComponent(servicoId)}/procedimentos?${params}`, { signal });
}
export function confirmarProcedimentosServico(servicoId: string, input: { propriedadeId: number; chaveIdempotencia: string; motivo: string; itens: Array<{ id: string; tipo: ProcedimentoServico["tipo"]; valor?: string | null }> }) {
  return reqSanidade<{ servicoId: string; quantidade: number; salvo: boolean; reenvio: boolean; itens?: Array<{ id: string; tipo: ProcedimentoServico["tipo"]; valor: string | null }> }>(`/servicos/${encodeURIComponent(servicoId)}/procedimentos`, { method: "POST", body: JSON.stringify(input) });
}
export function linkProcedimentoServico(item: ProcedimentoServico, retorno?: string) {
  if (item.tipo === "MANEJO" || item.tipo === "PROTOCOLO" && item.tipoProtocolo === "REPRODUTIVO") {
    const params = new URLSearchParams();
    if (item.execucaoId) params.set("participacaoId", item.execucaoId);
    if (item.programacaoId) params.set("programacaoId", item.programacaoId);
    if (item.propriedade) params.set("sitio", String(item.propriedade.id));
    if (retorno) params.set("retorno", retorno);
    return `/pecuaria/rebanho/animais/${encodeURIComponent(item.animalId)}?${params}#${item.tipoProtocolo === "REPRODUTIVO" ? "reproducao" : "sanidade"}`;
  }
  if (item.tipo === "TENTATIVA") {
    const params = new URLSearchParams({ animalId: item.animalId, tentativaId: item.id });
    if (item.propriedade) params.set("propriedadeId", String(item.propriedade.id));
    if (retorno) params.set("returnTo", retorno);
    return `/pecuaria/reproducao?${params}`;
  }
  const tipo = item.tipo === "APLICACAO" ? "aplicacao" : item.tipo === "EXAME" ? "exame" : "execucao";
  const params = new URLSearchParams({ aba: item.tipo === "APLICACAO" ? "aplicacoes" : item.tipo === "EXAME" ? "exames" : "agenda", animalId: item.animalId, detalheTipo: tipo, detalheId: item.id });
  if (item.propriedade) params.set("propriedadeId", String(item.propriedade.id));
  if (retorno) params.set("returnTo", retorno);
  return `/pecuaria/rebanho/sanidade?${params}`;
}

export type TipoConta = "BANCO" | "CAIXA" | "APLICACAO";
export type PapelParceiro = "CLIENTE" | "FORNECEDOR" | "PRESTADOR_SERVICO" | "FUNCIONARIO" | "PROPRIETARIO" | "OUTRO" | "SOCIO_CONDOMINIO";
export type TipoBancario = "CORRENTE" | "POUPANCA" | "PAGAMENTO";
export type DadosConta = {
  tipoBancario?: TipoBancario | null; agencia?: string | null; numeroConta?: string | null; digito?: string | null;
  titular?: string | null; local?: string | null; responsavel?: string | null; observacoes?: string | null; ordem?: number;
};
export type DadosParceiro = {
  papeis?: PapelParceiro[]; nomeFantasia?: string | null; pessoaContato?: string | null; telefoneWhatsapp?: boolean;
  cep?: string | null; logradouro?: string | null; numero?: string | null; complemento?: string | null;
  bairro?: string | null; cidade?: string | null; uf?: string | null; referencia?: string | null; observacoes?: string | null;
  formaPagamentoPreferida?: string | null; condicaoPagamentoPreferida?: "A_VISTA" | "A_PRAZO" | null; prazosPagamento?: number[]; intervaloPagamentoDias?: number | null;
};
export type TipoParceiro = "CLIENTE" | "FORNECEDOR" | "AMBOS" | "FUNCIONARIO" | "PROPRIETARIO" | "OUTRO";
export type ContaBase = { id: string; nome: string; tipo: TipoConta; instituicao: string | null; instituicaoIspb?: string | null; identificacao: string | null; saldoAbertura: string | null; dataSaldoAbertura: string; incluirNoSaldoGeral: boolean; ativo: boolean; propriedadeId?: number | null };
export type Conta = ContaBase & DadosConta & { saldoAtual: string | null; temMovimentos: boolean; ultimaOperacao?: { data: string; descricao: string | null; tipo: string; propriedadeId?: number } | null };
export type ParceiroBase = { id: string; nome: string; documento: string | null; tipo: TipoParceiro; telefone: string | null; email: string | null; ativo: boolean };
export type Parceiro = ParceiroBase & DadosParceiro & { referencias: number };
export type ContaInput = { propriedadeId?: number; nome: string; tipo: TipoConta; instituicao?: string | null; instituicaoIspb?: string | null; identificacao?: string | null; saldoAbertura: number; dataSaldoAbertura: string; incluirNoSaldoGeral: boolean };
export type ContaPatch = Partial<ContaInput> & DadosConta & { ativo?: boolean };
export type ParceiroInput = DadosParceiro & { nome: string; documento?: string | null; tipo?: TipoParceiro; telefone?: string | null; email?: string | null };
export type ParceiroPatch = Partial<ParceiroInput> & { ativo?: boolean };
export type GrupoCategoria = { id: string; nome: string; ativo: boolean; ordem: number; _count?: { categorias: number } };
export type Categoria = { grupoId?: string | null; grupo?: GrupoCategoria | null; id: string; nome: string; ativo: boolean; ordem: number; usoGenetico: boolean; usoSanitario?: boolean; usoNutricional?: boolean; _count?: { operacoes: number; produtos: number; itens?: number } };
export type CentroCusto = { id: string; nome: string; ativo: boolean; ordem: number; _count?: { operacoes: number; produtos: number } };
// Categoria organiza o financeiro; os tipos de uso pertencem ao Produto.
export type ProdutoCategoria = { id: string; nome: string; usoGenetico: boolean; usoSanitario?: boolean; usoNutricional?: boolean };
export type Produto = UnidadesProduto & {
  servico?: boolean;
  conteudoEmbalagem?: string | null; rotuloEmbalagem?: string | null; embalagem?: ApresentacaoEmbalagem | null;
  embalagemPropria?: ApresentacaoEmbalagem | null;
  codigoReferencia?: string | null; apresentacao?: string | null; observacao?: string | null; conservacao?: string | null; fabricanteId?: string | null; classificacaoTecnicaId?: string | null; materialGeneticoId?: string | null;
  fabricante?: import("../estoque/catalogos-api").ItemCatalogo | null; classificacaoTecnica?: import("../estoque/catalogos-api").ItemCatalogo | null;
  /** Produto adotado do catálogo (docs/produtos.md, Herança): valores efetivos acima, origem de cada campo e princípios ativos do item. */
  produtoCatalogoId?: string | null; nomeAlterado?: boolean;
  origemCampos?: Record<"nome" | "apresentacao" | "fabricante" | "classificacaoTecnica", "catalogo" | "fazenda">;
  catalogo?: { id: string; nomeCompleto: string; ativo: boolean } | null;
  principiosAtivos?: { id: string; nome: string; ordem: number }[];
  id: string; nome: string;
  usoGenetico?: boolean; usoSanitario?: boolean; usoNutricional?: boolean;
  rastrearPartidas?: boolean;
  perfilSanitario?: { carenciaLeiteHoras: number | null; carenciaCarneHoras: number | null; viaPadrao: string | null; referenciaTecnica: string | null; orientacaoUso?: string | null; tipoAplicacaoId?: string | null } | null;
  perfilNutricional?: { materiaSecaPercentual: string | null } | null;
  unidade: UnidadeMedida;
  minimoEstoque?: string | null; controlePorCaixa?: boolean; avisoReposicao?: string | null; fatorCaixa?: string | null; ativo?: boolean;
  rotuloRetirada?: string | null;
  categoriaId?: string | null; categoriaNome?: string | null;
  categoria?: ProdutoCategoria | null;
  centroCustoIds?: string[]; centrosCusto?: { id: string; nome: string; ativo: boolean }[];
  fornecedores?: { id: string; nome: string; ativo: boolean }[];
};
export type ProdutoInput = UnidadesProduto & {
  usoGenetico?: boolean; usoSanitario?: boolean; usoNutricional?: boolean; rastrearPartidas?: boolean;
  perfilSanitario?: Produto["perfilSanitario"]; perfilNutricional?: { materiaSecaPercentual: number | null };
  nome: string; unidade: UnidadeMedida;
  // Categoria obrigatória para classificação financeira. Se o produto entra no estoque quem decide é a operação.
  minimoEstoque: number | null; categoriaId: string; centroCustoIds: string[]; fornecedorIds: string[];
};
export type ModoFinanceiro = "CONTAS" | "GASTOS";
export type ConfiguracaoGastos = { modo: ModoFinanceiro; bancos: string[]; versao: string };
export const EVENTO_CONFIGURACAO_GASTOS = "terrano:configuracao-gastos-atualizada";
export type AvisoConfiguracaoGastos = { propriedadeId: number; modo: ModoFinanceiro };
export type CoberturaModosFinanceiros = { modosPorPropriedade?: Record<number, ModoFinanceiro> };
export type VinculoLiquidacao = { contaId?: string; bancoReferencia?: string };
export type LiquidacaoInput = VinculoLiquidacao & { valor: number; data: string; formaPagamento?: string; chave?: string };
export type ConfiguracoesFinanceiras = CoberturaModosFinanceiros & { propriedadeIdDestino?: number | null; gruposCategorias?: GrupoCategoria[]; contas: Conta[]; parceiros: Parceiro[]; categorias: Categoria[]; centrosCusto: CentroCusto[]; produtos: Produto[]; produtosCadastro?: Produto[] };
export type ContaHistorico = { id: string; nome: string; propriedadeId?: number };
export type ReferenciaReversao = { id: string; tipo: string; status: string; data: string; descricao: string | null };
export type MovimentoOperacao = { id: string; seq: number; contaId: string; direcao: "ENTRADA" | "SAIDA"; valor: string | null; conta: ContaHistorico };
export type TransacaoOperacao = { id: string; propriedadeId?: number; seq: number; tipo: string; status: string; data: string; valorTotal: string | null; formaPagamento: string | null; bancoReferencia?: string | null; semMovimentoConta?: boolean; movimentos: MovimentoOperacao[]; reversaoDe?: ReferenciaReversao | null; revertidaPor?: ReferenciaReversao | null; operacaoId?: string | null };
export type Liquidacao = { id: string; valor: string | null; revogadoEm?: string | null; transacao: TransacaoOperacao };
export type Compromisso = { folhaParcela?: { folhaId: string; competencia: string; pessoas: number; pendentes: number; pago: string } | null; itemFolha?: { folha: { competencia: string; propriedadeId: number } } | null; id: string; seq: number; modoFinanceiro?: ModoFinanceiro; propriedadeId?: number; parcelaImediata?: boolean; tipo: "PAGAR" | "RECEBER"; status: string; valorOriginal: string | null; valorLiquidado: string | null; saldoPendente: string | null; saldoExigivel?: string | null; dataVencimento: string; numeroParcela: number | null; totalParcelas: number | null; vencido?: boolean; parceiro: ParceiroBase | null; operacao: { id: string; numero: number; tipo: string; descricao: string | null }; liquidacoes?: Liquidacao[] };
export type ItemOperacao = { categoriaId?: string | null; categoriaNome?: string | null; centroCustoId?: string | null; centroCustoNome?: string | null; id: string; ordem: number; descricao: string; quantidade: string; unidade: string; valorUnitario: string | null; valorTotal: string | null; estocavel: boolean; produtoId: string | null; animalId?: string | null; animal?: ItemAnimalOperacao | null; embalagemSnapshot?: EmbalagemSnapshot | null; partidasSnapshot?: (DistribuicaoPartida & { quantidadeEstoque?: string })[] | null };
/** Animal de um item de compra/devolução, com onde ele está hoje (só no detalhe da operação). */
export type ItemAnimalOperacao = { id: string; brinco: string; nome: string | null; sexo: "M" | "F"; rotuloComposicao: string; aptidao: string | null; situacao?: { baixa: { tipo: string; data: string } | null; devolucao: { id: string; numero: number } | null } };
export type MovimentoEstoqueOperacao = { id: string; seq: number; tipo: string; status: string; quantidade: string; valorTotal: string | null; produtoId: string; produto?: { id: string; nome: string; unidade: UnidadeMedida }; reversaoDeId?: string | null; revertidoPor?: { id: string } | null };
export type PerdaOperacao = { movimentoId: string; produtoId: string; produtoNome: string; quantidade: string; unidade: string; sitio: { id: number; nome: string } | null; motivo: string | null; custoUnitario: string | null; valorTotal: string | null; lotes: { id: string; codigo: string; nome: string | null; validade: string | null; quantidade: string }[] };
export type MovimentoTransferencia = { id: string; seq: number; tipo: string; status: string; data: string; reversaoDeId: string | null };
export type PontaTransferencia = MovimentoTransferencia & { sitio: { id: number; nome: string } | null; lotes: (PerdaOperacao["lotes"][number] & { partidaId: string })[]; reversao: MovimentoTransferencia | null };
export type TransferenciaOperacao = { produtoId: string; produtoNome: string; quantidade: string; unidade: string; motivo: string | null; custoUnitario: string | null; valorTotal: string | null; origem: PontaTransferencia; destino: PontaTransferencia | null };
export type DocumentoFinanceiro = { id: string; tipo: string; nome: string; numero: string | null; mimeType: string | null; tamanhoBytes: number | null };
export type RascunhoOperacao = { id: string; propriedadeId?: number; dados: { formulario?: Record<string, unknown>; operacao?: Record<string, unknown> }; versao: number; updatedAt: string; documentos: DocumentoFinanceiro[] };
export type SimulacaoParcelas = { totalOperacao: string; valorPagoAgora: string; saldoAPrazo: string; parcelas: { valor: string; dataVencimento: string }[] };
export type ResumoCancelamento = { compromissos: { id: string; numeroParcela: number | null; status: string; valorOriginal: string | null; valorLiquidado: string | null; saldoExigivel: string | null }[]; transacoes: { id: string; propriedadeId?: number; seq: number; tipo: string; data: string; valorTotal: string | null; movimentos: (MovimentoOperacao & { direcaoInversa: "ENTRADA" | "SAIDA" })[] }[]; estoque: { id: string; produtoId: string; produtoNome: string; quantidade: string; unidade: string; tipo: string }[]; impactosPorConta: { conta: ContaHistorico; entrada: string | null; saida: string | null }[]; documentosPreservados: number };
export type ComposicaoComercial = { versao: number; descontoComercial: string; itens: { ordem: number; bruto: string; desconto: string; liquido: string; elegivel: boolean }[]; logistica: { valor: string; descricao: string; categoriaId?: string; centroCustoId?: string } | null };
export type Operacao = { modoFinanceiro?: ModoFinanceiro; composicaoComercial?: ComposicaoComercial | null; /** Compra de animais: como o preço foi combinado; nulo nas compras anteriores ao registro. */ precoAnimais?: "CABECA" | "KG" | "ARROBA" | "LOTE" | null; propriedadeId?: number; procedimentosServico?: ProcedimentoServico[]; pagamentoFolha?: import("./folha/api").DetalhePagamentoFolha | null; preparacaoFolha?: import("./folha/api").DetalhePreparacaoFolha | null; categoriaNome?: string | null; id: string; numero: number; tipo: string; status: string; data: string; descricao: string | null; valorTotal: string | null; parceiro: ParceiroBase | null; parceiroId?: string | null; categoriaId?: string | null; centroCustoId?: string | null; centroCusto?: { id: string; nome: string } | null; corrigeOperacaoId?: string | null; corrigeOperacao?: { id: string; numero: number; descricao: string | null } | null; correcoes?: { id: string; numero: number; descricao: string | null; status: string }[]; itens: ItemOperacao[]; compromissos: Compromisso[]; transacoes: TransacaoOperacao[]; movimentosEstoque: MovimentoEstoqueOperacao[]; perdas?: PerdaOperacao[]; transferencias?: TransferenciaOperacao[]; documentos: DocumentoFinanceiro[]; resumoCancelamento?: ResumoCancelamento };
export type OperacaoConciliadaFolha = { id: string; numero: number; valor: string };
export type MovimentoConta = { id: string; seq: number; contaId?: string; direcao: "ENTRADA" | "SAIDA"; valor: string; transacao: { id: string; propriedadeId?: number; seq: number; tipo: string; status: string; data: string; descricao: string | null; formaPagamento: string | null; parceiro: ParceiroBase | null; operacao: { id: string; numero: number; descricao: string | null; tipo: string } | null; operacoesFolha?: OperacaoConciliadaFolha[]; reversaoDe?: { id?: string; tipo: string; descricao?: string | null; operacaoId?: string | null } | null } };
export type BaseFinanceira = {
  operacoes: { total: number; estados: Record<string, number>; comEstoque: number; semParceiro: number; semEfeitos: number };
  compromissos: { total: number; estados: Record<string, number> };
  transacoes: { total: number; estados: Record<string, number>; estornos: number; avulsas: number; comLiquidacao: number; semMovimentos: number; transferenciasIncompletas: number };
  movimentos: { total: number; confirmados: number; revertidos: number; estornos: number };
  volumeEconomico: string;
  porTipo: { tipo: string; valor: string }[];
  vinculosAusentes: { transacaoId: string; transacaoSeq: number; operacaoId: string | null; operacaoNumero: number | null; motivo: string }[];
};
export type DashboardFinanceiro = { periodo: { inicio: string; fim: string }; saldoGeral: string | null; gastosContratados?: string; contas: Conta[]; realizado: { entradas: string; saidas: string; resultado: string }; fluxo: { data: string; entradas: string; saidas: string }[]; compromissos: { aPagar: string; aReceber: string }; proximosCompromissos: Compromisso[]; base: BaseFinanceira; despesasPorCategoria: { categoriaId: string | null; categoria: string; valor: string }[] };
export type RegimeRelatorioFinanceiro = "ambos" | "realizado" | "previsto";
export type ConfiguracaoRelatorioFinanceiro = { nome: string; dataInicio: string; dataFim: string; regime: RegimeRelatorioFinanceiro; tipos: string[]; status: string[]; centroCustoIds: (string | typeof SEM_VINCULO)[]; parceiroIds: (string | typeof SEM_VINCULO)[]; categoriaIds: (string | typeof SEM_VINCULO)[]; grupoIds: (string | typeof SEM_VINCULO)[] };
export type RascunhoRelatorioFinanceiro = { id: string; configuracao: Partial<ConfiguracaoRelatorioFinanceiro>; versao: number; updatedAt: string };
export type RelatorioFinanceiro = { id: string; nome: string; status: "PROCESSANDO" | "CONCLUIDO" | "FALHOU"; parametros: ConfiguracaoRelatorioFinanceiro; propriedadeId: number; propriedade: string; autor: string; geradoEm: string; concluidoEm: string | null; erro: string | null };
export type LinhaComposicaoRelatorio = { operacaoId: string; operacaoNumero: number | null; data: string; tipo: string; status: string; descricao: string | null; item: string | null; quantidade: string | null; unidade: string | null; parceiro: string | null; categoriaId: string | null; categoria: string; centroCusto: string; grupo: string; valor: string };
export type TotalGrupoRelatorio = { nome: string; total: string; pct: number };
/** Snapshot já convertido para o formato 2 (`normalizarSnapshot`); o formato 1
 * (custeio × investimento) chega do servidor e é lido como grupos. */
export type SnapshotRelatorioFinanceiro = {
  versao: 2; dadosBancariosOcultos?: true; nome: string; geradoEm: string; autor: string; propriedade: { id: number; nome: string } | null;
  configuracao: ConfiguracaoRelatorioFinanceiro;
  filtros: { tipos: string[]; status: string[]; centrosCusto: string[]; parceiros: string[]; categorias: string[]; grupos: string[] };
  gerencial: RelatorioGerencialDTO;
  composicao: {
    linhas: LinhaComposicaoRelatorio[]; totalLinhas: number; truncado: boolean;
    porTipo: { tipo: string; rotulo: string; operacoes: number; total: string }[];
    despesas: { total: string; porGrupo: TotalGrupoRelatorio[]; porCategoria: TotalGrupoRelatorio[]; porCentro: TotalGrupoRelatorio[] };
  };
};
export type RelatorioFinanceiroDetalhe = RelatorioFinanceiro & { snapshot: SnapshotRelatorioFinanceiro | null };

export type SaldoNegativo = { propriedadeId: number; contaId: string; saldoAtual: string; valorPagamento: string; saldoProjetado: string; token: string };
export type ContasSemelhantes = {
  token: string;
  propriedadeNome: string;
  contas: Array<{
    id: string;
    nome: string;
    instituicao: string;
    agencia: string;
    numeroConta: string;
    digito: string | null;
    ativo: boolean;
    correspondencia: "MESMA_IDENTIDADE" | "DIGITO_AUSENTE";
  }>;
};

/** Erro da API financeira: `campo` indica o input ao qual a mensagem se refere. */
export class ApiError extends Error {
  /** Conflito de nome na adoção de item do catálogo: o produto da fazenda que já usa o nome (docs/produtos.md, Adoção). */
  constructor(message: string, public status: number, public code?: string, public campo?: string, public produtoExistente?: { id: string; nome: string }, public saldoNegativo?: SaldoNegativo, public contasSemelhantes?: ContasSemelhantes, public saldos?: { itemId: string; emAberto: string }[]) { super(message); this.name = "ApiError"; }
}

async function req<T>(path: string, init?: RequestInit, propriedadeId?: number | null): Promise<T> {
  const headers = comPropriedade({ ...(init?.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}), ...((init?.headers as Record<string, string>) ?? {}) });
  if (propriedadeId === null) delete headers["X-Propriedade-Id"];
  else if (propriedadeId !== undefined) headers["X-Propriedade-Id"] = String(propriedadeId);
  const resposta = await fetch(`/api${path}`, {
    ...(!init?.method || init.method === "GET" ? { cache: "no-store" as const } : {}),
    ...init,
    headers,
  }).catch((erro: unknown) => {
    if (erro instanceof Error && erro.name === "AbortError") throw erro;
    throw new ApiError("Falha de conexão. Confira sua internet e tente novamente.", 0);
  });
  const corpo = await lerRespostaJson(resposta, init?.method).catch((erro: unknown) => {
    if (erro instanceof Error && erro.name !== "AbortError") throw new ApiError(erro.message, 0);
    throw erro;
  });
  if (!resposta.ok) throw new ApiError(typeof corpo.error === "string" ? corpo.error : mensagemErroHttp(resposta.status), resposta.status, corpo.code, corpo.campo, corpo.produtoExistente, corpo.saldoNegativo, corpo.contasSemelhantes, corpo.saldos);
  return corpo as T;
}

export { req as requisicaoComSitio };

export type SugestaoCep = { cep: string; logradouro?: string; bairro?: string; cidade?: string; uf?: string };
export const buscarCep = (q: string, signal?: AbortSignal) => req<{ origem: "local" | "viacep"; sugestoes: SugestaoCep[] }>(`/financeiro/ceps?q=${encodeURIComponent(q)}`, { signal });

export type LancamentoRealizado = {
  propriedadeId?: number;
  id: string; seq: number; transacaoId: string; contaId: string | null; movimentoId: string | null;
  conta: { nome: string; propriedadeId?: number } | null;
  direcao: "ENTRADA" | "SAIDA"; valor: string; campo: "entradas" | "saidas"; valorRealizado: string;
  transacao: { id: string; seq: number; data: string; tipo: string; status: string; descricao: string | null; bancoReferencia: string | null; semMovimentoConta?: boolean; parceiro: { nome: string } | null; operacao: { id: string; numero: number } | null; operacoesFolha?: OperacaoConciliadaFolha[]; reversaoDe: { tipo: string } | null };
};
export const listarLancamentosRealizados = (inicio: string, fim: string) => req<LancamentoRealizado[]>(`/financeiro/lancamentos-realizados?${new URLSearchParams({ inicio, fim })}`);

type OperacaoLancamentoBalanco = { id: string; numero: number; descricao: string | null; tipo: string; valorTotal: string };

export type LancamentoBalanco = {
  id: string;
  seq: number;
  data: string;
  status: "CONFIRMADA" | "REVERTIDA";
  propriedadeId: number;
  tipo: "PAGAMENTO" | "RECEBIMENTO" | "REVERSAO";
  campo: "entradas" | "saidas";
  valorRealizado: string;
  descricao: string | null;
  bancoReferencia: string | null;
  parceiro: { nome: string } | null;
  reversaoDeId: string | null;
  parcelas: { id: string; numeroParcela: number | null; totalParcelas: number | null; parcelaImediata: boolean; valorOriginal: string; valorLiquidado: string }[];
  operacao: OperacaoLancamentoBalanco | null;
  operacoesFolha?: OperacaoConciliadaFolha[];
};

export type DetalheLancamentoBalanco = {
  lancamento: LancamentoBalanco;
  historico: LancamentoBalanco[];
  operacao: (OperacaoLancamentoBalanco & { status: "RASCUNHO" | "CONFIRMADA" | "CANCELADA"; valorRealizado: string; saldoPendente: string }) | null;
};

export type OrdemBalanco = "data" | "valor" | "operacao";
export type FiltrosBalanco = {
  pagina: number;
  busca?: string;
  banco?: string;
  tipo?: LancamentoBalanco["tipo"];
  ordem?: OrdemBalanco;
  direcao?: "asc" | "desc";
  linha?: string;
};

export type TotaisBalanco = { entradas: string; saidas: string };
export type PontoBalanco = TotaisBalanco & { data: string };
export type ConsultaBalanco = {
  itens: LancamentoBalanco[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPeriodo: number;
  bancos: string[];
  totais: TotaisBalanco;
  serie: PontoBalanco[];
};

export function listarLancamentosBalanco(inicio: string, fim: string, propriedadeId: number | null, filtros: FiltrosBalanco, signal?: AbortSignal) {
  const { pagina, ...opcionais } = filtros;
  const parametros = new URLSearchParams({ inicio, fim, visao: "balanco", pagina: String(pagina) });
  for (const [chave, valor] of Object.entries(opcionais)) {
    if (valor) parametros.set(chave, valor);
  }
  return req<ConsultaBalanco>(`/financeiro/lancamentos-realizados?${parametros}`, { signal, cache: "no-store" }, propriedadeId);
}

export const obterDetalheLancamentoBalanco = (id: string, propriedadeId: number | null, signal?: AbortSignal) =>
  req<DetalheLancamentoBalanco>(`/financeiro/lancamentos-realizados/${encodeURIComponent(id)}`, { signal, cache: "no-store" }, propriedadeId);

export type ResumoDashboardFinanceiro = Omit<DashboardFinanceiro, "base">;
export function obterDashboardFinanceiro(inicio: string, fim: string, opcoes: { base: false }): Promise<ResumoDashboardFinanceiro>;
export function obterDashboardFinanceiro(inicio?: string, fim?: string): Promise<DashboardFinanceiro>;
export function obterDashboardFinanceiro(inicio?: string, fim?: string, opcoes?: { base: false }) {
  const parametros = new URLSearchParams(inicio && fim ? { inicio, fim } : {});
  if (opcoes?.base === false) parametros.set("base", "0");
  return req<ResumoDashboardFinanceiro>(`/financeiro/dashboard${parametros.size ? `?${parametros}` : ""}`);
}
type RecorteProdutosConfiguracao = "nenhum" | "cadastro";

export type ConfiguracaoVisaoGeral = CoberturaModosFinanceiros & { categorias: Pick<Categoria, "id" | "nome">[] };

export function obterConfiguracoesFinanceiras(propriedadeId: number | null | undefined, signal: AbortSignal | undefined, recorte: "visao-geral"): Promise<ConfiguracaoVisaoGeral>;
export function obterConfiguracoesFinanceiras(propriedadeId?: number | null, signal?: AbortSignal, recorte?: RecorteProdutosConfiguracao): Promise<ConfiguracoesFinanceiras>;
export async function obterConfiguracoesFinanceiras(
  propriedadeId?: number | null, signal?: AbortSignal, recorte?: RecorteProdutosConfiguracao | "visao-geral",
) {
  if (recorte === "visao-geral") {
    return req<ConfiguracaoVisaoGeral>("/financeiro/configuracoes?visao=geral&produtos=nenhum", { signal }, propriedadeId);
  }
  const consulta = recorte ? `?produtos=${recorte}` : "";
  const dados = await req<Omit<ConfiguracoesFinanceiras, "produtos"> & { produtos?: Produto[] }>(
    `/financeiro/configuracoes${consulta}`, { signal }, propriedadeId,
  );
  return { ...dados, produtos: dados.produtos ?? dados.produtosCadastro?.filter(p => p.ativo !== false) ?? [] };
}
export const obterCoberturaModosFinanceiros = (signal?: AbortSignal) => req<CoberturaModosFinanceiros & { modosHistoricos?: Record<number, ModoFinanceiro> }>("/financeiro/configuracao-gastos/cobertura", { signal, cache: "no-store" }, null);
export const obterConfiguracaoGastos = (propriedadeId?: number, signal?: AbortSignal) => req<ConfiguracaoGastos>("/financeiro/configuracao-gastos", { signal }, propriedadeId);
export const atualizarConfiguracaoGastos = (input: { modo: ModoFinanceiro; bancos?: string[]; versaoEsperada: string }, propriedadeId: number) => req<ConfiguracaoGastos>("/financeiro/configuracao-gastos", {
  method: "PATCH", body: JSON.stringify(input),
}, propriedadeId).then((configuracao) => {
  const aviso: AvisoConfiguracaoGastos = { propriedadeId, modo: configuracao.modo };
  window.dispatchEvent(new CustomEvent(EVENTO_CONFIGURACAO_GASTOS, { detail: aviso }));
  try {
    localStorage.setItem(EVENTO_CONFIGURACAO_GASTOS, JSON.stringify({ ...aviso, versao: configuracao.versao }));
  } catch {
    // O aviso na própria aba funciona também quando o navegador bloqueia armazenamento.
  }
  return configuracao;
});
export const listarOperacoes = (filtros?: { inicio?: string; fim?: string }) => {
  const query = new URLSearchParams(Object.entries(filtros ?? {}).filter(([, valor]) => !!valor) as [string, string][]).toString();
  return req<Operacao[]>(`/financeiro/operacoes${query ? `?${query}` : ""}`);
};
export async function obterOperacao(id: string) {
  const operacao = await req<Operacao>(`/financeiro/operacoes/${id}`);
  if (!operacao || typeof operacao.id !== "string" || ![operacao.itens, operacao.transacoes, operacao.compromissos, operacao.documentos, operacao.movimentosEstoque].every(Array.isArray)) {
    throw new ApiError("Não foi possível carregar os dados da operação. Tente novamente.", 502);
  }
  return operacao;
}
export const listarCompromissos = (periodo?: { inicio: string; fim: string }) => req<Compromisso[]>(`/financeiro/compromissos${periodo?.inicio && periodo.fim ? `?${new URLSearchParams(periodo)}` : ""}`);
export async function listarContasAtivas(propriedadeId: number | null, signal: AbortSignal) {
  const contas = await req<Conta[]>("/financeiro/contas", { signal }, propriedadeId);
  if (!Array.isArray(contas)) throw new ApiError("Não foi possível carregar as contas financeiras.", 502);
  return contas;
}
export const obterExtratoConta = (id: string) => req<MovimentoConta[]>(`/financeiro/contas/${id}/extrato`);
export const criarOperacao = (input: unknown, propriedadeId?: number) => req<Operacao>("/financeiro/operacoes", { method: "POST", body: JSON.stringify(input) }, propriedadeId).finally(limparConsultasEstoque);
export type AjusteEstoqueInput = { chave?: string; produtoId: string; quantidadeContada: number; saldoEsperado: number; contagemEmbalagem?: { quantidade: number; unidade: import("../lib/unidades").UnidadeMedida; fator: string }; observacao: string; centroCustoId?: string | null; partidas?: Array<{ partidaId?: string; codigo?: string; nome?: string; validade?: string | null; cienciaValidadeDesconhecida?: boolean; quantidade: number }> };
export type AjusteEstoqueResultado = { id: string; operacaoId: string; saldoAnterior: number; quantidadeContada: number; diferenca: number };
/** Ajuste por contagem de estoque: o servidor recalcula o saldo, recusa (CONFLITO/409) se ele mudou desde `saldoEsperado` e cria a Operacao AJUSTE_ESTOQUE + movimento físico. */
export const registrarAjusteEstoque = (input: AjusteEstoqueInput) => req<AjusteEstoqueResultado>("/estoque/ajustes", { method: "POST", body: JSON.stringify(input) }).finally(limparConsultasEstoque);
export const simularParcelasOperacao = (input: unknown) => req<SimulacaoParcelas>("/financeiro/operacoes/simulacao-parcelas", { method: "POST", body: JSON.stringify(input) });
// As quatro chamadas abaixo publicam o resultado em `rascunhoAtivo`, que alimenta
// o atalho "Trabalho ativo" da sidebar e a própria tela de operações.
export const obterRascunhoOperacao = (propriedadeId?: number) => {
  const publicar = prepararPublicacaoRascunho("leitura");
  return req<RascunhoOperacao | null>("/financeiro/operacoes/rascunho", undefined, propriedadeId).then(publicar);
};
export const salvarRascunhoOperacao = (dados: unknown, versao?: number, propriedadeId?: number) => {
  const publicar = prepararPublicacaoRascunho("escrita");
  return req<RascunhoOperacao>("/financeiro/operacoes/rascunho", { method: "PUT", body: JSON.stringify({ dados, versao }) }, propriedadeId).then(publicar);
};
export const descartarRascunhoOperacao = (propriedadeId?: number) => {
  const usuarioId = getUsuario()?.id;
  const { rascunho, recuperacao } = estadoRascunhoAtivo();
  const destino = propriedadeId ?? recuperacao?.propriedadeId ?? rascunho?.propriedadeId;
  const rascunhoId = destino == null || rascunho?.propriedadeId === destino ? rascunho?.id : undefined;
  const publicar = prepararPublicacaoRascunho("escrita");
  return req<void>("/financeiro/operacoes/rascunho", { method: "DELETE" }, destino).then(() => { removerCachesRascunhoUsuario(usuarioId, rascunhoId); publicar(null); });
};
export const confirmarRascunhoOperacao = (versao?: number, chave?: string, cienciaSaldoNegativo?: string, propriedadeId?: number) => {
  const usuarioId = getUsuario()?.id;
  const { rascunho } = estadoRascunhoAtivo();
  const rascunhoId = propriedadeId == null || rascunho?.propriedadeId === propriedadeId ? rascunho?.id : undefined;
  const publicar = prepararPublicacaoRascunho("escrita");
  return req<Operacao>("/financeiro/operacoes/rascunho/confirmacao", { method: "POST", body: JSON.stringify({ versao, chave, cienciaSaldoNegativo }) }, propriedadeId).finally(limparConsultasEstoque).then((operacao) => { removerCachesRascunhoUsuario(usuarioId, rascunhoId); publicar(null); return operacao; });
};
export const listarRelatoriosFinanceiros = () => req<RelatorioFinanceiro[]>("/financeiro/relatorios");
export const obterRascunhoRelatorioFinanceiro = () =>
  consultarRascunhoRelatorio(() => req<RascunhoRelatorioFinanceiro | null>("/financeiro/relatorios/rascunho"));
export const salvarRascunhoRelatorioFinanceiro = (configuracao: Partial<ConfiguracaoRelatorioFinanceiro>, versao?: number) => {
  const publicar = prepararPublicacaoRascunhoRelatorio("escrita");
  return req<RascunhoRelatorioFinanceiro>("/financeiro/relatorios/rascunho", { method: "PUT", body: JSON.stringify({ configuracao, versao }) }).then(publicar);
};
export const descartarRascunhoRelatorioFinanceiro = () => {
  const publicar = prepararPublicacaoRascunhoRelatorio("escrita");
  return req<void>("/financeiro/relatorios/rascunho", { method: "DELETE" }).then(() => { publicar(null); });
};
export const gerarRelatorioFinanceiro = (configuracao: ConfiguracaoRelatorioFinanceiro, versaoRascunho?: number) => {
  const publicar = prepararPublicacaoRascunhoRelatorio("escrita");
  return req<RelatorioFinanceiro>("/financeiro/relatorios", { method: "POST", body: JSON.stringify({ configuracao, versaoRascunho }) }).then((relatorio) => {
    if (versaoRascunho) publicar(null);
    return relatorio;
  });
};
export const obterRelatorioFinanceiro = (id: string) => req<RelatorioFinanceiroDetalhe>(`/financeiro/relatorios/${id}`)
  .then((relatorio) => ({ ...relatorio, snapshot: relatorio.snapshot && normalizarSnapshot(relatorio.snapshot) }));
export async function baixarRelatorioFinanceiro(id: string) {
  const resposta = await fetch(`/api/financeiro/relatorios/${id}/download`, { headers: comPropriedade(), cache: "no-store" });
  if (!resposta.ok) { const corpo = await resposta.json().catch(() => ({})); throw new ApiError(corpo.error ?? `Erro HTTP ${resposta.status}`, resposta.status); }
  return resposta.blob();
}
/** Baixa o PDF guardado e entrega ao navegador como download. */
export async function salvarPdfRelatorioFinanceiro(relatorio: Pick<RelatorioFinanceiro, "id" | "nome">, downloadVigente?: () => boolean) {
  if (downloadVigente && !downloadVigente()) throw new Error("Confira o modo financeiro do sítio antes de baixar o relatório.");
  const pdf = await baixarRelatorioFinanceiro(relatorio.id);
  if (downloadVigente && !downloadVigente()) throw new Error("O modo financeiro do sítio mudou. Tente baixar o relatório novamente.");
  const url = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = url; link.download = `${relatorio.nome}.pdf`;
  document.body.appendChild(link); link.click(); link.remove();
  // Revogar no mesmo tick cancela o download em alguns navegadores.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type UploadIntent = { uploadToken: string; uploadUrl: string; headers: Record<string, string>; expiresAt: string } | { documento: DocumentoFinanceiro };

async function sha256(arquivo: File) {
  const digest = await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function enviarDocumentoDireto(intencaoPath: string, confirmacaoPath: string, input: { arquivo: File; tipo: string; numero?: string }, propriedadeId?: number) {
  const intent = await req<UploadIntent>(intencaoPath, { method: "POST", body: JSON.stringify({
    tipo: input.tipo, nome: input.arquivo.name, numero: input.numero || null, mimeType: input.arquivo.type || "application/octet-stream",
    tamanhoBytes: input.arquivo.size, sha256: await sha256(input.arquivo),
  }) }, propriedadeId);
  if ("documento" in intent) return intent.documento;
  const envio = await fetch(intent.uploadUrl, { method: "PUT", headers: intent.headers, body: input.arquivo });
  if (!envio.ok) throw new ApiError("Não foi possível enviar o arquivo ao armazenamento", envio.status);
  return req<DocumentoFinanceiro>(confirmacaoPath, { method: "POST", body: JSON.stringify({ uploadToken: intent.uploadToken }) }, propriedadeId);
}

export const anexarDocumentoRascunho = (input: { arquivo: File; tipo: string; numero?: string }, propriedadeId?: number) =>
  enviarDocumentoDireto("/financeiro/operacoes/rascunho/documentos/intencao", "/financeiro/operacoes/rascunho/documentos/confirmacao-upload", input, propriedadeId);
export const removerDocumentoRascunho = (id: string, propriedadeId?: number) =>
  req<void>(`/financeiro/operacoes/rascunho/documentos/${id}`, { method: "DELETE" }, propriedadeId);
export const atualizarDocumentoRascunho = (id: string, input: { tipo?: string; numero?: string | null }, propriedadeId?: number) => req<DocumentoFinanceiro>(`/financeiro/operacoes/rascunho/documentos/${id}`, { method: "PATCH", body: JSON.stringify(input) }, propriedadeId);
export const anexarDocumentoOperacao = (operacaoId: string, input: { arquivo: File; tipo: string; numero?: string }, propriedadeId?: number) =>
  enviarDocumentoDireto(`/financeiro/operacoes/${operacaoId}/documentos/intencao`, `/financeiro/operacoes/${operacaoId}/documentos/confirmacao-upload`, input, propriedadeId);
export const estornarOperacao = (id: string, motivo: string, propriedadeId?: number) => req<Operacao>(`/financeiro/operacoes/${id}/estorno`, { method: "POST", body: JSON.stringify({ motivo }) }, propriedadeId).finally(limparConsultasEstoque);
export const estornarTransacao = (id: string, motivo: string, propriedadeId?: number) => req<TransacaoOperacao>(`/financeiro/transacoes/${id}/estorno`, { method: "POST", body: JSON.stringify({ motivo }) }, propriedadeId);
export const liquidarCompromisso = (id: string, input: LiquidacaoInput, propriedadeId?: number) => req(`/financeiro/compromissos/${id}/liquidacoes`, {
  method: "POST", body: JSON.stringify(input),
}, propriedadeId);
export type TransacaoAvulsa = Omit<TransacaoOperacao, "movimentos" | "revertidaPor"> & {
  propriedadeId: number; descricao: string | null; parceiro: Pick<ParceiroBase, "id" | "nome"> | null;
  reversaoDeId?: string | null; revertidaPor?: { id: string } | null;
};
export type ConsultaTransacaoAvulsa = { itens: TransacaoAvulsa[]; total: number };
export function listarTransacoesAvulsas(filtros: { pagina?: number; busca?: string; inicio?: string; fim?: string; transacao?: string }, signal?: AbortSignal) {
  const query = new URLSearchParams(Object.entries(filtros).filter(([, valor]) => valor != null && valor !== "").map(([chave, valor]) => [chave, String(valor)]));
  return req<ConsultaTransacaoAvulsa>(`/financeiro/transacoes?${query}`, { signal });
}
export type TransacaoAvulsaInput = VinculoLiquidacao & { tipo: "PAGAMENTO" | "RECEBIMENTO"; chave?: string; valor: number; data: string; descricao: string; parceiroId?: string; formaPagamento?: string };
export const criarTransacaoAvulsa = (input: TransacaoAvulsaInput, propriedadeId?: number) => req<TransacaoOperacao>("/financeiro/transacoes", {
  method: "POST", body: JSON.stringify(input),
}, propriedadeId);
type ConfirmacaoContaSemelhante = { confirmacaoContaSemelhante?: string };
export const criarConta = (input: ContaInput & DadosConta & ConfirmacaoContaSemelhante) => req<Conta>("/financeiro/contas", { method: "POST", body: JSON.stringify(input) });
export const atualizarConta = (id: string, input: ContaPatch & ConfirmacaoContaSemelhante, propriedadeId?: number | null) => req<Conta>(`/financeiro/contas/${id}`, { method: "PATCH", body: JSON.stringify(input) }, propriedadeId ?? undefined);
export const criarParceiro = (input: ParceiroInput) => req<Parceiro>("/financeiro/parceiros", { method: "POST", body: JSON.stringify(input) });
export const atualizarParceiro = (id: string, input: ParceiroPatch) => req<Parceiro>(`/financeiro/parceiros/${id}`, { method: "PATCH", body: JSON.stringify(input) });
export type CategoriaInput = { grupoId: string; nome: string; ordem?: number; usoGenetico?: boolean; usoSanitario?: boolean; usoNutricional?: boolean };
export type CentroCustoInput = { nome: string; ordem?: number };
export const criarCategoria = (input: CategoriaInput) => req<Categoria>("/financeiro/categorias", { method: "POST", body: JSON.stringify(input) });
export const atualizarCategoria = (id: string, input: Partial<CategoriaInput> & { ativo?: boolean }) => req<Categoria>(`/financeiro/categorias/${id}`, { method: "PATCH", body: JSON.stringify(input) });
export const criarCentroCusto = (input: CentroCustoInput) => req<CentroCusto>("/financeiro/centros-custo", { method: "POST", body: JSON.stringify(input) });
export const atualizarCentroCusto = (id: string, input: Partial<CentroCustoInput> & { ativo?: boolean }) => req<CentroCusto>(`/financeiro/centros-custo/${id}`, { method: "PATCH", body: JSON.stringify(input) });
export const criarProduto = (input: ProdutoInput) => req<Produto>("/financeiro/produtos", { method: "POST", body: JSON.stringify(input) }).finally(limparConsultasEstoque);
export const atualizarProduto = (id: string, input: Partial<ProdutoInput> & { ativo?: boolean }) => req<Produto>(`/financeiro/produtos/${id}`, { method: "PATCH", body: JSON.stringify(input) }).finally(limparConsultasEstoque);
export const transferir = (input: unknown) => req("/financeiro/transferencias", { method: "POST", body: JSON.stringify(input) });

export type MovimentoGeral = MovimentoConta & { contaId: string; conta: { id: string; nome: string; instituicao: string | null; propriedadeId?: number | null } };
export const obterExtratoGeral = (signal?: AbortSignal) => req<MovimentoGeral[]>("/financeiro/extrato-geral", { signal });

export type AnaliseCategorias = {
  base: string; total: string;
  categorias: { categoria: string; valor: string }[];
  linhas: { categoriaId?: string | null; operacaoId: string | null; propriedadeId?: number; propriedadeIdConta?: number | null; contaId?: string | null; movimentoId?: string | null; transacaoId?: string; semMovimentoConta?: boolean; descricao: string | null; data: string; categoria: string; centroCusto: string; valor: string }[];
};
export const obterAnaliseCategorias = (filtros: Record<string, string>) => req<AnaliseCategorias>(`/financeiro/analise-categorias?${new URLSearchParams(Object.entries(filtros).filter(([, v]) => v !== ""))}`);

export type GrupoCategoriaInput = { nome: string; ordem?: number };
export const criarGrupoCategoria = (input: GrupoCategoriaInput) => req<GrupoCategoria>("/financeiro/grupos-categorias", { method: "POST", body: JSON.stringify(input) });
export const atualizarGrupoCategoria = (id: string, input: Partial<GrupoCategoriaInput> & { ativo?: boolean }) => req<GrupoCategoria>(`/financeiro/grupos-categorias/${id}`, { method: "PATCH", body: JSON.stringify(input) });

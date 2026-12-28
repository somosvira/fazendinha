import type { PartoEntrada } from "./reproducao/IdentificarParto";
import type { PartoInput } from "./reproducao/api";
// Tipos que espelham os DTOs de server/src/services/pecuaria/rebanho/{mappers,schemas,animais,lotes,racas,motivos,painel}.ts.
// Não inventar campos aqui sem conferir o contrato do backend primeiro.

export type Sexo = "F" | "M";
/** Referência leve a uma categoria configurável (CategoriaAnimal) — id + nome. */
export type CategoriaRef = { id: string; nome: string };
export type CategoriaOrigem = "AUTOMATICA" | "MANUAL" | "SEM_CATEGORIA";
export type Aptidao = "LEITE" | "CORTE" | "REPRODUCAO";
export type PapelReprodutivo = "NENHUM" | "RECEPTORA" | "DOADORA";
export type Origem = "NASCIDO" | "COMPRADO";
export type Situacao = "ATIVO" | "BAIXADO";
export type TipoBaixa = "VENDA" | "ABATE" | "MORTE" | "DOACAO" | "EXTRAVIO" | "NAO_DETERMINADO" | "CADASTRO_INDEVIDO" | "COMPRA_ESTORNADA";
export type ClasseMotivoBaixa = "DESCARTE_VOLUNTARIO" | "DESCARTE_INVOLUNTARIO" | "MORTE";
export type PeriodoGmd = 30 | 90 | 180 | 365 | "entrada";
export type TipoPesagem = "NASCIMENTO" | "ENTRADA" | "DESMAMA" | "ROTINA" | "SAIDA" | "PARTO" | "SECAGEM";
export type OrigemPesagem = "MANUAL" | "BALANCA";

export type PropriedadeRef = { id: number; nome: string };
export type LoteRef = { id: string; nome: string };

export type AnimalResumo = {
  contextoCartao?: {
    situacaoReprodutiva?: string | null;
    produtivo: AnimalFicha["contextoProdutivo"];
    ocorrencias: Array<{id:string;nome:string;inicio:string}>;
  };
  papelReprodutivoEstado?: "CONHECIDO" | "DESCONHECIDO" | "CONFLITO";
  identificacaoProvisoria?: boolean;
  id: string;
  brinco: string;
  nome: string | null;
  sexo: Sexo;
  /** categoria que vale hoje: manual aberta, se houver, senão a calculada pelas regras */
  categoria: CategoriaRef | null;
  categoriaOrigem: CategoriaOrigem;
  /** o que as regras dariam — difere de `categoria` quando há troca manual */
  categoriaCalculada: CategoriaRef | null;
  idadeMeses: number;
  /** true quando idade/categoria foram calculadas na data da baixa (animal baixado) em vez de hoje */
  idadeNaBaixa: boolean;
  dataNascimento: string;
  nascimentoEstimado?: boolean;
  dataEntrada: string;
  origem: Origem;
  propriedade: PropriedadeRef | null;
  lote: LoteRef | null;
  aptidao: Aptidao | null;
  papelReprodutivo: PapelReprodutivo | null;
  composicaoRotulo: string;
  ultimoPeso: { kg: number; data: string } | null;
  situacao: Situacao;
  gmdRecente: number | null;
  noLocalDesde: string | null;
  baixa: { data: string; tipo: TipoBaixa } | null;
};

export type FracaoRaca = { sigla: string; fracao64: number };
export type OrigemComposicao = "INFORMADA" | "CALCULADA";
/** Item da composição na ficha: traz o id e a situação da raça (inativa continua editável). */
export type ItemComposicaoFicha = FracaoRaca & { racaId: string; nome: string; racaAtiva: boolean; origem: OrigemComposicao; fracaoCalculada64: number };

/** v2 · Genética: mãe/pai na ficha do animal — animal nosso ou genitor externo. */
export type FiliacaoLadoDTO =
  | { tipo: "ANIMAL"; id: string; nome: string | null; sexo: Sexo; brinco: string; baixado: boolean }
  | { tipo: "EXTERNO"; id: string; nome: string; codigo: string | null; fornecedor: string | null };

export type HistoricoLocalizacao = {
  id: string;
  propriedade: PropriedadeRef | null;
  lote: LoteRef | null;
  desde: string;
  ate: string | null;
  motivo: string | null;
  /** movimentação (lote -> lote) que abriu esta linha; null quando a linha veio de cadastro/saída. */
  movimentacaoId: string | null;
};

export type HistoricoDestino = {
  id: string;
  aptidao: Aptidao;
  papelReprodutivo: PapelReprodutivo | null;
  desde: string;
  ate: string | null;
};

export type HistoricoPesagem = { id: string; data: string; pesoKg: number; tipo: string; origem: string; observacao: string | null; precisao?: "MEDIDO" | "ESTIMADO" | "INFORMADO" | "NAO_INFORMADO"; contextoHistorico?: "INTERNO" | "EXTERNO" | "NAO_INFORMADO"; propriedadeId?: number | null; referenciaHistorica?: string | null };

/** Item de `historicoCategoriasManuais` na ficha — mais recente primeiro. */
export type HistoricoCategoriaManual = { id: string; categoria: CategoriaRef; desde: string; ate: string | null; motivo: string; motivoEncerramento: string | null };

export type RegularizarBaixaHistoricaInput = {
  data: string; bancoOrigem: string; chaveOrigem: string; evidencia: string; motivo: string;
  cienciaSanitaria?: boolean; justificativaSanitaria?: string | null;
};
export type RevisarClassificacaoBaixaInput = {
  chave: string; tipo: Exclude<TipoBaixa, "NAO_DETERMINADO" | "CADASTRO_INDEVIDO" | "COMPRA_ESTORNADA">;
  motivoId?: string | null; evidencia: string; motivo: string;
  cienciaSanitaria?: boolean; justificativaSanitaria?: string | null;
};
export type RegularizacaoHistoricaBaixa = {
  bancoOrigem: string; chaveOrigem: string; evidencia: string; motivo: string;
  usuarioId: number; registradaEm: string;
  revisao: { dados: RevisarClassificacaoBaixaInput; usuarioId: number; registradaEm: string } | null;
};

export type BaixaAnimalResumo = {
  id: string;
  data: string;
  tipo: TipoBaixa;
  motivo: { nome: string; classe: ClasseMotivoBaixa } | null;
  observacao: string | null;
  estornadaEm: string | null;
  estornoMotivo: string | null;
};

/** Ficha completa do animal — é o que a API devolve em toda escrita sobre um
 *  animal (cadastrar, editar, movimentar, mudar destino, desfazer, baixa,
 *  estorno), não só em GET /animais/:id. */
export type AnimalFicha = AnimalResumo & {
  situacaoReprodutiva?: string | null;
  contextoProdutivo?: {
    dataReferencia: string;
    situacaoProdutiva: "LACTANTE" | "SECA" | "SEM_LACTACAO" | "NAO_INFORMADA";
    del: number | null; diasPosParto: number | null; diasDesdeConfirmacao: number | null;
    idadeGestacionalDias: number | null; partosRealizados: number | null;
    pendencias: string[];
  } | null;
  brincoEletronico: string | null;
  sisbov: string | null;
  nascimentoEstimado: boolean;
  partosAntesDaEntrada: number;
  observacao: string | null;
  composicao: ItemComposicaoFicha[];
  historicoLocalizacoes: HistoricoLocalizacao[];
  historicoDestinos: HistoricoDestino[];
  historicoPapeisReprodutivos?: Array<{ id: string; tipo: string; inicio: string; fim: string | null; origem: string; revogado: boolean }>;
  historicoEcc?: { id: string; data: string; valor: number | null; escalaMin: number | null; escalaMax: number | null; responsavel: string | null }[];
  historicoPesagens: HistoricoPesagem[];
  /** trocas manuais de categoria, mais recente primeiro */
  historicoCategoriasManuais: HistoricoCategoriaManual[];
  /** v2 · Genética: mãe e pai, cada um null ou um animal nosso ou um genitor externo */
  filiacao: { mae: FiliacaoLadoDTO | null; pai: FiliacaoLadoDTO | null };
  /** quantos filhos (como mãe ou pai) este animal tem registrados */
  filhosCount: number;
  maternidadeRegistrada?: { matriz: { id: string; brinco: string; nome: string | null }; declarado: boolean; registroId: string } | null;
  aquisicao?: { operacaoId: string; numero: number; data: string; status: string; parceiroNome: string | null } | null;
  devolucao?: { operacaoId: string; numero: number; data: string } | null;
  baixa: BaixaAnimalResumo | null;
  peso: {
    ultimo: { kg: number; data: string } | null;
    gmdRecente: number | null;
    gmdDesdeEntrada: number | null;
    gmdPeriodo: { dias: number | null; valor: number | null; pesagens: number };
  };
  historicoBaixas: Array<{
    id: string;
    data: string;
    tipo: TipoBaixa;
    motivo: { nome: string; classe: ClasseMotivoBaixa } | null;
    observacao: string | null;
    estornadaEm: string | null;
    estornoMotivo: string | null;
    criadoPor: string | null;
    regularizacaoHistorica?: RegularizacaoHistoricaBaixa | null;
  }>;
};

export type ComposicaoItemInput = { racaId: string; fracao64: number };
export type ItemComposicao = { racaId: string; sigla: string; nome: string; fracao64: number };

/** v2 · Genética: cada lado (mãe/pai) aponta para um animal nosso OU um genitor externo, nunca os dois. */
export type FiliacaoInput = {
  maeId?: string | null;
  paiId?: string | null;
  maeExternaId?: string | null;
  paiExternoId?: string | null;
};

export type CadastrarAnimalInput = {
  chaveCadastro?: string;
  brinco: string;
  nome?: string | null;
  brincoEletronico?: string | null;
  sisbov?: string | null;
  sexo: Sexo;
  dataNascimento: string;
  nascimentoEstimado?: boolean;
  origem: Origem;
  dataEntrada: string;
  partosAntesDaEntrada?: number;
  partosDeclarados?: Omit<PartoEntrada, "identidades">[];
  declaracaoOrigemId?: string;
  partoOrigemId?: string;
  partoNaEntrada?: Omit<PartoInput, "animalId" | "propriedadeId">;
  observacao?: string | null;
  propriedadeId: number;
  loteId?: string | null;
  aptidao: Aptidao;
  papelReprodutivo?: PapelReprodutivo;
  composicao?: ComposicaoItemInput[];
  pesoEntradaKg?: number | null;
  eccEntrada?: number | null;
} & FiliacaoInput;

export type CadastrarAnimalResultado = AnimalFicha & {
  avisos: Array<{ campo: string; mensagem: string }>;
};

/** PATCH /animais/:id — além dos dados fixos, aceita os campos de nascimento/
 *  entrada validados contra o histórico já existente (ver datas.calc.ts). */
export type EditarAnimalInput = Partial<{
  brinco: string;
  nome: string | null;
  brincoEletronico: string | null;
  sisbov: string | null;
  sexo: Sexo;
  dataNascimento: string;
  nascimentoEstimado: boolean;
  origem: Origem;
  dataEntrada: string;
  partosAntesDaEntrada: number;
  observacao: string | null;
}> & Partial<FiliacaoInput>;

export type SubstituirComposicaoInput = { itens: ComposicaoItemInput[]; origem?: "INFORMADA" | "CALCULADA"; justificativaExcecao?: string };

export type ComposicaoSugerida = { itens: Array<{ racaId: string; sigla: string; fracao64: number }>; rotulo: string };
export type DefinirFiliacaoResultado = AnimalFicha & {
  avisos: Array<{ campo: string; mensagem: string }>;
  composicaoSugerida: ComposicaoSugerida | null;
};
export type FilhoResumo = { id: string; brinco: string; nome: string | null; sexo: Sexo; dataNascimento: string; situacao: Situacao; relacao?: "MATRIZ_QUE_PARIU" };

export type MovimentarInput = {
  animalIds: string[];
  propriedadeId: number;
  loteId?: string | null;
  data: string;
  motivo?: string | null;
};

export type MudarDestinoInput = {
  aptidao: Aptidao;
  papelReprodutivo?: PapelReprodutivo;
  data: string;
};

export type BaixaInput = {
  cienciaSanitaria?: boolean;
  justificativaSanitaria?: string | null;
  data: string;
  tipo: TipoBaixa;
  motivoId?: string | null;
  observacao?: string | null;
};

export type EstornoBaixaInput = { motivo: string };

export type PesagemInput = {
  data: string;
  pesoKg: number;
  tipo: TipoPesagem;
  origem?: OrigemPesagem;
  observacao?: string | null;
};

export type EditarPesagemInput = Partial<{
  data: string;
  pesoKg: number;
  tipo: TipoPesagem;
  origem: OrigemPesagem;
  observacao: string | null;
}>;

/** DTO devolvido por POST /animais/:id/pesagens e PATCH /pesagens/:id — o
 *  registro não traz `observacao` (a rota de registro não a devolve). */
export type Pesagem = {
  id: string;
  animalId: string;
  data: string;
  pesoKg: number;
  tipo: TipoPesagem;
  origem: OrigemPesagem;
  observacao?: string | null;
};

export type SituacaoReprodutivaFiltro = "VAZIA" | "GESTANTE" | "AGUARDANDO_DIAGNOSTICO" | "APTA" | "DESCONHECIDA";
export type SituacaoProdutivaFiltro = "LACTANTE" | "SECA" | "SEM_LACTACAO" | "NAO_INFORMADA";
export type ListarFiltros = {
  comContexto?: boolean;
  propriedadeIds?: number[]; loteIds?: string[]; categoriaIds?: string[];
  sexos?: Sexo[]; origens?: Origem[]; racaIds?: string[]; aptidoes?: Aptidao[];
  papeisReprodutivos?: PapelReprodutivo[]; situacoes?: Situacao[];
  /** situação reprodutiva calculada hoje (só fêmeas ativas) */
  situacoesReprodutivas?: SituacaoReprodutivaFiltro[];
  /** situação produtiva calculada hoje (só fêmeas ativas) */
  situacoesProdutivas?: SituacaoProdutivaFiltro[];
  /** brincos exatos (sem diferença de caixa), até 500 */
  brincos?: string[];
  propriedadeId?: number;
  loteId?: string;
  /** exclui da lista os animais cuja localização aberta está neste lote (ex.: "Trazer animais") */
  excluirLoteId?: string;
  categoriaId?: string;
  aptidao?: Aptidao;
  papelReprodutivo?: PapelReprodutivo;
  situacao?: Situacao | "TODOS";
  busca?: string;
  sexo?: "F" | "M";
  origem?: Origem;
  racaId?: string;
  idadeMinMeses?: number;
  idadeMaxMeses?: number;
  categoriaOrigem?: "MANUAL";
  semCategoria?: boolean;
  tipoBaixa?: TipoBaixa;
  baixaDe?: string;
  baixaAte?: string;
  ordenar?: "brinco" | "nascimento" | "entrada" | "ultimoPeso" | "gmd" | "propriedade" | "lote" | "situacaoReprodutiva" | "emProtocolo" | "ultimaTentativa" | "previsaoParto";
  direcao?: "asc" | "desc";
  page?: number;
  pageSize?: number;
};

/** Contagens do painel calculadas no servidor sobre todo o conjunto filtrado (não só a página). */
export type PainelServidor = {
  totalAtivos: number;
  /** `categoria` nulo = animais sem categoria (nenhuma regra casou); vem na ordem da configuração */
  porCategoria: Array<{ categoria: CategoriaRef | null; total: number }>;
  porSitio: Array<{ propriedadeId: number | null; nome: string; total: number }>;
  femeasAtivas: number;
  receptorasAtivas: number;
};

export type ListarResultado = { itens: AnimalResumo[]; total: number; painel: PainelServidor };

/** Entrada de GET /animais/:id/auditoria. */
export type EntradaAuditoria = {
  anteriorEstado?: "DISPONIVEL" | "SEM_ANTERIOR" | "NAO_INFORMADO";
  id?: string;
  eixo?: "REBANHO" | "REPRODUCAO" | "SANIDADE" | "NUTRICAO" | null;
  acaoRotulo?: string;
  registro?: string;
  em: string;
  acao: string;
  entidade: string;
  usuarioNome: string | null;
  resumo: string;
  entidadeId: string;
  alteracoes: Array<{ campo: string; rotulo: string; antes: string | null; depois: string | null }>;
};

export type FiltrosAuditoriaAnimal = {
  entidade?: string;
  entidadeId?: string;
  page?: number;
  pageSize?: number;
  inicio?: string;
  fim?: string;
  eixo?: NonNullable<EntradaAuditoria["eixo"]> | "NAO_CLASSIFICADO";
  acao?: string;
  responsavel?: number | "sem";
  busca?: string;
};
export type TransicaoFatoAnimal = { auditoriaId?: string; entidade: string; entidadeId: string; antes: Record<string, string | number | null> | null; depois: Record<string, string | number | null> | null };
/** Lastro de um fato da ficha: autoria, datas e origem comprovada (cadastro/compra ou registro posterior). */
export type LastroFatoAnimal = {
  autorNome: string | null; dataFato: string | null; registradoEm: string | null;
  origem: "CADASTRO" | "POSTERIOR" | "NAO_COMPROVADA";
  compra: { operacaoId: string; numero: number; data: string; status: string; autorNome: string | null } | null;
};
export type ResultadoAuditoriaAnimal = {
  /** Presente só na consulta de um fato específico. */
  fato?: LastroFatoAnimal;
  transicoes?: TransicaoFatoAnimal[];
  itens: EntradaAuditoria[];
  total: number;
  filtros?: {
    acoes: Array<{ valor: string; rotulo: string }>;
    responsaveis: Array<{ id: number; nome: string }>;
    semResponsavel: boolean;
  };
};

export type EntidadeCadastro = "Lote" | "Raca" | "MotivoBaixa" | "CategoriaAnimal" | "GenitorExterno" | "MaterialGenetico";

export type Lote = {
  centroCustoId?: string | null;
  id: string;
  nome: string;
  propriedadeId: number;
  propriedade: PropriedadeRef;
  ativo: boolean;
  observacao: string | null;
  animaisAtivos: number;
};

export type ResumoLote = {
  ativos: number;
  porSexo: { F: number; M: number };
  porCategoria: Array<{ categoriaId: string | null; categoria: string; qtd: number }>;
  idadeMediaMeses: number | null;
  peso: { medioKg: number | null; minKg: number | null; maxKg: number | null; semPeso: number };
  gmd: { medio: number | null; comGmd: number; periodoDias: number | null };
};
export type CriarLoteInput = { nome: string; propriedadeId: number; observacao?: string | null; centroCustoId?: string | null };
export type EditarLoteInput = Partial<{ nome: string; ativo: boolean; observacao: string | null; centroCustoId: string | null }>;

/** GET /lotes/:id/movimentacoes e GET /movimentacoes — histórico de movimentações entre
 *  lotes/sítios. Na vista de um lote (`/lotes/:id/movimentacoes`), `direcao` vem preenchida
 *  (entrou/saiu daquele lote); na lista geral sem filtro de lote, vem `null`. */
export type MovimentacaoResumo = {
  id: string;
  data: string;
  direcao: "ENTRADA" | "SAIDA" | null;
  /** animais desta movimentação que entraram no (ou saíram do) lote filtrado — igual a
   *  `quantidadeTotal` quando não há um lote no filtro */
  quantidade: number;
  /** total de animais da movimentação (pode incluir animais de outros lotes) */
  quantidadeTotal: number;
  /** lotes/sítios de onde os animais vieram (vazio se a origem não existe mais) */
  origens: string[];
  destino: { propriedade: PropriedadeRef; lote: LoteRef | null };
  motivo: string | null;
  criadoPor: string | null;
  criadoEm: string;
  desfeitaEm: string | null;
  desfeitaMotivo: string | null;
  podeDesfazer: boolean;
};
/** Nome usado antes de existir a listagem geral — mantido como alias para não reescrever
 *  quem já consumia o histórico de um lote específico. */
export type MovimentacaoDoLote = MovimentacaoResumo;
export type ListarMovimentacoesResultado = { itens: MovimentacaoResumo[]; total: number };

export type FiltrosMovimentacoes = {
  propriedadeIds?: number[]; loteIds?: string[];
  loteId?: string;
  propriedadeId?: number;
  dataDe?: string;
  dataAte?: string;
  busca?: string;
  animalId?: string;
  /** default true no servidor */
  incluirDesfeitas?: boolean;
  page?: number;
  pageSize?: number;
};

/** GET /movimentacoes/:id — animal mantido mesmo quando a movimentação foi desfeita. */
export type AnimalDaMovimentacao = {
  animalId: string;
  brinco: string;
  nome: string | null;
  categoria: CategoriaRef | null;
  /** lote/sítio de onde este animal veio, formatado (null se a origem não existe mais) */
  origem: string | null;
  /** NO_DESTINO: a linha aberta pela movimentação ainda é a atual · SAIU_DO_DESTINO: moveu de
   *  novo ou saiu do rebanho · DESFEITO: esta movimentação foi desfeita */
  situacao: "NO_DESTINO" | "SAIU_DO_DESTINO" | "DESFEITO";
  desfeitoEm: string | null;
};

export type MovimentacaoDetalhe = MovimentacaoResumo & { animais: AnimalDaMovimentacao[] };

export type Raca = { id: string; nome: string; sigla: string; base: boolean; ativo: boolean; animaisAtivos: number };
export type CriarRacaInput = { nome: string; sigla: string; base?: boolean };
export type EditarRacaInput = Partial<{ nome: string; sigla: string; base: boolean; ativo: boolean }>;

export type MotivoBaixa = { id: string; nome: string; classe: ClasseMotivoBaixa; ativo: boolean; baixasValendo: number };
export type CriarMotivoBaixaInput = { nome: string; classe: ClasseMotivoBaixa };
export type EditarMotivoBaixaInput = Partial<{ nome: string; classe: ClasseMotivoBaixa; ativo: boolean }>;

export type Propriedade = { id: number; nome: string; apelido: string | null };

/** GET /pecuaria/rebanho/catalogos — listas leves (só ativos) para preencher
 *  selects; não confundir com as listagens de cadastro (Raca/MotivoBaixa/Lote
 *  acima), que trazem `ativo` e servem à tela de Cadastros. */
export type CatalogoRaca = { id: string; nome: string; sigla: string; base: boolean };
export type CatalogoMotivoBaixa = { id: string; nome: string; classe: ClasseMotivoBaixa };
export type CatalogoLote = { id: string; nome: string; propriedadeId: number };
export type Catalogos = {
  racas: CatalogoRaca[];
  motivosBaixa: CatalogoMotivoBaixa[];
  propriedades: Propriedade[];
  lotes: CatalogoLote[];
};

/** GET /pecuaria/rebanho/painel — números da Visão geral. */
export type EventoPainel = {
  tipo: "CADASTRO" | "BAIXA" | "ESTORNO"; animalId: string; brinco: string; data: string;
  /** Nome do animal, quando houver. */
  nome?: string | null;
  /** CADASTRO: nascido na fazenda ou comprado. */
  origem?: "NASCIDO" | "COMPRADO";
  /** BAIXA e ESTORNO: o tipo da saída. */
  tipoBaixa?: TipoBaixa;
  /** Sítio onde o fato aconteceu. */
  sitio?: string | null;
};
export type PainelGeral = {
  ativos: number;
  /** `categoriaId` nulo = "Sem categoria" */
  porCategoria: Array<{ categoriaId: string | null; categoria: string; sexo: Sexo | null; qtd: number }>;
  porSitio: Array<{ propriedadeId: number | null; nome: string; qtd: number }>;
  receptorasPct: number;
  femeasAtivas: number;
  receptorasAtivas: number;
  baixas30d: number;
  ultimosEventos: EventoPainel[];
  baixasPorTipo: Array<{ tipo: TipoBaixa; qtd: number }>;
  baixasPorClasse: Array<{ classe: ClasseMotivoBaixa | "SEM_MOTIVO"; qtd: number }>;
  periodoDias: number;
};

// ---------- categorias configuráveis (Cadastros > Categorias) ----------

export type CriterioPartos = "QUALQUER" | "SEM" | "COM";

/** GET /categorias — regra de cálculo + metadados de cadastro. */
export type CategoriaDTO = {
  id: string;
  nome: string;
  sexo: Sexo;
  /** false = só atribuída manualmente (sem regra) */
  automatica: boolean;
  ativo: boolean;
  ordem: number;
  idadeMinMeses: number | null;
  /** exclusivo: idade < idadeMaxMeses */
  idadeMaxMeses: number | null;
  partos: CriterioPartos;
  ideagriId: number | null;
  /** veio dos padrões de fábrica (IDEAGRI) */
  padrao: boolean;
  /** texto curto PT-BR, ex. "12 meses ou mais · sem parto", "só manual" */
  regra: string;
  animaisAtivos: number;
  manuaisAbertas: number;
};
export type ListarCategoriasResultado = {
  itens: CategoriaDTO[];
  semCategoria: number;
  /** pares de regras ativas cujas faixas se cruzam — gravados antes da trava; a tela avisa para corrigir */
  sobrepostas?: Array<{ a: CategoriaRef; b: CategoriaRef; mensagem: string }>;
};

export type CriarCategoriaInput = {
  nome: string;
  sexo: Sexo;
  automatica?: boolean;
  idadeMinMeses?: number | null;
  idadeMaxMeses?: number | null;
  partos?: CriterioPartos;
  ordem?: number;
};
export type EditarCategoriaInput = Partial<{
  nome: string;
  sexo: Sexo;
  automatica: boolean;
  idadeMinMeses: number | null;
  idadeMaxMeses: number | null;
  partos: CriterioPartos;
  ordem: number;
  ativo: boolean;
}>;

/** Uma regra na simulação: a lista inteira como ficaria (id ausente = categoria nova). */
export type RegraCategoriaProposta = {
  id?: string;
  nome: string;
  sexo: Sexo;
  automatica: boolean;
  ativo: boolean;
  ordem: number;
  idadeMinMeses?: number | null;
  idadeMaxMeses?: number | null;
  partos: CriterioPartos;
};

export type ResultadoSimulacaoCategorias = {
  afetados: number;
  mudancas: Array<{ de: CategoriaRef | null; para: CategoriaRef | null; total: number }>;
  semCategoria: number;
};

export type DefinirCategoriaManualInput = { categoriaId: string; data: string; motivo: string };
export type RemoverCategoriaManualInput = { motivo: string };

// ---------- genética v2: genitores externos ----------

export type GenitorDTO = {
  id: string;
  sexo: Sexo;
  nome: string;
  codigo: string | null;
  fornecedor: string | null;
  fornecedorId: string | null;
  observacao: string | null;
  ativo: boolean;
  composicao: Array<FracaoRaca & { racaId: string; nome: string }>;
  composicaoRotulo: string;
  filhos: number;
};

export type CriarGenitorInput = {
  sexo: Sexo;
  nome: string;
  codigo?: string | null;
  fornecedor?: string | null;
  fornecedorId?: string | null;
  observacao?: string | null;
  composicao?: ComposicaoItemInput[];
};

export type EditarGenitorInput = Partial<{
  sexo: Sexo;
  nome: string;
  codigo: string | null;
  fornecedor: string | null;
  fornecedorId: string | null;
  observacao: string | null;
  ativo: boolean;
}>;

export type SubstituirComposicaoGenitorInput = { itens: ComposicaoItemInput[] };

export type ListarGenitoresQuery = { sexo?: Sexo; incluirInativos?: boolean; q?: string };

// ---------- genética v2: material genético (sêmen/embrião) ----------

export type TipoMaterialGenetico = "SEMEN" | "EMBRIAO";
export type TipoSemen = "CONVENCIONAL" | "SEXADO_FEMEA" | "SEXADO_MACHO";

export type GenitorMaterialDTO =
  | { tipo: "ANIMAL"; id: string; nome: string | null; brinco: string }
  | { tipo: "EXTERNO"; id: string; nome: string; codigo: string | null };

export type ProdutoMaterialGenetico = {
  id: string;
  nome: string;
  unidade: string;
  ativo: boolean;
  categoriaNome: string | null;
  rastrearPartidas: boolean;
  saldo: number | null;
};

export type MaterialGeneticoDTO = {
  nome: string;
  ativo: boolean;
  produtos: ProdutoMaterialGenetico[];
  id: string;
  tipo: TipoMaterialGenetico;
  tipoSemen: TipoSemen | null;
  touro: GenitorMaterialDTO | null;
  doadora: GenitorMaterialDTO | null;
  observacao: string | null;
  produto: Pick<ProdutoMaterialGenetico, "id" | "nome" | "unidade" | "ativo" | "categoriaNome"> | null;
  /** saldo no sítio ativo; null = produto ainda sem movimento no estoque. */
  saldo: number | null;
};

export type RefGenitorInput = { tipo: "ANIMAL" | "EXTERNO"; id: string };

export type CriarMaterialGeneticoInput = {
  tipo: TipoMaterialGenetico;
  tipoSemen?: TipoSemen | null;
  nome?: string;
  touro?: RefGenitorInput | null;
  doadora?: RefGenitorInput | null;
  observacao?: string | null;
  produto?: { nome?: string; categoriaId: string; centroCustoIds?: string[]; fornecedorIds?: string[] };
};

export type EditarMaterialGeneticoInput = Partial<{ nome: string; touro: RefGenitorInput; tipoSemen: TipoSemen | null; doadora: RefGenitorInput; observacao: string | null }>;

export type ListarMaterialGeneticoQuery = { tipo?: TipoMaterialGenetico; q?: string; incluirInativos?: boolean };

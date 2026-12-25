import { dataFisicaSchema, quantidadeEstoqueNumeroSchema } from "../estoque/validacoes.js";
import { refinarProdutoOuCatalogo } from "../estoque/produtos-catalogo.schemas.js";
import { aceitaEntradaPorEmbalagem, embalagemConferidaSchema } from "../estoque/embalagem.js";
import { z } from "zod";
import { animalCompraSchema } from "../pecuaria/rebanho/schemas.js";
import { UNIDADE_ITEM_ANIMAL } from "./compra-animais.calc.js";
import { chaveNomeBanco, normalizarNomeBanco } from "./configuracao-gastos.js";
import { valorEmCentavos } from "./regras.js";

const dataIso = z.coerce.date();
// Mensagens em português: estas chegam direto ao usuário (o primeiro issue do
// zod vira o `error` da resposta 422), então o texto padrão em inglês
// ("Number must be greater than 0") não pode vazar para a tela.
const valorPositivo = z.coerce.number({ invalid_type_error: "Informe um valor numérico válido" }).positive("Informe um valor maior que zero");
const mensagemCentavos = "Informe um valor com até duas casas decimais";
const valorFinanceiroPositivo = valorPositivo.refine(valorEmCentavos, mensagemCentavos);
const propriedadeIdOpcional = z.number().int().positive().max(2_147_483_647).optional();
const saldoAberturaSchema = z.union([z.number(), z.string().trim().min(1)]).pipe(z.coerce.number().finite().min(-999999999999.99).max(999999999999.99));
const dataAberturaSchema = z.union([z.string().trim().min(1), z.date()]).pipe(z.coerce.date());

/* Texto opcional vindo de formulário: "" e espaços viram null. */
const textoOpcional = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable().optional());

/** Só dígitos; null quando vazio. Formato (11 = CPF, 14 = CNPJ) é validado no schema. */
export function normalizarDocumento(valor: unknown): string | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  if (typeof valor !== "string") return valor as never;
  const digitos = valor.replace(/\D/g, "");
  return digitos === "" ? null : digitos;
}

const documentoSchema = z.preprocess(
  normalizarDocumento,
  z.string().refine((d) => d.length === 11 || d.length === 14, "CPF deve ter 11 dígitos e CNPJ 14").nullable().optional(),
);

const emailSchema = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().email("E-mail inválido").nullable().optional());

const tipoContaSchema = z.enum(["BANCO", "CAIXA", "APLICACAO"]);
const tipoParceiroSchema = z.enum(["CLIENTE", "FORNECEDOR", "AMBOS", "FUNCIONARIO", "PROPRIETARIO", "OUTRO"]);

export const formaPagamentoSchema = z.enum([
  "PIX", "TRANSFERENCIA_BANCARIA", "BOLETO", "DINHEIRO", "CARTAO", "CHEQUE", "DEBITO_AUTOMATICO", "OUTRO",
]);
const bancoReferenciaSchema = z.string().transform(normalizarNomeBanco).pipe(
  z.string().min(1, "Informe o nome do banco").max(120, "O nome do banco aceita até 120 caracteres"),
);
const camposVinculoFinanceiro = {
  contaId: z.string().uuid().optional(),
  bancoReferencia: bancoReferenciaSchema.optional(),
};

export const configuracaoGastosSchema = z.object({
  versaoEsperada: z.string().regex(/^[a-f0-9]{64}$/, "Reabra a configuração do sítio antes de salvar"),
  modo: z.enum(["CONTAS", "GASTOS"]),
  bancos: z.array(bancoReferenciaSchema).max(100, "Informe até 100 bancos de referência")
    .refine(bancos => new Set(bancos.map(chaveNomeBanco)).size === bancos.length, "Remova os nomes de banco repetidos")
    .optional(),
}).strict();

const camposConta = {
  confirmacaoContaSemelhante: z.string().max(128, "Confirmação de conta semelhante inválida").optional(),
  tipoBancario: z.enum(["CORRENTE", "POUPANCA", "PAGAMENTO"]).nullable().optional(),
  agencia: textoOpcional(20), numeroConta: textoOpcional(30), digito: textoOpcional(5),
  titular: textoOpcional(120), local: textoOpcional(120), responsavel: textoOpcional(120),
  observacoes: textoOpcional(1000), ordem: z.number().int().min(0).max(9999).optional(),
};
const camposParceiro = {
  papeis: z.array(z.enum(["CLIENTE", "FORNECEDOR", "PRESTADOR_SERVICO", "FUNCIONARIO", "PROPRIETARIO", "OUTRO", "SOCIO_CONDOMINIO"]))
    .min(1, "Selecione pelo menos um papel").max(6).refine((p) => new Set(p).size === p.length, "Papéis repetidos").optional(),
  nomeFantasia: textoOpcional(120), pessoaContato: textoOpcional(120),
  telefoneWhatsapp: z.boolean().optional(),
  cep: z.preprocess((v) => typeof v === "string" ? v.replace(/\D/g, "") || null : v, z.string().regex(/^\d{8}$/, "Informe um CEP com 8 dígitos").nullable().optional()),
  logradouro: textoOpcional(160), numero: textoOpcional(20), complemento: textoOpcional(100),
  bairro: textoOpcional(100), cidade: textoOpcional(100),
  uf: z.preprocess((v) => typeof v === "string" ? v.trim().toUpperCase() || null : v, z.enum(["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"]).nullable().optional()),
  referencia: textoOpcional(240), observacoes: textoOpcional(1000),
  formaPagamentoPreferida: formaPagamentoSchema.nullable().optional(),
  condicaoPagamentoPreferida: z.enum(["A_VISTA", "A_PRAZO"]).nullable().optional(),
  intervaloPagamentoDias: z.number().int().min(1).max(3650).nullable().optional(),
  prazosPagamento: z.array(z.number().int().min(1).max(3650)).max(24).refine((dias) => dias.every((dia, i) => i === 0 || dia > dias[i - 1]), "Informe prazos em ordem crescente, sem repetições").optional(),
};

export const contaSchema = z.object({
  ...camposConta,
  nome: z.string().trim().min(2).max(80),
  tipo: tipoContaSchema,
  instituicao: textoOpcional(200),
  instituicaoIspb: z.string().regex(/^\d{8}$/, "ISPB inválido").nullable().optional(),
  identificacao: textoOpcional(100),
  saldoAbertura: saldoAberturaSchema,
  dataSaldoAbertura: dataAberturaSchema,
  incluirNoSaldoGeral: z.boolean().default(true),
  propriedadeId: propriedadeIdOpcional,
});

/* PATCH declarado campo a campo (sem defaults) para que um PATCH só de `ativo`
 * nunca reaplique saldoAbertura=0 / incluirNoSaldoGeral=true. */
export const patchContaSchema = z.object({
  ...camposConta,
  nome: z.string().trim().min(2).max(80).optional(),
  tipo: tipoContaSchema.optional(),
  instituicao: textoOpcional(200),
  instituicaoIspb: z.string().regex(/^\d{8}$/, "ISPB inválido").nullable().optional(),
  identificacao: textoOpcional(100),
  saldoAbertura: saldoAberturaSchema.optional(),
  dataSaldoAbertura: dataAberturaSchema.optional(),
  incluirNoSaldoGeral: z.boolean().optional(),
  ativo: z.boolean().optional(),
});

export const categoriaCadastroSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  grupoId: z.string({ required_error: "Selecione o grupo da categoria" }).uuid("Selecione o grupo da categoria"),
  ordem: z.number().int().min(0).max(9999).default(0),
  usoGenetico: z.boolean().optional(),
  usoSanitario: z.boolean().optional(),
  usoNutricional: z.boolean().optional(),
});

export const patchCategoriaCadastroSchema = categoriaCadastroSchema.partial().extend({ ativo: z.boolean().optional() });

export const grupoCategoriaSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  ordem: z.number().int().min(0).max(9999).default(0),
});
export const patchGrupoCategoriaSchema = grupoCategoriaSchema.partial().extend({ ativo: z.boolean().optional() });

export const centroCustoSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  ordem: z.number().int().min(0).max(9999).default(0),
});

export const patchCentroCustoSchema = centroCustoSchema.partial().extend({ ativo: z.boolean().optional() });

export const parceiroSchema = z.object({
  ...camposParceiro,
  nome: z.string().trim().min(2).max(120),
  documento: documentoSchema,
  tipo: tipoParceiroSchema.optional(),
  telefone: textoOpcional(30),
  email: emailSchema,
}).refine((p) => p.papeis !== undefined || p.tipo !== undefined, { message: "Selecione pelo menos um papel", path: ["papeis"] });

export const patchParceiroSchema = z.object({
  ...camposParceiro,
  nome: z.string().trim().min(2).max(120).optional(),
  documento: documentoSchema,
  tipo: tipoParceiroSchema.optional(),
  telefone: textoOpcional(30),
  email: emailSchema,
  ativo: z.boolean().optional(),
});

export const tipoDocumentoFinanceiroSchema = z.enum([
  "NOTA_FISCAL", "BOLETO", "CONTRATO", "RECIBO", "COMPROVANTE", "JUSTIFICATIVA", "OUTRO",
]);

export const itemOperacaoSchema = z.object({
  // Compra de animais: `animal` cadastra um animal novo; `animalId` aponta para um animal
  // existente (correção da compra ou devolução). Nunca os dois no mesmo item.
  animal: animalCompraSchema.optional(),
  animalId: z.string().uuid().optional(),
  categoriaId: z.string().uuid().nullable().optional(),
  // undefined = herda do produto (se ele tem exatamente 1 centro), senão null;
  // null = explicitamente "herda o centro da operação".
  centroCustoId: z.string().uuid().nullable().optional(),
  produtoId: z.string().uuid().optional(),
  // Item do catálogo: adotado como Produto da fazenda ao confirmar, com a categoria da própria linha (docs/produtos.md, Adoção).
  produtoCatalogoId: z.string().uuid().optional(),
  descricao: z.string().trim().min(1).max(160),
  quantidade: valorPositivo,
  unidade: z.string().trim().min(1).max(20),
  embalagemConferida: embalagemConferidaSchema.optional(),
  elegivelDesconto: z.boolean().optional(),
  valorUnitario: z.coerce.number().nonnegative().optional(),
  valorTotal: z.coerce.number().nonnegative().optional(),
  estocavel: z.boolean().default(false),
  partidas: z.array(z.object({
    partidaId: z.string().uuid().optional(),
    codigo: z.string().trim().min(1).max(100).optional(),
    nome: z.string().trim().min(1, "Informe o nome do lote").max(160, "O nome do lote aceita até 160 caracteres").optional(),
    cienciaValidadeDesconhecida: z.boolean().optional(),
    validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma validade válida").nullish(),
    quantidade: z.coerce.number().finite(),
  })).optional(),
}).refine((item) => item.valorUnitario !== undefined || item.valorTotal !== undefined, { message: "Informe o valor unitário ou total do item", path: ["valorUnitario"] })
  .superRefine(refinarProdutoOuCatalogo({ obrigatorio: false }));

const parcelaSchema = z.object({
  valor: z.coerce.number({ invalid_type_error: "Informe um valor numérico válido para a parcela" }).positive("Nenhuma parcela pode ficar sem valor. Informe um valor maior que zero ou remova a parcela.").refine(valorEmCentavos, mensagemCentavos),
  dataVencimento: z.coerce.date({ errorMap: () => ({ message: "Informe a data de vencimento de todas as parcelas" }) }),
});

const MAX_VALOR_COMERCIAL = 999_999_999_999.99; // Decimal(14,2)
const valorComercial = z.coerce.number().finite("Informe um valor finito").nonnegative().max(MAX_VALOR_COMERCIAL, "Valor comercial muito alto");
const composicaoCompra = {
  descontoComercial: valorComercial.optional(),
  distribuicaoDesconto: z.array(valorComercial).max(1000).optional(),
  logistica: z.object({ valor: valorComercial.refine(v => v > 0, "Informe um valor positivo"), descricao: z.string().trim().min(2).max(160).default("Logística da aquisição"), categoriaId: z.string({ required_error: "Selecione a categoria do frete" }).uuid("Selecione a categoria do frete"), centroCustoId: z.string().uuid().optional() }).strict().optional(),
};
export const simulacaoParcelasSchema = z.object({
  ...composicaoCompra,
  itens: z.array(z.object({ quantidade: valorPositivo.pipe(quantidadeEstoqueNumeroSchema), elegivelDesconto: z.boolean().optional(), valorUnitario: z.coerce.number().nonnegative().optional(), valorTotal: z.coerce.number().positive().optional() }).refine((item) => item.valorUnitario !== undefined || item.valorTotal !== undefined, { message: "Informe o valor unitário ou total do item" })).default([]),
  valorTotal: z.coerce.number().positive().optional(),
  valorPagoAgora: z.coerce.number().nonnegative().refine(valorEmCentavos, mensagemCentavos).optional(),
  quantidadeParcelas: z.number().int().min(1).max(360),
  frequencia: z.enum(["SEMANAL", "MENSAL"]),
  primeiroVencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}).superRefine((input, ctx) => {
  if (input.distribuicaoDesconto && input.distribuicaoDesconto.length !== input.itens.length) ctx.addIssue({ code: "custom", path: ["distribuicaoDesconto"], message: "Informe uma parcela de desconto por item" });
  if (!input.itens.length && input.valorTotal === undefined) ctx.addIssue({ code: "custom", path: ["valorTotal"], message: "Informe itens ou o valor total" });
});

export const operacaoSchema = z.object({
  ...composicaoCompra,
  documentacaoValor: z.object({ referencia: z.string().trim().min(2, "Informe a referência do inventário ou origem (pelo menos 2 caracteres).").max(200), evidencia: z.string().trim().min(5, "Informe a evidência do valor do inventário (pelo menos 5 caracteres).").max(2000) }).strict().optional(),
  chave: z.string().uuid("Atualize a confirmação e tente novamente").optional(),
  tipo: z.enum([
    "COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "SERVICO", "VENDA", "APORTE", "RETIRADA",
    "AJUSTE_ESTOQUE", "TRANSFERENCIA_ESTOQUE", "INVENTARIO_INICIAL", "BONIFICACAO", "DEVOLUCAO", "PRODUCAO", "COMPRA_ANIMAIS",
  ]),
  data: z.union([dataFisicaSchema, z.string().datetime({ offset: true }), z.date()], {
    errorMap: () => ({ message: "Informe uma data válida" }),
  }).pipe(dataIso),
  descricao: z.string().trim().min(2).max(240),
  valorTotal: z.coerce.number().nonnegative().optional(),
  parceiroId: z.string().uuid().optional(),
  categoriaId: z.string().uuid().optional(),
  centroCustoId: z.string().uuid().optional(),
  corrigeOperacaoId: z.string().uuid().optional(),
  /** Compra de animais: como o preço foi combinado. LOTE grava os itens por cabeça com o rateio do total. */
  precoAnimais: z.enum(["CABECA", "KG", "ARROBA", "LOTE"]).optional(),
  propriedadeId: propriedadeIdOpcional,
  itens: z.array(itemOperacaoSchema).default([]),
  financeiro: z.discriminatedUnion("condicao", [
    z.object({ condicao: z.literal("SEM_EFEITO_FINANCEIRO") }),
    z.object({ condicao: z.literal("A_VISTA"), ...camposVinculoFinanceiro, formaPagamento: formaPagamentoSchema.optional() }),
    z.object({ condicao: z.literal("A_PRAZO"), parcelas: z.array(parcelaSchema).min(1) }),
    z.object({
      condicao: z.literal("PARCIAL"), ...camposVinculoFinanceiro, valorPago: valorFinanceiroPositivo,
      formaPagamento: formaPagamentoSchema.optional(), parcelas: z.array(parcelaSchema).min(1),
    }),
  ]),
}).superRefine((input, ctx) => {
  if (input.distribuicaoDesconto && input.distribuicaoDesconto.length !== input.itens.length) ctx.addIssue({ code: "custom", path: ["distribuicaoDesconto"], message: "Informe uma parcela de desconto por item" });
  const tiposComItens = new Set([
    "COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "VENDA", "AJUSTE_ESTOQUE",
    "INVENTARIO_INICIAL", "BONIFICACAO", "DEVOLUCAO", "PRODUCAO", "COMPRA_ANIMAIS",
  ]);
  const tiposSomenteFisicos = new Set(["AJUSTE_ESTOQUE", "INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"]);
  const tiposComParceiro = new Set(["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "SERVICO", "VENDA", "DEVOLUCAO", "COMPRA_ANIMAIS"]);

  if (tiposComItens.has(input.tipo) && input.itens.length === 0) {
    ctx.addIssue({ code: "custom", path: ["itens"], message: "Este tipo de operação exige ao menos um item" });
  }
  if (input.tipo === "SERVICO" && (input.valorTotal === undefined || input.valorTotal <= 0)) {
    ctx.addIssue({ code: "custom", path: ["valorTotal"], message: "Informe o valor total do serviço" });
  }
  if (tiposComParceiro.has(input.tipo) && !input.parceiroId) {
    ctx.addIssue({ code: "custom", path: ["parceiroId"], message: "Informe o parceiro desta operação" });
  }
  if (tiposSomenteFisicos.has(input.tipo) && input.financeiro.condicao !== "SEM_EFEITO_FINANCEIRO") {
    ctx.addIssue({ code: "custom", path: ["financeiro", "condicao"], message: "Este tipo de operação não gera movimentação financeira" });
  }
  input.itens.forEach((item, indice) => {
    if (item.valorTotal === 0 && input.tipo !== "INVENTARIO_INICIAL") {
      ctx.addIssue({ code: "custom", path: ["itens", indice, "valorTotal"], message: "Informe um valor total maior que zero." });
    }
    if (item.embalagemConferida && (item.unidade !== "embalagem" || !aceitaEntradaPorEmbalagem(input.tipo))) {
      ctx.addIssue({ code: "custom", path: ["itens", indice, "unidade"], message: "A conferência da embalagem é usada em compra para estoque ou inventário inicial." });
    }
  });
  validarItensAnimais(input, ctx);
});

const UNIDADES_ITEM_ANIMAL = new Set<string>(Object.values(UNIDADE_ITEM_ANIMAL));
/** Cada animal é um cadastro no Rebanho dentro da transação da operação: o volume tem teto. */
export const MAX_ANIMAIS_POR_OPERACAO = 200;
/** Regras de forma dos itens de animal; vínculo com compras e o rebanho são conferidos no serviço. */
function validarItensAnimais(input: { tipo: string; corrigeOperacaoId?: string; precoAnimais?: "CABECA" | "KG" | "ARROBA" | "LOTE"; itens: z.infer<typeof itemOperacaoSchema>[] }, ctx: z.RefinementCtx) {
  const deAnimal = input.itens.map((item, indice) => ({ item, indice })).filter(({ item }) => item.animal || item.animalId);
  if (input.precoAnimais && input.tipo !== "COMPRA_ANIMAIS")
    ctx.addIssue({ code: "custom", path: ["precoAnimais"], message: "A forma de preço dos animais só vale para compra de animais" });
  if (input.precoAnimais && deAnimal.length) {
    const esperada = input.precoAnimais === "LOTE" ? UNIDADE_ITEM_ANIMAL.CABECA : UNIDADE_ITEM_ANIMAL[input.precoAnimais];
    if (deAnimal.some(({ item }) => item.unidade !== esperada))
      ctx.addIssue({ code: "custom", path: ["precoAnimais"], message: "A unidade dos animais não corresponde à forma de preço informada" });
  }
  // Compra nova: uma categoria só para todos os animais (#395). Correções mantêm a classificação que a compra já tinha.
  if (input.tipo === "COMPRA_ANIMAIS" && !input.corrigeOperacaoId && deAnimal.length) {
    const categorias = new Set(deAnimal.map(({ item }) => item.categoriaId ?? null));
    if (categorias.has(null)) ctx.addIssue({ code: "custom", path: ["categoriaAnimais"], message: "Escolha a categoria financeira dos animais" });
    else if (categorias.size > 1) ctx.addIssue({ code: "custom", path: ["categoriaAnimais"], message: "Use a mesma categoria para todos os animais da compra" });
  }
  if (input.tipo === "COMPRA_ANIMAIS" && !deAnimal.length)
    ctx.addIssue({ code: "custom", path: ["itens"], message: "Informe ao menos um animal na compra" });
  if (deAnimal.length > MAX_ANIMAIS_POR_OPERACAO)
    ctx.addIssue({ code: "custom", path: ["itens"], message: `Uma operação aceita até ${MAX_ANIMAIS_POR_OPERACAO} animais; divida a compra` });
  if (input.tipo === "DEVOLUCAO" && deAnimal.length && deAnimal.length !== input.itens.length)
    ctx.addIssue({ code: "custom", path: ["itens"], message: "Devolva animais em uma operação própria, sem outros itens" });
  const unidades = new Set<string>();
  const brincos = new Map<string, number>();
  const animais = new Set<string>();
  for (const { item, indice } of deAnimal) {
    const caminho = ["itens", indice];
    if (item.animal && item.animalId) ctx.addIssue({ code: "custom", path: [...caminho, "animalId"], message: "Informe um animal novo ou um existente, não os dois" });
    if (item.animal && (input.tipo !== "COMPRA_ANIMAIS" || input.corrigeOperacaoId))
      ctx.addIssue({ code: "custom", path: [...caminho, "animal"], message: input.corrigeOperacaoId ? "A correção mantém os animais da compra original" : "Animais novos só entram por compra de animais" });
    if (item.animalId && input.tipo !== "DEVOLUCAO" && !(input.tipo === "COMPRA_ANIMAIS" && input.corrigeOperacaoId))
      ctx.addIssue({ code: "custom", path: [...caminho, "animalId"], message: "Animal existente só entra na devolução ou na correção da compra" });
    if (item.produtoId || item.estocavel || item.partidas?.length)
      ctx.addIssue({ code: "custom", path: [...caminho, "produtoId"], message: "Item de animal não movimenta estoque" });
    if (!UNIDADES_ITEM_ANIMAL.has(item.unidade))
      ctx.addIssue({ code: "custom", path: [...caminho, "unidade"], message: "Use preço por cabeça (cab), kg ou arroba (@)" });
    unidades.add(item.unidade);
    if (item.unidade === UNIDADE_ITEM_ANIMAL.CABECA && item.quantidade !== 1)
      ctx.addIssue({ code: "custom", path: [...caminho, "quantidade"], message: "Preço por cabeça usa quantidade 1" });
    if (item.animal) {
      const brinco = item.animal.brinco.trim().toLocaleUpperCase("pt-BR");
      if (brincos.has(brinco)) ctx.addIssue({ code: "custom", path: [...caminho, "animal", "brinco"], message: `Brinco ${item.animal.brinco} repetido nesta compra` });
      brincos.set(brinco, indice);
    }
    if (item.animalId) {
      if (animais.has(item.animalId)) ctx.addIssue({ code: "custom", path: [...caminho, "animalId"], message: "Animal repetido nesta operação" });
      animais.add(item.animalId);
    }
  }
  if (unidades.size > 1) ctx.addIssue({ code: "custom", path: ["itens"], message: "Use a mesma unidade de preço para todos os animais" });
  if (input.tipo === "COMPRA_ANIMAIS" && (input.itens.some((item) => item.produtoId || item.estocavel)))
    ctx.addIssue({ code: "custom", path: ["itens"], message: "Compra de animais não movimenta estoque; lance produtos em outra operação" });
}

export const liquidacaoSchema = z.object({
  ...camposVinculoFinanceiro,
  chave: z.string().uuid().optional(),
  valor: valorFinanceiroPositivo,
  data: dataIso,
  formaPagamento: formaPagamentoSchema.optional(),
  descricao: z.string().trim().max(240).optional(),
});

export const transferenciaSchema = z.object({
  chave: z.string().uuid().optional(),
  contaOrigemId: z.string().uuid(),
  contaDestinoId: z.string().uuid(),
  valor: valorPositivo,
  data: dataIso,
  descricao: z.string().trim().max(240).optional(),
  propriedadeId: propriedadeIdOpcional,
});

export const transacaoAvulsaSchema = z.object({
  chave: z.string().uuid().optional(),
  tipo: z.enum(["PAGAMENTO", "RECEBIMENTO", "APORTE", "RETIRADA", "AJUSTE"]),
  ...camposVinculoFinanceiro,
  valor: valorFinanceiroPositivo,
  data: dataIso,
  descricao: z.string().trim().min(2).max(240),
  parceiroId: z.string().uuid().optional(),
  formaPagamento: formaPagamentoSchema.optional(),
  propriedadeId: propriedadeIdOpcional,
});

export const estornoSchema = z.object({ motivo: z.string().trim().min(5, "Informe o motivo do estorno (pelo menos 5 caracteres).").max(300) });

export const rascunhoOperacaoSchema = z.object({
  dados: z.record(z.unknown()),
  versao: z.number().int().positive().optional(),
});

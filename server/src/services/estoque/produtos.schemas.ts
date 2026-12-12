import { z } from "zod";
import { UnidadeMedida } from "@prisma/client";
import { conteudoEmbalagemSchema } from "./embalagem.js";

// Limite compatível com Produto.minimoEstoque (Decimal(12,2))
const MAX_PRODUTO_VALOR = 9_999_999_999.99;

export const CATEGORIA_OBRIGATORIA = "Produto precisa de uma categoria";

const idsSchema = (campo: string) =>
  z.array(z.string().uuid()).max(200)
    .refine((ids) => new Set(ids).size === ids.length, `${campo} repetidos`);

const produtoBaseSchema = z.object({
  produtoCatalogoId: z.string().uuid().optional(),
  codigoReferencia: z.string().trim().max(80).nullable().optional(),
  apresentacao: z.string().trim().max(200).nullable().optional(),
  conteudoEmbalagem: conteudoEmbalagemSchema.nullable().optional(),
  unidadeConteudoEmbalagem: z.nativeEnum(UnidadeMedida).nullable().optional(),
  rotuloEmbalagem: z.string().trim().min(1).max(80).nullable().optional(),
  observacao: z.string().trim().max(2000).nullable().optional(),
  conservacao: z.string().trim().max(1000).nullable().optional(),
  fabricanteId: z.string().uuid().transform(id => id.toLowerCase()).nullable().optional(),
  classificacaoTecnicaId: z.string().uuid().transform(id => id.toLowerCase()).nullable().optional(),
  nome: z.string().trim().min(2).max(80),
  unidade: z.nativeEnum(UnidadeMedida).default("UN"),
  usoGenetico: z.boolean().optional(),
  materialGeneticoId: z.string().uuid("Selecione um material genético válido").nullable().optional(),
  usoSanitario: z.boolean().optional(),
  usoNutricional: z.boolean().optional(),
  rastrearPartidas: z.boolean().optional(),
  minimoEstoque: z.number().nonnegative().max(MAX_PRODUTO_VALOR, "estoque mínimo muito alto").nullable().optional(),
  avisoReposicao: z.number().nonnegative().max(MAX_PRODUTO_VALOR, "Aviso de reposição muito alto").multipleOf(0.01, "Informe até duas casas decimais").nullable().optional(),
  controlePorCaixa: z.boolean().optional(),
  unidadePrincipal: z.enum(["BASE", "EMBALAGEM"]).nullable().optional(),
  permiteFracionamento: z.boolean().optional(),
  unidadeContagem: z.string().trim().min(1).max(80).nullable().optional(),
  // Categoria define a classificação financeira; os usos pertencem ao Produto.
  categoriaId: z.string({ required_error: CATEGORIA_OBRIGATORIA, invalid_type_error: CATEGORIA_OBRIGATORIA }).uuid(CATEGORIA_OBRIGATORIA),
  centroCustoIds: idsSchema("Centros de custo").default([]),
  fornecedorIds: idsSchema("Fornecedores").default([]),
  perfilSanitario: z.object({ tipoAplicacaoId: z.string().uuid().nullish(), orientacaoUso: z.string().trim().max(2000, "Informe uma orientação com até 2.000 caracteres.").nullish(), carenciaLeiteHoras: z.number({ invalid_type_error: "Informe um número inteiro de horas, igual ou maior que zero." }).int("Informe um número inteiro de horas.").nonnegative("A carência não pode ser negativa.").nullable(), carenciaCarneHoras: z.number({ invalid_type_error: "Informe um número inteiro de horas, igual ou maior que zero." }).int("Informe um número inteiro de horas.").nonnegative("A carência não pode ser negativa.").nullable(), viaPadrao: z.string().trim().max(80, "Informe uma via com até 80 caracteres.").nullish(), referenciaTecnica: z.string().trim().max(300, "Informe uma referência com até 300 caracteres.").nullish() }).optional(),
  perfilNutricional: z.object({ materiaSecaPercentual: z.number({ invalid_type_error: "Informe a matéria seca entre 0% e 100%." }).finite("Informe a matéria seca entre 0% e 100%.").min(0, "Informe a matéria seca entre 0% e 100%.").max(100, "Informe a matéria seca entre 0% e 100%.").multipleOf(0.01, "Use até duas casas decimais na matéria seca.").nullable() }).optional(),
});
export const produtoSchema = produtoBaseSchema.superRefine((produto, ctx) => {
  if (!produto.usoSanitario) return;
  for (const campo of ["carenciaLeiteHoras", "carenciaCarneHoras"] as const) {
    if (produto.perfilSanitario?.[campo] == null) ctx.addIssue({
      code: z.ZodIssueCode.custom, path: ["perfilSanitario", campo],
      message: "Informe a carência em horas; use zero somente para Sem carência.",
    });
  }
});
export type ProdutoInput = z.infer<typeof produtoSchema>;

// Produto adotado do catálogo: as ações explícitas restauram nome e apresentação.
// Enviar null após apagar um valor existente continua compatível com versões antigas da interface.
export const patchProdutoSchema = produtoBaseSchema.omit({ produtoCatalogoId: true }).partial().extend({
  ativo: z.boolean().optional(),
  restaurarNome: z.literal(true).optional(),
  restaurarApresentacao: z.literal(true).optional(),
});
export type ProdutoPatchInput = z.infer<typeof patchProdutoSchema>;

// Filtro de produtos por seus tipos de uso — usado por
// /estoque/produtos para validar o query param `uso`.
export const usoQuerySchema = z.enum(["genetico", "sanitario", "nutricional"]);
export const produtosQuerySchema = z.object({
  id: z.string().uuid().optional(),
  fabricanteId: z.string().uuid().optional(),
  classificacaoTecnicaId: z.string().uuid().optional(),
  principioAtivoId: z.string().uuid().optional(),
  uso: usoQuerySchema.optional(),
  q: z.string().optional(),
  ativo: z.enum(["true", "false"]).optional(),
});
export type ProdutosQuery = z.infer<typeof produtosQuerySchema>;

export const tiposAplicacaoProdutoQuerySchema = z.object({
  pagina: z.coerce.number().int().positive().default(1),
  porPagina: z.coerce.number().int().min(1).max(10).default(10),
  busca: z.string().trim().max(120).default(""),
  selecionadoId: z.string().uuid().optional(),
}).strict();

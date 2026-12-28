import { patchParceiroSchema } from "../financeiro/schemas.js";
import { z } from "zod";
import { dataPessoa, LIMITE_LINHAS_IMPORTACAO, nomePessoa, valorPessoa } from "./entrada.js";
export { dataBanco, dataPessoa, diaISO, LIMITE_BYTES_PLANILHA } from "./entrada.js";
export const idPessoa = z.string().uuid();
export const unidadePessoa = z.enum(["MES", "DIARIA"]);

export const buscaPessoa = z.string().trim().max(100).default("");
export const consultaPessoas = z.object({
  q: buscaPessoa,
  historico: z.literal("nenhum").optional(),
  situacao: z.enum(["ATIVOS", "TODOS", "SAIDOS"]).default("ATIVOS"),
  participacao: z.enum(["NA_FOLHA", "FORA_DA_FOLHA"]).optional(),
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
});
const funcao = z.string().trim().max(140).transform(v => v || null).nullish();
export const entradaVinculo = z.object({
  funcao,
  admissao: dataPessoa,
  saida: dataPessoa.nullish(),
  valor: valorPessoa.nullish(),
  unidade: unidadePessoa.nullish(),
  chave: z.string().uuid(),
});
function validarEntradaVinculo(entrada: z.infer<typeof entradaVinculo>, ctx: z.RefinementCtx) {
  if (entrada.saida && entrada.saida < entrada.admissao) {
    ctx.addIssue({ code: "custom", path: ["saida"], message: "A saída deve ser na admissão ou depois dela" });
  }
  if (!!entrada.valor !== !!entrada.unidade) {
    ctx.addIssue({ code: "custom", path: [entrada.valor ? "unidade" : "valor"], message: "Informe o valor e sua unidade juntos" });
  }
}
const cadastroColaborador = patchParceiroSchema.omit({ nome: true, tipo: true, papeis: true, ativo: true }).strict();
export const criarPessoaSchema = entradaVinculo.extend({
  nome: nomePessoa, parceiroId: idPessoa.nullish(), cadastro: cadastroColaborador.optional(),
}).superRefine((entrada, ctx) => {
  validarEntradaVinculo(entrada, ctx);
  if (!entrada.cadastro) return;
  if (entrada.parceiroId) ctx.addIssue({ code: "custom", path: ["cadastro"], message: "Use o parceiro existente ou informe um novo cadastro." });
  if (entrada.nome.length > 120) ctx.addIssue({ code: "custom", path: ["nome"], message: "Informe um nome com até 120 caracteres." });
  if (entrada.cadastro.telefoneWhatsapp && !entrada.cadastro.telefone) {
    ctx.addIssue({ code: "custom", path: ["cadastro", "telefone"], message: "Informe o telefone do WhatsApp." });
  }
});
export const criarVinculoSchema = entradaVinculo.superRefine(validarEntradaVinculo);
const camposEditaveisVinculo = z.object({ funcao, saida: dataPessoa.nullish() });
export const editarVinculoSchema = camposEditaveisVinculo.extend({ anterior: camposEditaveisVinculo })
  .refine(v => v.funcao !== undefined || v.saida !== undefined, "Informe a alteração do vínculo")
  .refine(v => (v.funcao !== undefined) === (v.anterior.funcao !== undefined)
    && (v.saida !== undefined) === (v.anterior.saida !== undefined), {
    path: ["anterior"], message: "Informe o valor anterior de cada campo alterado",
  });
export const remuneracaoSchema = z.object({
  inicio: dataPessoa,
  valor: valorPessoa,
  unidade: unidadePessoa,
  chave: z.string().uuid(),
});
const linhaConfirmacao = z.object({
  id: z.string().min(1).max(200),
  aba: z.string().min(1).max(60),
  linha: z.number().int().min(1).max(1_048_576),
  nome: z.string().max(180),
  admissao: dataPessoa.nullable(),
  valor: valorPessoa.nullable(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
  decisao: z.enum(["CRIAR", "VINCULAR", "IGNORAR"]),
  funcionarioId: idPessoa.nullish(),
  parceiroId: idPessoa.nullish(),
}).superRefine((v, ctx) => {
  if (v.decisao === "IGNORAR") return;
  if (!v.admissao || !v.valor || !nomePessoa.safeParse(v.nome).success) {
    ctx.addIssue({ code: "custom", path: ["decisao"], message: "Corrija a linha na planilha ou escolha ignorar" });
  }
  if (v.decisao === "VINCULAR" && !!v.funcionarioId === !!v.parceiroId) {
    ctx.addIssue({ code: "custom", path: ["decisao"], message: "Confirme uma única identidade para vincular" });
  }
  if (v.decisao === "CRIAR" && (v.funcionarioId || v.parceiroId)) {
    ctx.addIssue({ code: "custom", path: ["decisao"], message: "Confira a decisão para esta identidade" });
  }
});
export const confirmarImportacaoSchema = z.object({
  chave: z.string().uuid(),
  linhas: z.array(linhaConfirmacao).min(1).max(LIMITE_LINHAS_IMPORTACAO),
}).refine(v => new Set(v.linhas.map(x => x.id)).size === v.linhas.length, "Cada linha da prévia deve aparecer uma vez");

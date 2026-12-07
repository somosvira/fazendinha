import { z } from "zod";
import { validarComposicao } from "../../../src/services/pecuaria/rebanho/composicao.calc.js";

const texto = z.string().trim().min(1);
const uuid = z.string().uuid();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const codigoOrigem = z.string().regex(/^(0|[1-9][0-9]{0,8})$/);
const codigoRaca = z.number().int().positive();
const raca = z.object({ id: uuid, ideagriId: codigoRaca, fracao64: z.number().int().min(1).max(64) }).strict();
const genitor = z.object({
  cdanimal: z.number().int().positive().max(2147483647),
  id: uuid.nullable(),
  nome: texto.max(120),
  codigo: texto.max(60).nullable(),
  fornecedor: texto.max(120).nullable(),
  identificadores: z.array(texto.max(180)).min(1),
  racas: z.array(raca).min(1),
}).strict();

const linha = z.object({
  codigo: codigoOrigem,
  motivo: texto,
  evidencias: z.record(z.string()),
});

const dose = linha.extend({
  decisao: z.literal("DOSE"),
  nome: texto.min(2).max(80),
  tipoSemen: z.enum(["CONVENCIONAL", "SEXADO_FEMEA", "SEXADO_MACHO"]),
  genitor,
  materialId: uuid.nullable(),
}).strict();

export const manifestoGeneticaSchema = z.object({
  versao: z.literal(1),
  fonte: z.literal("IDEAGRI_DADOS777"),
  hashPrevia: hash,
  hashOrigem: hash,
  autor: texto.max(120),
  usuarioId: z.number().int().positive().nullable(),
  destino: z.object({
    projeto: z.string().regex(/^[a-z][a-z0-9-]+$/),
    branch: z.string().regex(/^br-[a-z0-9-]+$/),
    endpoint: z.string().regex(/^ep-[a-z0-9-]+$/),
    banco: z.string().regex(/^[a-z0-9_]+$/),
    tenant: z.string().regex(/^[a-f0-9]{32}$/),
    timeline: z.string().regex(/^[a-f0-9]{32}$/),
    categoriaId: uuid,
    categoriaNome: texto,
  }).strict(),
  linhas: z.array(z.discriminatedUnion("decisao", [
    dose,
    linha.extend({ decisao: z.literal("COMERCIAL_UN") }).strict(),
    linha.extend({ decisao: z.literal("REVISAO") }).strict(),
    linha.extend({
      decisao: z.literal("HISTORICO"),
      legado: z.object({
        id: uuid, nome: texto, codigo: texto.nullable(), ativo: z.boolean(), sexo: z.enum(["F", "M"]),
        hashVinculo: hash, pedigrees: z.array(uuid), tentativas: z.array(uuid).min(1),
      }).strict(),
    }).strict(),
  ])).min(1),
}).strict().superRefine((manifesto, ctx) => {
  const codigos = new Set<string>();
  const novosGenitores = new Set<number>();
  const nomesDosNovosGenitores = new Set<string>();
  const nomesDosProdutos = new Set<string>();
  manifesto.linhas.forEach((item, index) => {
    const rejeitar = (message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["linhas", index], message });
    if (codigos.has(item.codigo)) rejeitar("Código de produto repetido");
    codigos.add(item.codigo);
    if (item.codigo === "999999" && item.decisao !== "HISTORICO") {
      rejeitar("O marcador histórico do IDEAGRI exige a decisão HISTORICO");
    }
    if (item.decisao === "HISTORICO") {
      const ids = [...item.legado.pedigrees, ...item.legado.tentativas];
      if (!codigoOrigem.safeParse(item.evidencias.cdanimal).success
          || Number(item.evidencias.ia) !== item.legado.tentativas.length
          || new Set(ids).size !== ids.length) rejeitar("Referências históricas incompletas");
    }
    if (item.decisao !== "DOSE") return;
    const nomeNormalizado = (valor: string) =>
      valor.normalize("NFD").replace(/\p{M}/gu, "").trim().replace(/\s+/gu, " ").toLowerCase();
    const nomeProduto = nomeNormalizado(item.nome);
    if (nomesDosProdutos.has(nomeProduto)) rejeitar("Nome de produto repetido");
    nomesDosProdutos.add(nomeProduto);
    const { genitor: pai } = item;
    const erros = validarComposicao(pai.racas.map(({ id, fracao64 }) => ({ sigla: id, fracao64 })));
    if (erros.length || pai.racas.reduce((soma, r) => soma + r.fracao64, 0) !== 64) {
      rejeitar("A composição documentada deve ter raças únicas e somar 64 avos");
    }
    if (item.codigo === "0" || pai.cdanimal === 999999) rejeitar("Sentinela não pode originar material");
    if (pai.id === null) {
      if (novosGenitores.has(pai.cdanimal)) rejeitar("Genitor novo repetido no lote");
      novosGenitores.add(pai.cdanimal);
      const nome = nomeNormalizado(pai.nome);
      if (nomesDosNovosGenitores.has(nome)) rejeitar("Nome de genitor novo repetido");
      nomesDosNovosGenitores.add(nome);
      if (/^(?:nao informado|desconhecido|indefinido|0)(?:\s|$)/.test(nome)) {
        rejeitar("Cadastre apenas genitor identificado por nome documentado ou número inequívoco");
      }
      if (item.materialId) rejeitar("Material existente exige ID de genitor validado");
    }
  });
});

export type ManifestoGenetica = z.infer<typeof manifestoGeneticaSchema>;

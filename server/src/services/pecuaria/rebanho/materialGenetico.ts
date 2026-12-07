import type { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { FinanceiroError } from "../../financeiro/regras.js";
import { listarSaldos } from "../../estoque/estoque.js";
import { criarProdutoTx } from "../../estoque/produtos.js";
import { produtoCompativel } from "./material-genetico.calc.js";
import { auditar, RebanhoError, traduzirConflitoUnico, travarAnimais, type DbPecuaria } from "./regras.js";
import type { CriarMaterialGeneticoInput, EditarMaterialGeneticoInput, ListarMaterialGeneticoQuery } from "./schemas.js";

type TipoSemen = "CONVENCIONAL" | "SEXADO_FEMEA" | "SEXADO_MACHO";

export type GenitorMaterialDTO =
  | { tipo: "ANIMAL"; id: string; nome: string | null; brinco: string }
  | { tipo: "EXTERNO"; id: string; nome: string; codigo: string | null };

export interface MaterialGeneticoDTO {
  id: string;
  nome: string;
  ativo: boolean;
  tipo: "SEMEN" | "EMBRIAO";
  tipoSemen: TipoSemen | null;
  touro: GenitorMaterialDTO | null;
  doadora: GenitorMaterialDTO | null;
  observacao: string | null;
  produtos: ProdutoMaterialDTO[];
  /** Produto da associação original ou único produto disponível, para leitores anteriores. */
  produto: ProdutoMaterialDTO | null;
  saldo: number | null;
}

interface ProdutoMaterialDTO {
  id: string;
  nome: string;
  unidade: string;
  ativo: boolean;
  categoriaNome: string | null;
  rastrearPartidas: boolean;
  /** Saldo no sítio consultado (null = produto ainda sem movimento no estoque). */
  saldo: number | null;
}

const ROTULO_SEMEN: Record<TipoSemen, string> = {
  CONVENCIONAL: "convencional",
  SEXADO_FEMEA: "sexado fêmea",
  SEXADO_MACHO: "sexado macho",
};

const includeMaterial = {
  touro: true,
  touroExterno: true,
  doadora: true,
  doadoraExterna: true,
  produtos: {
    select: { id: true, nome: true, unidade: true, ativo: true, rastrearPartidas: true, categoria: { select: { nome: true } } },
    orderBy: [{ nome: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.MaterialGeneticoInclude;

type MaterialComRelacoes = Prisma.MaterialGeneticoGetPayload<{ include: typeof includeMaterial }>;

function genitorDTO(animal: { id: string; nome: string | null; brinco: string } | null, externo: { id: string; nome: string; codigo: string | null } | null): GenitorMaterialDTO | null {
  if (animal) return { tipo: "ANIMAL", id: animal.id, nome: animal.nome, brinco: animal.brinco };
  if (externo) return { tipo: "EXTERNO", id: externo.id, nome: externo.nome, codigo: externo.codigo };
  return null;
}

function dto(m: MaterialComRelacoes, saldos?: Map<string, number>): MaterialGeneticoDTO {
  const produtos = m.produtos.map(({ categoria, ...p }) => ({ ...p, categoriaNome: categoria?.nome ?? null, saldo: saldos?.get(p.id) ?? null }));
  const produto = produtoCompativel(produtos, m.produtoId);
  return {
    id: m.id,
    nome: m.nome,
    ativo: m.ativo,
    tipo: m.tipo,
    tipoSemen: m.tipoSemen,
    touro: genitorDTO(m.touro, m.touroExterno),
    doadora: genitorDTO(m.doadora, m.doadoraExterna),
    observacao: m.observacao,
    produtos,
    produto,
    saldo: produto?.saldo ?? null,
  };
}

type RefGenitor = { tipo: "ANIMAL" | "EXTERNO"; id: string };

async function travarGenitores(db: DbPecuaria, ...refs: (RefGenitor | null | undefined)[]) {
  await travarAnimais(db, refs.flatMap(ref => ref?.tipo === "ANIMAL" ? [ref.id] : []));
  const externos = refs.flatMap(ref => ref?.tipo === "EXTERNO" ? [ref.id] : []);
  if (externos.length) await db.$queryRaw`SELECT id FROM pecuaria."GenitorExterno" WHERE id = ANY(${externos}::text[]) ORDER BY id FOR SHARE`;
}

/** Carrega o genitor e confere o sexo; devolve o nome usado para sugerir o nome do produto. */
async function resolverGenitor(db: DbPecuaria, ref: RefGenitor, sexo: "F" | "M", campo: "touro" | "doadora"): Promise<string> {
  const papel = campo === "touro" ? "O touro" : "A doadora";
  if (ref.tipo === "ANIMAL") {
    const a = await db.animal.findUnique({ where: { id: ref.id } });
    if (!a) throw new RebanhoError("NAO_ENCONTRADO", `${papel} não foi encontrado(a)`, campo);
    if (a.sexo !== sexo) throw new RebanhoError("VALIDACAO", `${papel} precisa ser ${sexo === "M" ? "macho" : "fêmea"}`, campo);
    return a.nome ? `${a.brinco} ${a.nome}` : a.brinco;
  }
  const g = await db.genitorExterno.findUnique({ where: { id: ref.id } });
  if (!g) throw new RebanhoError("NAO_ENCONTRADO", `${papel} não foi encontrado(a)`, campo);
  if (!g.ativo) throw new RebanhoError("VALIDACAO", `${papel} está inativo(a)`, campo);
  if (g.sexo !== sexo) throw new RebanhoError("VALIDACAO", `${papel} precisa ser ${sexo === "M" ? "macho" : "fêmea"}`, campo);
  return g.nome;
}

export function nomeSugerido(tipo: "SEMEN" | "EMBRIAO", touro: string | null, doadora: string | null, tipoSemen: TipoSemen | null): string {
  if (tipo === "EMBRIAO") return `Embrião ${[touro, doadora].filter(Boolean).join(" × ")}`;
  return tipoSemen && tipoSemen !== "CONVENCIONAL" ? `Sêmen ${touro} (${ROTULO_SEMEN[tipoSemen]})` : `Sêmen ${touro}`;
}

async function saldosGeneticos(propriedadeId: number | null, produtoIds: string[]): Promise<Map<string, number>> {
  if (!produtoIds.length) return new Map();
  const saldos = await listarSaldos({ propriedadeId, produtoIds });
  return new Map(saldos.map((s) => [s.produtoId, s.saldo]));
}

export async function listarMaterialGenetico(filtros: Partial<ListarMaterialGeneticoQuery> = {}, propriedadeId: number | null = null): Promise<MaterialGeneticoDTO[]> {
  const materiais = await prisma.materialGenetico.findMany({
    where: {
      ...(filtros.tipo ? { tipo: filtros.tipo } : {}),
      ...(filtros.incluirInativos ? {} : { ativo: true }),
      ...(filtros.q ? { nome: { contains: filtros.q, mode: "insensitive" } } : {}),
    },
    include: { ...includeMaterial, produtos: { ...includeMaterial.produtos, where: filtros.incluirInativos ? {} : { ativo: true } } },
    orderBy: [{ nome: "asc" }, { id: "asc" }],
  });
  const saldos = await saldosGeneticos(propriedadeId, materiais.flatMap((m) => m.produtos.map((p) => p.id)));
  return materiais.map((m) => dto(m, saldos));
}

export async function criarMaterialGenetico(input: CriarMaterialGeneticoInput, usuarioId: number | null): Promise<MaterialGeneticoDTO> {
  const tipoSemen = input.tipo === "SEMEN" ? (input.tipoSemen === undefined && input.produto ? "CONVENCIONAL" : input.tipoSemen ?? null) : null;
  try {
    const criado = await prisma.$transaction(async (tx) => {
      await travarGenitores(tx, input.touro, input.doadora);
      const nomeTouro = input.touro ? await resolverGenitor(tx, input.touro, "M", "touro") : null;
      const nomeDoadora = input.doadora ? await resolverGenitor(tx, input.doadora, "F", "doadora") : null;
      if (!input.nome && !input.produto?.nome && !nomeTouro && !nomeDoadora) throw new RebanhoError("VALIDACAO", "Informe o nome do material", "nome");
      const nome = input.nome ?? input.produto?.nome ?? nomeSugerido(input.tipo, nomeTouro, nomeDoadora, tipoSemen);
      const identidade = await tx.materialGenetico.create({
        data: {
          nome,
          tipo: input.tipo,
          tipoSemen,
          touroId: input.touro?.tipo === "ANIMAL" ? input.touro.id : null,
          touroExternoId: input.touro?.tipo === "EXTERNO" ? input.touro.id : null,
          doadoraId: input.doadora?.tipo === "ANIMAL" ? input.doadora.id : null,
          doadoraExternaId: input.doadora?.tipo === "EXTERNO" ? input.doadora.id : null,
          observacao: input.observacao ?? null,
          criadoPorId: usuarioId,
        },
        select: { id: true },
      });
      if (input.produto) {
        const categoria = await tx.categoria.findFirst({ where: { id: input.produto.categoriaId, ativo: true } });
        if (!categoria) throw new RebanhoError("VALIDACAO", "Categoria não encontrada ou inativa", "categoriaId");
        const produto = await criarProdutoTx(tx, {
          nome: input.produto.nome ?? nome,
          unidade: input.tipo === "SEMEN" ? "DOSE" : "UN",
          categoriaId: categoria.id,
          usoGenetico: true,
          materialGeneticoId: identidade.id,
          centroCustoIds: input.produto.centroCustoIds ?? [],
          fornecedorIds: input.produto.fornecedorIds ?? [],
        }, usuarioId);
        await tx.materialGenetico.update({ where: identidade, data: { produtoId: produto.id } });
      }
      const material = await tx.materialGenetico.findUniqueOrThrow({ where: identidade, include: includeMaterial });
      await auditar(tx, { entidade: "MaterialGenetico", entidadeId: material.id, acao: "CADASTRO", usuarioId, depois: material });
      return material;
    });
    return dto(criado);
  } catch (erro) {
    if (erro instanceof FinanceiroError) throw new RebanhoError(erro.code === "CONFLITO" ? "CONFLITO" : "VALIDACAO", erro.message, erro.campo);
    traduzirConflitoUnico(erro, { nome: "Já existe um produto com este nome — informe outro nome" });
  }
}

export async function editarMaterialGenetico(id: string, input: EditarMaterialGeneticoInput, usuarioId: number | null): Promise<MaterialGeneticoDTO> {
  const atualizado = await prisma.$transaction(async (tx) => {
    await travarGenitores(tx, input.touro, input.doadora);
    await tx.$queryRaw`SELECT id FROM pecuaria."MaterialGenetico" WHERE id = ${id} FOR UPDATE`;
    const anterior = await tx.materialGenetico.findUnique({ where: { id } });
    if (!anterior) throw new RebanhoError("NAO_ENCONTRADO", "Material genético não encontrado");
    if (anterior.tipo === "EMBRIAO" && input.tipoSemen) throw new RebanhoError("VALIDACAO", "Tipo de sêmen só vale para sêmen", "tipoSemen");
    if (input.touro) {
      if (anterior.touroId || anterior.touroExternoId) throw new RebanhoError("CONFLITO", "Este material já tem touro registrado", "touro");
      await resolverGenitor(tx, input.touro, "M", "touro");
    }
    if (input.doadora) {
      if (anterior.tipo !== "EMBRIAO") throw new RebanhoError("VALIDACAO", "Doadora só vale para embrião", "doadora");
      if (anterior.doadoraId || anterior.doadoraExternaId) throw new RebanhoError("CONFLITO", "Este embrião já tem doadora registrada", "doadora");
      await resolverGenitor(tx, input.doadora, "F", "doadora");
    }
    const material = await tx.materialGenetico.update({
      where: { id },
      data: {
        nome: input.nome,
        ativo: input.ativo,
        tipoSemen: input.tipoSemen,
        ...(input.touro?.tipo === "ANIMAL" ? { touroId: input.touro.id } : {}),
        ...(input.touro?.tipo === "EXTERNO" ? { touroExternoId: input.touro.id } : {}),
        ...(input.doadora?.tipo === "ANIMAL" ? { doadoraId: input.doadora.id } : {}),
        ...(input.doadora?.tipo === "EXTERNO" ? { doadoraExternaId: input.doadora.id } : {}),
        ...(input.observacao !== undefined ? { observacao: input.observacao } : {}),
      },
      include: includeMaterial,
    });
    await auditar(tx, { entidade: "MaterialGenetico", entidadeId: id, acao: "EDICAO", usuarioId, antes: anterior, depois: material });
    return material;
  });
  return dto(atualizado);
}

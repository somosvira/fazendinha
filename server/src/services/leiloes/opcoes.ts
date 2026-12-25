// Cadastros que a área Leilões precisa sem depender do acesso ao Financeiro: parceiros (leiloeiras,
// vendedores, sócios e quem mantém o animal), centros de custo e categorias ativos.
import { prisma } from "../../db.js";
import { criarParceiro } from "../financeiro/parceiros.js";
import { papeisDoParceiro, parceiroComercial } from "../financeiro/papeis.js";

export async function opcoesLeiloes() {
  const [parceiros, centrosCusto, categorias] = await Promise.all([
    prisma.parceiro.findMany({
      where: { ativo: true, ...parceiroComercial }, orderBy: { nome: "asc" },
      select: { id: true, nome: true, tipo: true, papeis: { select: { papel: true } } },
    }),
    prisma.centroCusto.findMany({ where: { ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.categoria.findMany({ where: { ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
  ]);
  return {
    parceiros: parceiros.map((p) => ({ id: p.id, nome: p.nome, papeis: papeisDoParceiro(p) })),
    centrosCusto,
    categorias,
  };
}

export async function criarParceiroLeilao(input: { nome: string; papel: "SOCIO_CONDOMINIO" | "FORNECEDOR"; documento?: string | null }, usuarioId: number | null) {
  const parceiro = await criarParceiro({ nome: input.nome, documento: input.documento ?? undefined, papeis: [input.papel], usuarioId } as Parameters<typeof criarParceiro>[0]);
  return { id: parceiro!.id, nome: parceiro!.nome, papeis: [input.papel] };
}

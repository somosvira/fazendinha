// Doadora e touro de um ativo de genética: animal do rebanho, genitor de fora já cadastrado ou cadastro rápido
// (com dedupe por nome e sexo, como o animal de fora do arremate).
import type { Prisma } from "@prisma/client";
import { criarGenitorTx } from "../pecuaria/rebanho/genitores.js";
import { LeiloesError, type GenitorRef } from "./schemas.js";

export type GenitorResolvido = { animalId: string | null; genitorExternoId: string | null; nome: string };

export async function resolverGenitorTx(
  tx: Prisma.TransactionClient,
  ref: GenitorRef,
  sexo: "F" | "M",
  usuarioId: number | null,
  campo: string,
  /** Sítio onde o arremate é gravado: animal do rebanho só vale se estiver nele. */
  propriedadeId: number,
): Promise<GenitorResolvido> {
  const rotulo = sexo === "F" ? "a doadora" : "o touro";
  if ("animalId" in ref) {
    const a = await tx.animal.findFirst({ where: { id: ref.animalId }, select: { id: true, nome: true, brinco: true, sexo: true } });
    // Fora do sítio de escrita, a mesma mensagem de "não achou": não revela animal de outro sítio.
    const local = a ? await tx.localizacaoAnimal.findFirst({ where: { animalId: a.id }, orderBy: [{ ate: { sort: "desc", nulls: "first" } }, { desde: "desc" }], select: { propriedadeId: true } }) : null;
    if (!a || a.sexo !== sexo || (local && local.propriedadeId !== propriedadeId)) throw new LeiloesError("VALIDACAO", `Selecione ${rotulo} no rebanho`, campo);
    return { animalId: a.id, genitorExternoId: null, nome: a.nome ?? `Animal ${a.brinco}` };
  }
  if ("genitorExternoId" in ref) {
    const g = await tx.genitorExterno.findFirst({ where: { id: ref.genitorExternoId, ativo: true }, select: { id: true, nome: true, sexo: true } });
    if (!g || g.sexo !== sexo) throw new LeiloesError("VALIDACAO", `Selecione ${rotulo} cadastrad${sexo === "F" ? "a" : "o"}`, campo);
    return { animalId: null, genitorExternoId: g.id, nome: g.nome };
  }
  const nome = ref.novo.nome.trim();
  const existente = await tx.genitorExterno.findFirst({ where: { sexo, nome: { equals: nome, mode: "insensitive" }, ativo: true }, select: { id: true, nome: true } });
  if (existente) return { animalId: null, genitorExternoId: existente.id, nome: existente.nome };
  const criado = await criarGenitorTx(tx, { sexo, nome, codigo: ref.novo.registro?.trim() || null, composicao: [] }, usuarioId);
  return { animalId: null, genitorExternoId: criado.id, nome };
}

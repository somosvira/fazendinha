import type { Prisma } from "@prisma/client";

/**
 * Lastro de um fato da ficha: quem registrou, quando, e se ele nasceu no cadastro do animal
 * (e, por consequência, na compra que cadastrou o animal). Só afirma o que os registros comprovam.
 */
export type LastroFatoAnimal = {
  autorNome: string | null;
  /** Data do fato (dia), quando o registro a informa. */
  dataFato: string | null;
  registradoEm: string | null;
  /**
   * CADASTRO: fato gravado junto com o cadastro do animal. `compra` aparece quando o animal
   * tem compra vinculada por item. POSTERIOR: registrado depois do cadastro, com autoria própria.
   * NAO_COMPROVADA: não há evento de cadastro para comparar.
   */
  origem: "CADASTRO" | "POSTERIOR" | "NAO_COMPROVADA";
  compra: { operacaoId: string; numero: number; data: string; status: string; autorNome: string | null } | null;
};

/**
 * O cadastro grava localização, finalidade, papel e peso de entrada e só então o evento
 * CADASTRO, tudo na mesma transação. Outra transação não enxerga o animal antes disso, então
 * um fato do animal gravado até o instante do evento só pode ter vindo do próprio cadastro.
 */
export function origemDoFato(criadoEm: Date | null, cadastroEm: Date | null): LastroFatoAnimal["origem"] {
  if (!criadoEm || !cadastroEm) return "NAO_COMPROVADA";
  return criadoEm.getTime() <= cadastroEm.getTime() ? "CADASTRO" : "POSTERIOR";
}

const dia = (d: Date | null | undefined) => d ? d.toISOString().slice(0, 10) : null;

type Fato = { criadoEm: Date | null; criadoPorId: number | null; dataFato: Date | null };

async function carregarFato(tx: Prisma.TransactionClient, animalId: string, entidade: string, entidadeId: string): Promise<Fato | null> {
  if (entidade === "LocalizacaoAnimal") {
    const f = await tx.localizacaoAnimal.findFirst({ where: { id: entidadeId, animalId }, select: { criadoEm: true, criadoPorId: true, desde: true } });
    return f && { criadoEm: f.criadoEm, criadoPorId: f.criadoPorId, dataFato: f.desde };
  }
  if (entidade === "FinalidadeAnimal" || entidade === "DestinoAnimal") {
    const f = await tx.finalidadeAnimal.findFirst({ where: { id: entidadeId, animalId }, select: { criadoEm: true, criadoPorId: true, desde: true } });
    return f && { criadoEm: f.criadoEm, criadoPorId: f.criadoPorId, dataFato: f.desde };
  }
  if (entidade === "Pesagem") {
    const f = await tx.pesagem.findFirst({ where: { id: entidadeId, animalId }, select: { criadoEm: true, criadoPorId: true, data: true } });
    return f && { criadoEm: f.criadoEm, criadoPorId: f.criadoPorId, dataFato: f.data };
  }
  if (entidade === "PeriodoReprodutivoAnimal") {
    const f = await tx.periodoReprodutivoAnimal.findFirst({ where: { id: entidadeId, animalId }, select: { criadoEm: true, criadoPorId: true, inicio: true } });
    return f && { criadoEm: f.criadoEm, criadoPorId: f.criadoPorId, dataFato: f.inicio };
  }
  return null;
}

/** Null quando a entidade não é um fato com lastro próprio ou não pertence ao animal. */
export async function lastroFatoAnimalTx(tx: Prisma.TransactionClient, animalId: string, entidade: string, entidadeId: string): Promise<LastroFatoAnimal | null> {
  const fato = await carregarFato(tx, animalId, entidade, entidadeId);
  if (!fato) return null;
  const cadastro = await tx.auditoriaPecuaria.findFirst({
    where: { entidade: "Animal", entidadeId: animalId, acao: "CADASTRO" }, orderBy: [{ em: "asc" }, { id: "asc" }], select: { em: true },
  });
  const origem = origemDoFato(fato.criadoEm, cadastro?.em ?? null);
  // Mesma escolha da ficha: a compra vigente antes de uma original cancelada pela correção.
  const item = origem === "CADASTRO" ? await tx.itemOperacao.findFirst({
    where: { animalId, operacao: { tipo: "COMPRA_ANIMAIS", status: { in: ["CONFIRMADA", "CANCELADA"] } } },
    select: { operacao: { select: { id: true, numero: true, data: true, status: true, criadoPor: { select: { nome: true } } } } },
    orderBy: [{ operacao: { status: "asc" } }, { operacao: { data: "desc" } }, { operacao: { numero: "desc" } }],
  }) : null;
  const autor = fato.criadoPorId != null ? await tx.usuario.findUnique({ where: { id: fato.criadoPorId }, select: { nome: true } }) : null;
  return {
    autorNome: autor?.nome ?? null,
    dataFato: dia(fato.dataFato),
    registradoEm: fato.criadoEm?.toISOString() ?? null,
    origem,
    compra: item ? { operacaoId: item.operacao.id, numero: item.operacao.numero, data: dia(item.operacao.data)!, status: item.operacao.status, autorNome: item.operacao.criadoPor?.nome ?? null } : null,
  };
}

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { RebanhoError } from "../rebanho/regras.js";

function hash(valor: unknown) {
  return createHash("sha256").update(JSON.stringify(valor)).digest("hex");
}

/** A configuração atual do sítio considera ocorrências válidas do animal na data do fato. */
export async function resolverAlertasSanitariosTx(
  tx: Prisma.TransactionClient, animalId: string, propriedadeId: number, data: Date, acao: string,
) {
  const regras = await tx.regraSanitariaReprodutiva.findMany({
    where: { propriedadeId, acao, ativo: true },
    orderBy: { id: "asc" },
    select: { id: true, doencaId: true, efeito: true, motivo: true, atualizadoEm: true },
  });
  const ocorrencias = regras.length === 0 ? [] : await tx.ocorrenciaSanitaria.findMany({
    where: {
      animalId, status: "VALIDO", inicio: { lte: data }, OR: [{ fim: null }, { fim: { gte: data } }],
      doencaId: { in: regras.map((regra) => regra.doencaId) },
    },
    orderBy: { id: "asc" },
    select: { id: true, doencaId: true, inicio: true, fim: true, atualizadoEm: true },
  });
  const aplicaveis = regras.flatMap((regra) => {
    const evidencias = ocorrencias.filter((ocorrencia) => ocorrencia.doencaId === regra.doencaId);
    if (evidencias.length === 0) return [];
    const { id, motivo, efeito, doencaId, atualizadoEm } = regra;
    return [{ id, motivo, efeito, doencaId, atualizadoEm, evidencias }];
  });
  return {
    aplicaveis,
    revisao: hash([animalId, propriedadeId, data, acao, aplicaveis]),
  };
}

/** Contrato de consulta usado também por avaliação e programação IATF. */
export async function consultaAlertasSanitariosTx(
  tx: Prisma.TransactionClient, animalId: string, propriedadeId: number, data: Date, acao: string,
) {
  const { aplicaveis } = await resolverAlertasSanitariosTx(tx, animalId, propriedadeId, data, acao);
  return aplicaveis.map(({ motivo, efeito, doencaId }) => ({ motivo, efeito, doencaId }));
}

export const MENSAGEM_BLOQUEIO_SANITARIO = "Uma regra sanitária impede esta ação na data informada";
export const MENSAGEM_AVISO_SANITARIO = "Confirme ciência dos avisos sanitários para esta ação";

export class ConflitoSanitario extends RebanhoError {
  constructor(
    readonly codigoSanitario: "REVISAO_SANITARIA_ALTERADA" | "BLOQUEIO_SANITARIO",
    mensagem: string,
    campo: string,
  ) {
    super("CONFLITO", mensagem, campo);
  }
}

export type RevisaoSanitariaInput = { revisao?: string; obrigatoria?: boolean };

export function conferirAlertasSanitarios(
  { aplicaveis, revisao }: Awaited<ReturnType<typeof resolverAlertasSanitariosTx>>,
  cienciaSanitaria: boolean,
  conferencia: RevisaoSanitariaInput,
) {
  const bloqueios = aplicaveis.filter((regra) => regra.efeito === "BLOQUEAR");
  if (bloqueios.length) {
    if (conferencia.obrigatoria || conferencia.revisao !== undefined)
      throw new ConflitoSanitario("BLOQUEIO_SANITARIO", MENSAGEM_BLOQUEIO_SANITARIO, "animalId");
    throw new RebanhoError("VALIDACAO", `Regra sanitária impede esta ação: ${bloqueios.map((regra) => regra.motivo).join("; ")}`, "animalId");
  }
  if (
    (conferencia.revisao !== undefined && conferencia.revisao !== revisao) ||
    (conferencia.obrigatoria && aplicaveis.length > 0 && conferencia.revisao === undefined)
  ) {
    throw new ConflitoSanitario(
      "REVISAO_SANITARIA_ALTERADA",
      "A conferência sanitária mudou. Consulte novamente para confirmar o registro",
      "cienciaSanitaria",
    );
  }
  if (aplicaveis.length && !cienciaSanitaria)
    throw new RebanhoError("VALIDACAO", "Confirme ciência dos alertas sanitários configurados para esta ação", "cienciaSanitaria");
  return aplicaveis.length ? revisao : null;
}

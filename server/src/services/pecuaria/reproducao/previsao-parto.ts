import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { auditar } from "../rebanho/regras.js";
import { transacaoPecuaria } from "../transacao.js";
import {
  CONFIGURACAO_PADRAO_PREVISAO_PARTO,
  DURACAO_GESTACAO_MAX_DIAS,
  IDADE_EMBRIAO_MAX_DIAS,
  type ParametrosPrevisaoParto,
} from "./previsao-parto.calc.js";

export const configuracaoPrevisaoPartoSchema = z.object({
  propriedadeId: z.number().int().positive(),
  duracaoGestacaoDias: z.number().int().min(1).max(DURACAO_GESTACAO_MAX_DIAS),
  idadeEmbriaoReferenciaDias: z.number().int().min(0).max(IDADE_EMBRIAO_MAX_DIAS),
}).strict().refine(
  (parametros) => parametros.idadeEmbriaoReferenciaDias < parametros.duracaoGestacaoDias,
  { path: ["idadeEmbriaoReferenciaDias"], message: "A idade do embrião deve ser menor que a duração da gestação." },
);

const parametrosSelecionados = {
  duracaoGestacaoDias: true,
  idadeEmbriaoReferenciaDias: true,
} as const;

export async function obterConfiguracaoPrevisaoPartoTx(
  tx: Prisma.TransactionClient,
  propriedadeId: number,
): Promise<ParametrosPrevisaoParto> {
  return await tx.configuracaoPrevisaoParto.findUnique({
    where: { propriedadeId },
    select: parametrosSelecionados,
  }) ?? CONFIGURACAO_PADRAO_PREVISAO_PARTO;
}

export function salvarConfiguracaoPrevisaoParto(
  propriedadeId: number,
  parametros: ParametrosPrevisaoParto,
  atualizadoPorId: number | null,
) {
  return transacaoPecuaria(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pec-config-previsao-parto:${propriedadeId}`}))`;
    const antes = await tx.configuracaoPrevisaoParto.findUnique({
      where: { propriedadeId },
      select: parametrosSelecionados,
    });
    if (antes?.duracaoGestacaoDias === parametros.duracaoGestacaoDias &&
        antes.idadeEmbriaoReferenciaDias === parametros.idadeEmbriaoReferenciaDias) return antes;

    const atual = await tx.configuracaoPrevisaoParto.upsert({
      where: { propriedadeId },
      create: { propriedadeId, ...parametros, atualizadoPorId },
      update: { ...parametros, atualizadoPorId },
      select: parametrosSelecionados,
    });
    await auditar(tx, {
      entidade: "ConfiguracaoPrevisaoParto",
      entidadeId: String(propriedadeId),
      propriedadeId,
      acao: antes ? "ALTERACAO" : "REGISTRO",
      usuarioId: atualizadoPorId,
      antes: antes ?? CONFIGURACAO_PADRAO_PREVISAO_PARTO,
      depois: atual,
    });
    return atual;
  });
}

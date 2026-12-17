import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../../db.js";
import { auditar, RebanhoError } from "../../rebanho/regras.js";
import { transacaoPecuaria } from "../../transacao.js";
import { padraoSecagem, type RegraSecagem } from "./secagem.calc.js";

const campos = { versao: true, ativo: true, antecedenciaDias: true } as const;
export const configuracaoAvisoSecagemSchema = z.object({
  versao: z.number().int().min(0),
  ativo: z.boolean(),
  antecedenciaDias: z.number().int().min(1).max(365),
}).strict();

export async function obterConfiguracaoAvisoSecagem(
  tx: Pick<Prisma.TransactionClient, "configuracaoAvisoSecagem"> = prisma,
): Promise<RegraSecagem> {
  return await tx.configuracaoAvisoSecagem.findFirst({
    orderBy: { versao: "desc" }, select: campos,
  }) ?? padraoSecagem;
}

export function configurarAvisoSecagem(entrada: unknown, usuarioId: number) {
  const dados = configuracaoAvisoSecagemSchema.parse(entrada);
  return transacaoPecuaria(async tx => {
    // Mesmo lock do avaliador. A próxima varredura deve começar sem cursor da versão antiga.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('avaliacao-alertas-reproducao',0))`;
    const antes = await obterConfiguracaoAvisoSecagem(tx);
    if (dados.ativo === antes.ativo && dados.antecedenciaDias === antes.antecedenciaDias) return antes;
    if (antes.versao !== dados.versao) {
      throw new RebanhoError("CONFLITO", "O aviso de secagem foi alterado. Atualize a configuração antes de salvar.");
    }
    const depois = await tx.configuracaoAvisoSecagem.create({
      data: { ...dados, versao: antes.versao + 1, criadoPorId: usuarioId },
      select: campos,
    });
    await auditar(tx, {
      entidade: "ConfiguracaoAvisoSecagem", entidadeId: depois.versao,
      acao: "CONFIGURACAO", usuarioId, antes, depois,
    });
    await tx.avaliacaoAlertas.upsert({
      where: { id: "reproducao" },
      create: { id: "reproducao", produtor: "reproducao", estado: "DESATUALIZADO" },
      update: { estado: "DESATUALIZADO", diaCoberto: null, cursor: null, erro: null },
    });
    return depois;
  });
}

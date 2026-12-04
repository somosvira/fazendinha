import type { ModoFinanceiro, Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../../db.js";
import { auditar, FinanceiroError } from "./regras.js";
import type { configuracaoGastosSchema } from "./schemas.js";

export const propriedadeComContas = { modoFinanceiro: "CONTAS" } as const;
export const movimentosContaVisiveis = { where: { conta: { propriedade: propriedadeComContas } } } as const;

type ConfiguracaoGastos = { modo: ModoFinanceiro; bancos: string[] };
type DbPropriedade = Pick<Prisma.TransactionClient, "propriedade">;

export function normalizarNomeBanco(nome: string) {
  return nome.normalize("NFC").trim().replace(/\s+/g, " ");
}

export function chaveNomeBanco(nome: string) {
  return normalizarNomeBanco(nome).toLocaleLowerCase("pt-BR");
}

export async function obterConfiguracaoGastos(propriedadeId: number, db: DbPropriedade = prisma): Promise<ConfiguracaoGastos> {
  if (!Number.isInteger(propriedadeId) || propriedadeId < 1 || propriedadeId > 2_147_483_647) {
    throw new FinanceiroError("VALIDACAO", "Selecione um sítio ativo para continuar");
  }
  const sitio = await db.propriedade.findUnique({
    where: { id: propriedadeId, ativo: true },
    select: { modoFinanceiro: true, bancosReferencia: true },
  });
  if (!sitio) throw new FinanceiroError("VALIDACAO", "Selecione um sítio ativo para continuar");
  return { modo: sitio.modoFinanceiro, bancos: sitio.bancosReferencia };
}

export async function listarModosFinanceiros(propriedadeId: number | null) {
  const sitios = await prisma.propriedade.findMany({
    where: { ativo: true, ...(propriedadeId != null ? { id: propriedadeId } : {}) },
    select: { id: true, modoFinanceiro: true },
  });
  return Object.fromEntries(sitios.map(sitio => [sitio.id, sitio.modoFinanceiro]));
}

export async function temPropriedadeComContas(propriedadeId?: number | null) {
  return (await prisma.propriedade.count({
    where: { ...propriedadeComContas, ...(propriedadeId != null ? { id: propriedadeId } : { ativo: true }) },
  })) > 0;
}

// Emissões coexistem. Sob serialização, FOR SHARE rejeita um snapshot anterior à troca de modo.
export async function lerConfiguracaoGastosTx(tx: Prisma.TransactionClient, propriedadeId: number) {
  await tx.$executeRaw`SELECT id FROM public."Propriedade" WHERE id = ${propriedadeId} FOR SHARE`;
  return obterConfiguracaoGastos(propriedadeId, tx);
}

export async function alterarConfiguracaoGastos(propriedadeId: number, input: z.infer<typeof configuracaoGastosSchema>, usuarioId?: number | null) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM public."Propriedade" WHERE id = ${propriedadeId} FOR NO KEY UPDATE`;
    const antes = await obterConfiguracaoGastos(propriedadeId, tx);
    const depois = { modo: input.modo, bancos: input.bancos ?? antes.bancos };
    await tx.propriedade.update({ where: { id: propriedadeId, ativo: true }, data: { modoFinanceiro: depois.modo, bancosReferencia: depois.bancos } });
    await auditar(tx, { entidade: "Propriedade", entidadeId: String(propriedadeId), acao: "CONFIGURACAO_FINANCEIRA_ATUALIZADA", usuarioId, antes, depois });
    return depois;
  });
}

export function exigirModoContas(configuracao: ConfiguracaoGastos) {
  if (configuracao.modo === "GASTOS") throw new FinanceiroError("CONFLITO", "Esta ação depende de contas financeiras. O sítio usa o modo Gastos");
}

export function resolverVinculoFinanceiro(
  configuracao: ConfiguracaoGastos,
  dados: { contaId?: string; bancoReferencia?: string },
  prefixoCampo = "",
): { modo: "CONTAS"; contaId: string } | { modo: "GASTOS"; bancoReferencia?: string } {
  if (configuracao.modo === "CONTAS") {
    if (dados.bancoReferencia !== undefined) throw new FinanceiroError("VALIDACAO", "Selecione uma conta financeira neste sítio", `${prefixoCampo}bancoReferencia`);
    if (!dados.contaId) throw new FinanceiroError("VALIDACAO", "Selecione a conta financeira", `${prefixoCampo}contaId`);
    return { modo: "CONTAS", contaId: dados.contaId };
  }
  if (dados.contaId !== undefined) throw new FinanceiroError("VALIDACAO", "O modo Gastos usa apenas bancos de referência", `${prefixoCampo}contaId`);
  if (dados.bancoReferencia === undefined) return { modo: "GASTOS" };
  const chave = chaveNomeBanco(dados.bancoReferencia);
  const bancoReferencia = configuracao.bancos.find(nome => chaveNomeBanco(nome) === chave);
  if (!bancoReferencia) throw new FinanceiroError("VALIDACAO", "Selecione um banco de referência cadastrado neste sítio", `${prefixoCampo}bancoReferencia`);
  return { modo: "GASTOS", bancoReferencia };
}

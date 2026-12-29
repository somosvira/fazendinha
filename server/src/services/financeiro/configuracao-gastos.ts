import { createHash } from "node:crypto";
import type { ModoFinanceiro, Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../../db.js";
import { auditar, FinanceiroError } from "./regras.js";
import type { configuracaoGastosSchema } from "./schemas.js";

export const MENSAGEM_GASTOS_COM_ESTOQUE_UNICO = "Com o estoque único, todos os sítios usam o modo Gastos.";

export const propriedadeComContas = { modoFinanceiro: "CONTAS" } as const;
export const movimentosContaVisiveis = {
  where: { conta: { propriedade: propriedadeComContas }, transacao: { propriedade: propriedadeComContas } },
} as const;
export const operacoesBancarias = new Set(["APORTE", "RETIRADA", "TRANSFERENCIA_FINANCEIRA"]);

export function podeExporVinculoBancario(
  autorizado: boolean, modoTransacao: ModoFinanceiro, modoConta: ModoFinanceiro | undefined,
) {
  return autorizado && modoTransacao === propriedadeComContas.modoFinanceiro && modoConta === propriedadeComContas.modoFinanceiro;
}

type ConfiguracaoGastos = { modo: ModoFinanceiro; bancos: string[] };
type DbPropriedade = Pick<Prisma.TransactionClient, "propriedade">;

export function normalizarNomeBanco(nome: string) {
  return nome.normalize("NFC").trim().replace(/\s+/g, " ");
}

export function chaveNomeBanco(nome: string) {
  return normalizarNomeBanco(nome).toLocaleLowerCase("pt-BR");
}

async function lerConfiguracao(propriedadeId: number, db: DbPropriedade): Promise<ConfiguracaoGastos> {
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

function comVersao(propriedadeId: number, configuracao: ConfiguracaoGastos) {
  const estado = JSON.stringify([propriedadeId, configuracao.modo, configuracao.bancos]);
  return { ...configuracao, versao: createHash("sha256").update(estado).digest("hex") };
}

export async function obterConfiguracaoGastos(propriedadeId: number) {
  return comVersao(propriedadeId, await lerConfiguracao(propriedadeId, prisma));
}

export async function listarModosFinanceiros(propriedadeId: number | null, db: DbPropriedade = prisma) {
  const sitios = await db.propriedade.findMany({
    where: { ativo: true, ...(propriedadeId != null ? { id: propriedadeId } : {}) },
    select: { id: true, modoFinanceiro: true },
  });
  return Object.fromEntries(sitios.map(sitio => [sitio.id, sitio.modoFinanceiro]));
}

// O histórico pode incluir sítios inativos. Eles nunca habilitam contas,
// balanço, lançamentos nem entram na cobertura usada pelos totais operacionais.
export async function coberturaComHistorico(propriedadeId: number | null, verSalarios: boolean, db: DbPropriedade = prisma) {
  const sitios = await db.propriedade.findMany({
    where: {
      ...(propriedadeId != null ? { id: propriedadeId } : {}),
      OR: [{ ativo: true }, { relatoriosFinanceiros: { some: verSalarios ? {} : { contemDadosSalariais: false } } }],
    },
    select: { id: true, ativo: true, modoFinanceiro: true },
  });
  const modosPorPropriedade: Record<number, ModoFinanceiro> = {};
  const modosHistoricos: Record<number, ModoFinanceiro> = {};
  for (const sitio of sitios) {
    const modos = sitio.ativo ? modosPorPropriedade : modosHistoricos;
    modos[sitio.id] = sitio.modoFinanceiro;
  }
  return { modosPorPropriedade, modosHistoricos };
}

export async function temPropriedadeComContas(propriedadeId?: number | null) {
  return (await prisma.propriedade.count({
    where: { ...propriedadeComContas, ...(propriedadeId != null ? { id: propriedadeId } : { ativo: true }) },
  })) > 0;
}

// Emissões coexistem. Sob serialização, FOR SHARE rejeita um snapshot anterior à troca de modo.
export async function lerConfiguracaoGastosTx(tx: Prisma.TransactionClient, propriedadeId: number) {
  await tx.$executeRaw`SELECT id FROM public."Propriedade" WHERE id = ${propriedadeId} FOR SHARE`;
  return lerConfiguracao(propriedadeId, tx);
}

export async function alterarConfiguracaoGastos(propriedadeId: number, input: z.infer<typeof configuracaoGastosSchema>, usuarioId?: number | null) {
  return prisma.$transaction(async (tx) => {
    // Mesma ordem de travas da troca do estoque (configuração antes do sítio).
    const [{ modo: estoque }] = await tx.$queryRaw<{ modo: string }[]>`SELECT public.ler_modo_estoque_bloqueado()::text AS modo`;
    await tx.$executeRaw`SELECT id FROM public."Propriedade" WHERE id = ${propriedadeId} FOR NO KEY UPDATE`;
    const antes = await lerConfiguracao(propriedadeId, tx);
    const depois = { modo: input.modo, bancos: input.bancos ?? antes.bancos };
    if (estoque === "UNICO" && depois.modo !== "GASTOS") {
      throw new FinanceiroError("CONFLITO", MENSAGEM_GASTOS_COM_ESTOQUE_UNICO, "modo");
    }
    const atual = comVersao(propriedadeId, antes);
    const proposta = comVersao(propriedadeId, depois);
    if (atual.versao === proposta.versao) return atual;
    if (input.versaoEsperada !== atual.versao) {
      throw new FinanceiroError("CONFLITO", "A configuração deste sítio mudou. Compare a versão salva com a sua edição.", "versaoEsperada");
    }
    await tx.propriedade.update({ where: { id: propriedadeId, ativo: true }, data: { modoFinanceiro: depois.modo, bancosReferencia: depois.bancos } });
    await auditar(tx, { entidade: "Propriedade", entidadeId: String(propriedadeId), acao: "CONFIGURACAO_FINANCEIRA_ATUALIZADA", usuarioId, antes, depois });
    return proposta;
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

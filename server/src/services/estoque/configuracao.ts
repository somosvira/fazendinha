import { Prisma, type ModoEstoque } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db.js";
import { auditar } from "../financeiro/regras.js";

export const configuracaoEstoqueSchema = z.object({
  modo: z.enum(["POR_SITIO", "UNICO"]),
  versaoEsperada: z.string().regex(/^[1-9]\d{0,9}$/, "Atualize a versão da configuração"),
}).strict();

type DbLeitura = Pick<Prisma.TransactionClient, "$queryRaw">;
export type ConfiguracaoEstoqueDTO = { modo: ModoEstoque; versao: string; impedimentos: string[] };

export class ConfiguracaoEstoqueConflito extends Error {
  constructor(mensagem: string, readonly impedimentos: string[]) {
    super(mensagem);
  }
}

export async function modoEstoque(db: DbLeitura = prisma): Promise<ModoEstoque> {
  const [configuracao] = await db.$queryRaw<{ modo: ModoEstoque }[]>`
    SELECT modo::text FROM public."ConfiguracaoEstoque" WHERE id=1`;
  if (!configuracao) throw new Error("Configuração de estoque da fazenda ausente");
  return configuracao.modo;
}

export async function obterConfiguracaoEstoque(db: DbLeitura = prisma): Promise<ConfiguracaoEstoqueDTO> {
  const [configuracao] = await db.$queryRaw<ConfiguracaoEstoqueDTO[]>`
    SELECT modo::text, versao::text, public.impedimentos_configuracao_estoque() AS impedimentos
    FROM public."ConfiguracaoEstoque" WHERE id=1`;
  if (!configuracao) throw new Error("Configuração de estoque da fazenda ausente");
  return configuracao;
}

// Compartilha a trava da fazenda com outros lançamentos. A marca local à transação
// informa ao banco que a versão ativa do Worker conhece o modo sob essa trava.
export async function travarConfiguracaoEstoqueTx(tx: Pick<Prisma.TransactionClient, "$executeRaw">) {
  await tx.$executeRaw`SELECT public.travar_modo_estoque()`;
}

/** Com o estoque único a fazenda opera como uma só: o financeiro de todo sítio usa o modo Gastos. */
async function passarSitiosParaGastos(tx: Prisma.TransactionClient, usuarioId: number | null) {
  const emContas = await tx.propriedade.findMany({ where: { modoFinanceiro: "CONTAS" }, select: { id: true, bancosReferencia: true }, orderBy: { id: "asc" } });
  if (!emContas.length) return;
  await tx.propriedade.updateMany({ where: { id: { in: emContas.map(sitio => sitio.id) } }, data: { modoFinanceiro: "GASTOS" } });
  for (const sitio of emContas) {
    await auditar(tx, {
      entidade: "Propriedade", entidadeId: String(sitio.id), acao: "CONFIGURACAO_FINANCEIRA_ATUALIZADA", usuarioId,
      antes: { modo: "CONTAS", bancos: sitio.bancosReferencia }, depois: { modo: "GASTOS", bancos: sitio.bancosReferencia },
    });
  }
}

export function alterarConfiguracaoEstoque(input: z.infer<typeof configuracaoEstoqueSchema>, usuarioId: number | null) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT id FROM public."ConfiguracaoEstoque" WHERE id=1 FOR NO KEY UPDATE`;
    // Uma consulta posterior à trava vê fatos que terminaram enquanto a alteração aguardava.
    const antes = await obterConfiguracaoEstoque(tx);
    if (antes.modo === input.modo) return antes;
    if (antes.versao !== input.versaoEsperada) {
      throw new ConfiguracaoEstoqueConflito("A configuração foi atualizada. Confira o modo vigente antes de salvar.", antes.impedimentos);
    }
    if (antes.impedimentos.length) {
      throw new ConfiguracaoEstoqueConflito("O estoque já tem histórico ou pendências que impedem a troca de modo.", antes.impedimentos);
    }
    const gravada = await tx.configuracaoEstoque.update({ where: { id: 1 }, data: { modo: input.modo, versao: { increment: 1 } } });
    const depois = { modo: gravada.modo, versao: String(gravada.versao), impedimentos: [] };
    await auditar(tx, { entidade: "ConfiguracaoEstoque", entidadeId: "1", acao: "MODO_ESTOQUE_ATUALIZADO", usuarioId, antes, depois });
    if (gravada.modo === "UNICO") await passarSitiosParaGastos(tx, usuarioId);
    return depois;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

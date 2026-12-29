import { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { FinanceiroError } from "../../financeiro/regras.js";

type SaldoCompraDireta = {
  id: string; produtoId: string; quantidade: Prisma.Decimal; unidade: string;
  nome: string; numero: number; data: Date; disponivel: Prisma.Decimal;
};

/** O limite vale para as compras com saldo. Anular sem devolver o insumo preserva o consumo. */
export async function listarComprasDiretas(propriedadeId: number | null, db: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma) {
  const itens = await db.$queryRaw<SaldoCompraDireta[]>(Prisma.sql`
    SELECT i.id, i."produtoId", i.quantidade, i.unidade, p.nome, o.numero, o.data,
           i.quantidade - coalesce(sum(a."quantidadeCompraDireta"), 0) AS disponivel
    FROM public."ItemOperacao" i
    JOIN public."Operacao" o ON o.id = i."operacaoId"
    JOIN public."Produto" p ON p.id = i."produtoId"
    LEFT JOIN pecuaria."AplicacaoProduto" a ON a."itemCompraDiretaId" = i.id AND (a.status = 'VALIDO' OR a."consumoMantido")
    WHERE NOT i.estocavel AND o.tipo = 'COMPRA_CONSUMO_DIRETO' AND o.status = 'CONFIRMADA'
      ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND o."propriedadeId" = ${propriedadeId}`}
    GROUP BY i.id, p.id, o.id
    HAVING i.quantidade > coalesce(sum(a."quantidadeCompraDireta"), 0)
    ORDER BY i.id
    LIMIT 100
  `);
  return itens.map(({ nome, numero, data, disponivel, ...item }) => ({
    ...item, produto: { nome }, operacao: { numero, data }, disponivel: disponivel.toString(),
  }));
}

/** Vínculos operacionais de um Serviço ou compra direta, sem criar nova despesa. */
export async function listarOrigemFinanceira(operacaoId: string, propriedadeId: number | null) {
  const operacao = await prisma.operacao.findFirst({ where: { id: operacaoId, ...(propriedadeId == null ? {} : { propriedadeId }) },
    select: { id: true, tipo: true, propriedadeId: true, valorTotal: true, itens: { select: { id: true, descricao: true, quantidade: true, unidade: true, produtoId: true, estocavel: true } } } });
  if (!operacao) throw new FinanceiroError("NAO_ENCONTRADO", "Operação não encontrada neste sítio");
  const [aplicacoes, exames, execucoes, tentativas] = await Promise.all([
    prisma.aplicacaoProduto.findMany({ where: { OR: [{ operacaoServicoId: operacaoId }, { itemCompraDiretaId: { in: operacao.itens.map((i) => i.id) } }] },
      select: { id: true, propriedadeId: true, animalId: true, animal: { select: { brinco: true } }, data: true, status: true, nomeProdutoAplicado: true, consumoMantido: true, origemInsumo: true, quantidadeCompraDireta: true, itemCompraDiretaId: true, valorProdutoAtribuido: true, valorServicoAtribuido: true, operacaoServicoId: true } }),
    prisma.exameAnimal.findMany({ where: { operacaoServicoId: operacaoId }, select: { id: true, propriedadeId: true, animalId: true, animal: { select: { brinco: true } }, data: true, status: true, tipoExame: { select: { nome: true } }, valorServicoAtribuido: true } }),
    prisma.participacaoProtocolo.findMany({ where: { operacaoServicoId: operacaoId }, select: { id: true, propriedadeId: true, animalId: true, animal: { select: { brinco: true } }, inicio: true, canceladaEm: true, protocolo: { select: { nome: true } }, valorServicoAtribuido: true } }),
    prisma.tentativaReprodutiva.findMany({ where: { operacaoServicoId: operacaoId, propriedadeId: operacao.propriedadeId } }),
  ]);
  const animais = tentativas.length ? await prisma.animal.findMany({ where: { id: { in: tentativas.map((t) => t.animalId) } }, select: { id: true, brinco: true } }) : [];
  const brincoPorAnimal = new Map(animais.map(a => [a.id, a.brinco]));
  const destinadaPorItem = new Map<string, Prisma.Decimal>();
  for (const a of aplicacoes) {
    if (!a.itemCompraDiretaId || !a.quantidadeCompraDireta || (a.status !== "VALIDO" && !a.consumoMantido)) continue;
    const anterior = destinadaPorItem.get(a.itemCompraDiretaId) ?? new Prisma.Decimal(0);
    destinadaPorItem.set(a.itemCompraDiretaId, anterior.plus(a.quantidadeCompraDireta));
  }
  const fatos = [
    ...tentativas.map((t) => ({ tipo: "TENTATIVA" as const, id: t.id, propriedadeId: t.propriedadeId, animalId: t.animalId,
      animalBrinco: brincoPorAnimal.get(t.animalId)!, data: t.data, nome: `${t.tipo} · tentativa ${t.ordem}`,
      situacao: t.status, origemInsumo: t.origemMaterial, itemCompraDiretaId: null, quantidadeDestinada: null,
      custoProduto: t.valorProdutoAtribuido?.toString() ?? null, rateioServico: t.valorServicoAtribuido?.toString() ?? null,
    })),
    ...aplicacoes.map((a) => ({ tipo: "APLICACAO" as const, id: a.id, propriedadeId: a.propriedadeId, animalId: a.animalId, animalBrinco: a.animal.brinco, data: a.data, nome: a.nomeProdutoAplicado, situacao: a.status, origemInsumo: a.origemInsumo, itemCompraDiretaId: a.itemCompraDiretaId, quantidadeDestinada: a.quantidadeCompraDireta?.toString() ?? null, custoProduto: a.valorProdutoAtribuido?.toString() ?? null, rateioServico: a.valorServicoAtribuido?.toString() ?? null })),
    ...exames.map((e) => ({ tipo: "EXAME" as const, id: e.id, propriedadeId: e.propriedadeId, animalId: e.animalId, animalBrinco: e.animal.brinco, data: e.data, nome: e.tipoExame.nome, situacao: e.status, origemInsumo: null, itemCompraDiretaId: null, quantidadeDestinada: null, custoProduto: null, rateioServico: e.valorServicoAtribuido?.toString() ?? null })),
    ...execucoes.map((p) => ({ tipo: "PROTOCOLO" as const, id: p.id, propriedadeId: p.propriedadeId, animalId: p.animalId, animalBrinco: p.animal.brinco, data: p.inicio, nome: p.protocolo.nome, situacao: p.canceladaEm ? "CANCELADO" : "ATIVO", origemInsumo: null, itemCompraDiretaId: null, quantidadeDestinada: null, custoProduto: null, rateioServico: p.valorServicoAtribuido?.toString() ?? null })),
  ];
  const itensDiretos = operacao.tipo === "COMPRA_CONSUMO_DIRETO" ? operacao.itens.filter((i) => !i.estocavel && i.produtoId).map((i) => {
    const destinada = destinadaPorItem.get(i.id) ?? new Prisma.Decimal(0);
    return { id: i.id, descricao: i.descricao, unidade: i.unidade, quantidadeComprada: i.quantidade.toString(), quantidadeDestinada: destinada.toString(), quantidadeDisponivel: i.quantidade.minus(destinada).toString() };
  }) : [];
  return { operacaoId, fatos, itensDiretos };
}

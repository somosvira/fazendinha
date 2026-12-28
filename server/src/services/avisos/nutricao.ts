import { Prisma, type ModoEstoque } from "@prisma/client";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { consultarEstoqueLeiteNutricaoTx } from "../pecuaria/leite/estoque-nutricao.js";
import { avisosCobertura, type Ingrediente } from "./nutricao.calc.js";
import { consultarPosicao } from "./saldos.js";
import { chaveSaldo } from "./saldos.calc.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

// Mesmo desconto de saldoProjetado em Estoque. No consolidado por sítio,
// preservar a origem de cada provisão em vez de subtrair a soma da fazenda.
async function provisoes(ids: string[], modo: ModoEstoque, propriedadeId: number | null) {
  const totais = new Map<string, Prisma.Decimal>();
  if (!env.NUTRICAO_MENSAL_ENABLED || !ids.length) return totais;
  const linhas = await prisma.$queryRaw<{ produtoId: string; propriedadeId: number; quantidade: Prisma.Decimal }[]>(Prisma.sql`
    SELECT i."produtoId", m."propriedadeId", SUM(i.prevista) AS quantidade
    FROM pecuaria."ItemConsumoDiario" i
    JOIN pecuaria."ConsumoDiario" d ON d.id = i."diaId"
    JOIN pecuaria."MesNutricao" m ON m.id = d."mesId"
    JOIN pecuaria."ConfiguracaoNutricao" c ON c.id = m."configuracaoId"
    WHERE d.situacao <> 'EFETIVADO' AND m."revisadoEm" IS NULL AND c.modelo = 'PROVISORIO'
      AND i."produtoId" IN (${Prisma.join(ids)})
      ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND m."propriedadeId" = ${propriedadeId}`}
    GROUP BY i."produtoId", m."propriedadeId"
  `);
  for (const linha of linhas) {
    const id = chaveSaldo(modo === "UNICO" ? null : linha.propriedadeId, linha.produtoId);
    totais.set(id, linha.quantidade.plus(totais.get(id) ?? 0));
  }
  return totais;
}

export async function avisosNutricao(ctx: ContextoAvisos): Promise<Aviso[]> {
  const posicao = await consultarPosicao(ctx);
  const propriedadeId = posicao.modo === "UNICO" ? null : ctx.propriedadeId;
  const data = new Date(ctx.hoje);
  // A vigência termina no primeiro dia já fora da dieta. O efetivo é o mesmo
  // de listarLotes, com localização aberta e sem baixa ativa do animal.
  const vigencias = await prisma.vigenciaDietaLote.findMany({
    where: {
      desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }],
      lote: { ativo: true, propriedade: { ativo: true }, ...(propriedadeId == null ? {} : { propriedadeId }) },
      dieta: { publicadaEm: { not: null } },
    },
    distinct: ["loteId"], orderBy: [{ desde: "desc" }, { id: "asc" }],
    select: {
      loteId: true,
      lote: { select: {
        nome: true, propriedadeId: true,
        _count: { select: { localizacoes: { where: { ate: null, animal: { baixas: { none: { estornadaEm: null } } } } } } },
      } },
      dieta: { select: { itens: {
        where: { produto: { ativo: true, servico: false } },
        select: { produtoId: true, quantidadeCabecaDia: true, unidade: true, produto: { select: { nome: true, unidade: true } } },
      } } },
    },
  });
  const ingredientes: Ingrediente[] = [];
  for (const { lote, dieta } of vigencias) {
    if (!lote._count.localizacoes) continue;
    for (const i of dieta.itens) {
      if (i.unidade !== i.produto.unidade) continue;
      ingredientes.push({
        nome: i.produto.nome, produtoId: i.produtoId, unidade: i.produto.unidade,
        propriedadeId: lote.propriedadeId, lote: lote.nome,
        consumo: i.quantidadeCabecaDia.mul(lote._count.localizacoes),
      });
    }
  }
  if (!ingredientes.length) return [];
  const usaLeite = posicao.modo === "UNICO" && ingredientes.some(i => i.unidade === "L");
  const [previstos, leite] = await Promise.all([
    provisoes([...new Set(ingredientes.map(i => i.produtoId))], posicao.modo, propriedadeId),
    usaLeite ? prisma.$transaction(tx => consultarEstoqueLeiteNutricaoTx(tx, ctx.propriedadeId, false, data),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }) : undefined,
  ]);
  return avisosCobertura(ctx, posicao, ingredientes, previstos, leite);
}

import { Prisma, type ModoEstoque, type TipoMovimento } from "@prisma/client";
import { resolverEmbalagemRetirada } from "./embalagem.js";
import { validadeVencida } from "./partidas.calc.js";

type Movimento = { tipo: TipoMovimento; quantidade: Prisma.Decimal; propriedadeId: number | null; data: Date };
type Produto = Parameters<typeof resolverEmbalagemRetirada>[0] & { id: string; rastrearPartidas: boolean };
type Lote = { produtoId: string; propriedadeId: number | null; partidaId: string; validade: Date | null; saldo: Prisma.Decimal; saldoValorizado: Prisma.Decimal };
type Escopo = { modo: ModoEstoque; propriedadeId: number | null; principal: number | null; data: Date };

/** O lote operacional é a raiz de validade. O agrupamento no banco evita
 * transferir todo o histórico de alocações e vale para todos os produtos da lista. */
export async function consultarSaldosLotes(
  db: Pick<Prisma.TransactionClient, "$queryRaw">, produtoIds: string[], escopo: Escopo,
) {
  const lotesPorProduto = new Map<string, Lote[]>();
  if (!produtoIds.length) return lotesPorProduto;
  const { modo, propriedadeId, principal } = escopo;
  const data = escopo.data.toISOString().slice(0, 10);
  const loteDoSitio = modo === "UNICO" ? Prisma.sql`NULL::integer` : Prisma.sql`COALESCE(m."propriedadeId", ${principal}::integer)`;
  const baseDoSitio = modo === "UNICO" ? Prisma.sql`NULL::integer` : Prisma.sql`b."propriedadeId"`;
  const lotes = await db.$queryRaw<Lote[]>(Prisma.sql`
    WITH fisico AS (
      SELECT m."produtoId", ${loteDoSitio} AS "propriedadeId",
        COALESCE(p."lotePrincipalId", p.id) AS "partidaId",
        SUM(CASE WHEN m.tipo = 'SAIDA' THEN -a.quantidade ELSE a.quantidade END) AS saldo
      FROM public."MovimentoEstoque" m
      JOIN public."AlocacaoPartidaEstoque" a ON a."movimentoEstoqueId" = m.id
      JOIN public."PartidaProduto" p ON p.id = a."partidaId"
      WHERE m."produtoId" IN (${Prisma.join(produtoIds)})
        AND m.status IN ('CONFIRMADO', 'REVERTIDO') AND m.data <= ${data}::date
        ${modo === "UNICO" ? Prisma.sql`AND m."estoqueUnico"` : propriedadeId == null ? Prisma.empty : Prisma.sql`AND ${loteDoSitio} = ${propriedadeId}`}
      GROUP BY 1, 2, 3
    ), base AS (
      SELECT b."produtoId", ${baseDoSitio} AS "propriedadeId", b."partidaId",
        SUM(b."quantidadeAbertura" + COALESCE(parcelas.quantidade, 0)) AS saldo
      FROM public."BaseValorizacaoEstoque" b
      LEFT JOIN LATERAL (
        SELECT SUM(p.quantidade) AS quantidade
        FROM public."ParcelaValorizacaoEstoque" p
        JOIN public."MovimentoEstoque" m ON m.id = p."movimentoEstoqueId"
        WHERE p."baseId" = b.id AND m.data <= ${data}::date
      ) parcelas ON true
      WHERE b."produtoId" IN (${Prisma.join(produtoIds)}) AND b.metodo = 'MEDIA_SALDO_V1'
        AND b."disponivelDesde" <= ${data}::date AND (b."corteAbertura" IS NULL OR b."corteAbertura" <= ${data}::date)
        ${modo === "UNICO" ? Prisma.sql`AND b."estoqueUnico"` : propriedadeId == null ? Prisma.empty : Prisma.sql`AND b."propriedadeId" = ${propriedadeId}`}
      GROUP BY 1, 2, 3
    )
    SELECT f."produtoId", f."propriedadeId", f."partidaId", p.validade, f.saldo, COALESCE(b.saldo, 0) AS "saldoValorizado"
    FROM fisico f
    JOIN public."PartidaProduto" p ON p.id = f."partidaId"
    LEFT JOIN base b ON b."produtoId" = f."produtoId" AND b."partidaId" = f."partidaId"
      AND b."propriedadeId" IS NOT DISTINCT FROM f."propriedadeId"
  `);
  for (const lote of lotes) {
    const doProduto = lotesPorProduto.get(lote.produtoId) ?? [];
    doProduto.push(lote);
    lotesPorProduto.set(lote.produtoId, doProduto);
  }
  return lotesPorProduto;
}

const zero = new Prisma.Decimal(0);

type Embalagem = ReturnType<typeof resolverEmbalagemRetirada>;

function disponibilidadePorOrigem(produto: Produto, saldo: Prisma.Decimal, lotes: Lote[], data: Date, embalagem: Embalagem) {
  const fator = embalagem?.fator;
  const emEmbalagens = (q: Prisma.Decimal) => fator ? q.div(fator).floor() : zero;
  const limite = Prisma.Decimal.max(saldo, 0);
  const limiteEmbalagens = emEmbalagens(limite);
  let disponivel = produto.rastrearPartidas ? zero : limite;
  let embalagensDisponiveis = produto.rastrearPartidas ? zero : limiteEmbalagens;
  let vencido = zero;
  let desconhecido = zero;
  let embalagensDesconhecidas = zero;
  for (const lote of lotes) {
    if (!lote.saldo.gt(0)) continue;
    if (lote.validade == null) {
      desconhecido = desconhecido.plus(lote.saldo);
      embalagensDesconhecidas = embalagensDesconhecidas.plus(emEmbalagens(lote.saldo));
    } else if (validadeVencida(lote.validade, data)) vencido = vencido.plus(lote.saldo);
    else {
      disponivel = disponivel.plus(lote.saldo);
      embalagensDisponiveis = embalagensDisponiveis.plus(emEmbalagens(lote.saldo));
    }
  }
  const embalagensComCiencia = Prisma.Decimal.min(embalagensDisponiveis.plus(embalagensDesconhecidas), limiteEmbalagens);
  embalagensDisponiveis = Prisma.Decimal.min(embalagensDisponiveis, limiteEmbalagens);
  const somenteInteiras = embalagem && (embalagem.somenteEmbalagem || !produto.permiteFracionamento);
  return {
    saldoDisponivel: somenteInteiras ? embalagensDisponiveis.mul(embalagem.fator) : Prisma.Decimal.min(disponivel, limite),
    saldoVencido: vencido,
    saldoValidadeDesconhecida: desconhecido,
    saldoComCiencia: somenteInteiras ? embalagensComCiencia.mul(embalagem.fator) : Prisma.Decimal.min(disponivel.plus(desconhecido), limite),
    embalagensDisponiveis,
    embalagensComCiencia,
  };
}

export function resumirDisponibilidadeProduto(
  produto: Produto, movimentos: Movimento[], lotes: Lote[], escopo: Escopo, quantidadeValorizada: Prisma.Decimal | undefined,
) {
  const embalagem = produto.controlePorCaixa ? resolverEmbalagemRetirada(produto) : null;
  const consolidado = escopo.modo === "POR_SITIO" && escopo.propriedadeId == null;
  const saldos = new Map<number | null, { noDia: Prisma.Decimal; lotes: Lote[] }>();
  const origem = (id: number | null) => {
    let saldo = saldos.get(id);
    if (!saldo) {
      saldo = { noDia: zero, lotes: [] };
      saldos.set(id, saldo);
    }
    return saldo;
  };
  for (const m of movimentos) {
    if (m.data > escopo.data) continue;
    const saldo = origem(consolidado ? m.propriedadeId ?? escopo.principal : null);
    const quantidade = m.tipo === "SAIDA" ? m.quantidade.negated() : m.quantidade;
    saldo.noDia = saldo.noDia.plus(quantidade);
  }
  for (const lote of lotes) origem(consolidado ? lote.propriedadeId : null).lotes.push(lote);
  let noDia = zero;
  const totais = {
    saldoDisponivel: zero, saldoVencido: zero, saldoValidadeDesconhecida: zero, saldoComCiencia: zero,
    embalagensDisponiveis: zero, embalagensComCiencia: zero,
  };
  const porSitioReposicao = [...saldos.entries()].flatMap(([propriedadeId, saldo]) => {
    noDia = noDia.plus(saldo.noDia);
    const quantidades = disponibilidadePorOrigem(produto, saldo.noDia, saldo.lotes, escopo.data, embalagem);
    totais.saldoDisponivel = totais.saldoDisponivel.plus(quantidades.saldoDisponivel);
    totais.saldoVencido = totais.saldoVencido.plus(quantidades.saldoVencido);
    totais.saldoValidadeDesconhecida = totais.saldoValidadeDesconhecida.plus(quantidades.saldoValidadeDesconhecida);
    totais.saldoComCiencia = totais.saldoComCiencia.plus(quantidades.saldoComCiencia);
    totais.embalagensDisponiveis = totais.embalagensDisponiveis.plus(quantidades.embalagensDisponiveis);
    totais.embalagensComCiencia = totais.embalagensComCiencia.plus(quantidades.embalagensComCiencia);
    return propriedadeId == null ? [] : [{
      propriedadeId,
      saldo: saldo.noDia.toNumber(),
      saldoParaContagem: saldo.noDia.toNumber(),
      saldoDisponivel: quantidades.saldoDisponivel.toNumber(),
      saldoVencido: quantidades.saldoVencido.toNumber(),
      saldoValidadeDesconhecida: quantidades.saldoValidadeDesconhecida.toNumber(),
      saldoComCiencia: quantidades.saldoComCiencia.toNumber(),
      ...(embalagem ? {
        embalagensDisponiveis: quantidades.embalagensDisponiveis.toNumber(),
        embalagensComCiencia: quantidades.embalagensComCiencia.toNumber(),
      } : {}),
    }];
  }).sort((a, b) => a.propriedadeId - b.propriedadeId);
  const validadesComLastroParaAjuste = [...new Set(lotes.filter(l => l.saldo.gt(0) && l.saldo.eq(l.saldoValorizado)).map(l => l.validade?.toISOString().slice(0, 10) ?? null))];
  const lotesConciliados = !produto.rastrearPartidas || (
    lotes.every(l => l.saldo.gte(0) && l.saldo.eq(l.saldoValorizado)) && lotes.reduce((s, l) => s.plus(l.saldo), zero).eq(noDia)
  );
  return {
    saldoFisico: noDia,
    saldoParaContagem: noDia.toNumber(),
    saldoDisponivel: totais.saldoDisponivel.toNumber(),
    saldoVencido: totais.saldoVencido.toNumber(),
    saldoValidadeDesconhecida: totais.saldoValidadeDesconhecida.toNumber(),
    saldoComCiencia: totais.saldoComCiencia.toNumber(),
    ...(embalagem ? {
      embalagensDisponiveis: totais.embalagensDisponiveis.toNumber(),
      embalagensComCiencia: totais.embalagensComCiencia.toNumber(),
    } : {}),
    ajustePositivoTemLastro: noDia.gt(0) && quantidadeValorizada?.eq(noDia) === true && lotesConciliados,
    ...(produto.rastrearPartidas ? { validadesComLastroParaAjuste } : {}),
    ...(consolidado ? { porSitioReposicao } : {}),
  };
}

import { env as ambienteNutricao } from "../../env.js";
import { conflitoTransacaoValidada, transacaoValidada } from "../../lib/transacao-validada.js";
import { prisma } from "../../db.js";
import { Prisma, UnidadeMedida, type OrigemMovimentoEstoque, type TipoMovimento } from "@prisma/client";
import { z } from "zod";
import { custoMedioDaBase, type BaseCusto } from "./estoque.calc.js";
import { reservarConfirmacaoTx } from "../financeiro/idempotencia.js";
import { auditar } from "../financeiro/regras.js";
import { propriedadePrincipalId, escopoPadraoLeitura } from "../propriedade.js";
import { filtroMovimentoEstoque, filtroMovimentoPorSitioFato } from "./escopo.js";
import { modoEstoque } from "./configuracao.js";
import { resolverCentroSaida } from "./centro.calc.js";
import { rotuloUnidade } from "./unidades.js";
import { SEM_VINCULO } from "../../lib/ids.js";
import { planejarSaidaTx, registrarEntradaValorizadaTx, registrarSaidaValorizadaTx, registrarInversoValorizadoTx, saldosBasesTx, travarValorizacaoTx, ValorizacaoError } from "./valorizacao.js";
import { buscarGrupoValidadeTx, conferirQuantidadesPartidas, conferirSaldoEstornoPartidasTx, idsGrupoPartidaTx, prepararPartidasTx, resolverLotePrincipalTx } from "./partidas.js";
import { METODO_LEITE, valoresMovimentosLeiteTx } from "./leite.js";
import { resolverProdutoIdTx } from "./produtos-catalogo.js";
import { refinarProdutoOuCatalogo } from "./produtos-catalogo.schemas.js";
import { exigirEstornoForaDoPredecessorTx } from "./estorno-embalagem.js";
import { consultarSaldosLotes, resumirDisponibilidadeProduto } from "./disponibilidade.js";
import { hojeFazenda, hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { custoEstoqueRepresentavel, dataFisicaSchema, mensagemQuantidadeEstoque, quantidadeEstoqueRepresentavel, resolverDataFisica, valorEstoqueRepresentavel } from "./validacoes.js";
import { conteudoEmbalagemSchema, controleEmbalagemDTO, embalagemDTO, exigeContagemInteira, resolverEmbalagemProduto, resolverEmbalagemRetirada, selecionarEmbalagemCatalogo } from "./embalagem.js";

export class EstoqueError extends Error {
  constructor(public code: "NAO_ENCONTRADO" | "MES_FECHADO" | "ORIGEM_AUTOMATICA" | "CONFLITO" | "VALIDACAO", m: string, public campo?: string) {
    super(m);
  }
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
// O original e seu movimento inverso se anulam no razão físico.
export const statusSaldoEstoque: Prisma.EnumStatusMovimentoEstoqueFilter = { in: ["CONFIRMADO", "REVERTIDO"] };
const naoFutura = dataFisicaSchema.refine(data => data <= hojeFazenda(), "A data não pode ser futura.");

const custoInformadoSchema = z.number().finite().refine(valor => custoEstoqueRepresentavel(new Prisma.Decimal(valor)), "Informe um custo no limite do estoque, com até quatro casas decimais.");
const quantidadeAjusteSchema = (permiteNegativo: boolean, permiteZero: boolean) => z.number().finite()
  .refine(valor => quantidadeEstoqueRepresentavel(new Prisma.Decimal(valor), { permiteNegativo, permiteZero }), mensagemQuantidadeEstoque);
const distribuicaoPartidasSchema = z.array(z.object({
  partidaId: z.string().uuid().optional(), codigo: z.string().trim().min(1).max(100).optional(),
  nome: z.string().trim().min(1, "Informe o nome do lote").max(160, "O nome do lote aceita até 160 caracteres").optional(), cienciaValidadeDesconhecida: z.boolean().optional(),
  validade: dataFisicaSchema.nullish(), quantidade: quantidadeAjusteSchema(true, false),
})).optional();

export const movimentoSchema = z
  .object({
    // Produto da fazenda ou item do catálogo, adotado ao confirmar o ajuste (docs/produtos.md, Adoção).
    produtoId: z.string().uuid().optional(),
    produtoCatalogoId: z.string().uuid().optional(),
    // Categoria do Produto criado na adoção; sem ela, vale a sugestão do catálogo.
    categoriaId: z.string().uuid().optional(),
    // Entradas e saídas nascem de operações financeiras ou eventos operacionais; aqui só ajuste de inventário.
    tipo: z.literal("AJUSTE"),
    data: naoFutura,
    quantidade: quantidadeAjusteSchema(true, false),
    custoUnitario: custoInformadoSchema.optional(),
    referenciaValor: z.string().trim().min(2).max(200).optional(),
    evidenciaValor: z.string().trim().min(5).max(2000).optional(),
    observacao: z.string().min(5, "justificativa é obrigatória").max(200),
    propriedadeId: z.number().int().optional(), // sítio (multi-propriedade)
    centroCustoId: z.string().uuid().nullable().optional(),
    partidas: distribuicaoPartidasSchema,
  })
  .superRefine(refinarProdutoOuCatalogo({ obrigatorio: true, campoCategoriaAdocao: "categoriaId" }));
export type MovimentoInput = z.infer<typeof movimentoSchema>;
// A diferença já vem convertida à unidade do estoque. A medida confere
// o cadastro que a originou, inclusive quando o operador não vê preços.
const medidaEmbalagemSchema = z.object({
  unidade: z.nativeEnum(UnidadeMedida),
  fator: conteudoEmbalagemSchema,
}).strict();
const custoEmbalagemSchema = medidaEmbalagemSchema.extend({ valor: custoInformadoSchema });
type CustoInformado = { custoUnitario?: number; custoEmbalagem?: z.infer<typeof custoEmbalagemSchema> };
type MovimentoTxInput = CustoInformado & Omit<MovimentoInput, "produtoId" | "produtoCatalogoId" | "categoriaId" | "data"> & { produtoId: string; data: Date };

const custoPrimeiraEntrada = {
  // Só para produto sem base de valor: valor documentado da primeira entrada.
  custoUnitario: custoInformadoSchema.optional(),
  custoEmbalagem: custoEmbalagemSchema.optional(),
  referenciaValor: z.string().trim().min(2).max(200).optional(),
  evidenciaValor: z.string().trim().min(5).max(2000).optional(),
};
/** Conferência rápida: a quantidade contada OU a diferença a somar/retirar, nunca as duas. */
function validarAjuste(v: CustoInformado & { quantidadeContada?: number; diferenca?: number; contagemEmbalagem?: unknown }, ctx: z.RefinementCtx) {
  if (v.custoUnitario != null && v.custoEmbalagem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["custoEmbalagem"], message: "Informe o custo por unidade ou por embalagem, não os dois." });
  if ((v.quantidadeContada == null) === (v.diferenca == null)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["quantidadeContada"], message: "Informe a quantidade contada ou a diferença, uma das duas." });
  if (v.diferenca != null && v.contagemEmbalagem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["contagemEmbalagem"], message: "A contagem em embalagens vale só para a quantidade contada." });
}
export const previaAjusteSchema = z.object({
  produtoId: z.string().uuid(),
  quantidadeContada: quantidadeAjusteSchema(false, true).optional(),
  diferenca: quantidadeAjusteSchema(true, false).optional(),
  medidaEmbalagem: medidaEmbalagemSchema.optional(),
  saldoEsperado: quantidadeAjusteSchema(true, true),
  data: naoFutura.optional(),
  propriedadeId: z.number().int().positive().optional(),
  custoUnitario: custoPrimeiraEntrada.custoUnitario,
  custoEmbalagem: custoPrimeiraEntrada.custoEmbalagem,
  // A conferência rápida escolhe um lote por produto. Sem escolha, o valor é estimado.
  partidas: distribuicaoPartidasSchema.unwrap().max(1).optional(),
}).superRefine(validarAjuste);
export const ajusteContagemSchema = z.object({
  chave: z.string().uuid().optional(),
  produtoId: z.string().uuid(),
  quantidadeContada: quantidadeAjusteSchema(false, true).optional(),
  diferenca: quantidadeAjusteSchema(true, false).optional(),
  medidaEmbalagem: medidaEmbalagemSchema.optional(),
  saldoEsperado: quantidadeAjusteSchema(true, true),
  ...custoPrimeiraEntrada,
  data: naoFutura.optional(),
  contagemEmbalagem: z.object({
    quantidade: z.number().int().min(0).max(999_999_999),
    unidade: z.nativeEnum(UnidadeMedida),
    fator: conteudoEmbalagemSchema,
  }).strict().optional(),
  partidas: distribuicaoPartidasSchema,
  observacao: z.string().trim().min(5, "justificativa é obrigatória").max(200),
  propriedadeId: z.number().int().positive().optional(),
  centroCustoId: z.string().uuid().nullable().optional(),
}).superRefine((v, ctx) => {
  validarAjuste(v, ctx);
  if ((v.custoUnitario != null || v.custoEmbalagem) && (!v.referenciaValor || !v.evidenciaValor)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["referenciaValor"], message: "Informe de onde vem o valor da primeira entrada." });
});

type DbCusto = Pick<Prisma.TransactionClient, "$queryRaw">;

type DbTemEstoque = Pick<Prisma.TransactionClient, "movimentoEstoque" | "propriedade" | "$queryRaw">;

/** Consumo de cada produto no sítio desde `de` (inclusive): saídas confirmadas,
 * sem as estornadas nem os inversos de estorno. Também devolve a data do primeiro
 * movimento do produto no sítio, para a média não contar dias antes de ele existir. */
export async function consumoPorProduto(f: { propriedadeId: number | null; produtoIds: string[]; de: string }) {
  if (!f.produtoIds.length) return new Map<string, { consumo: number; primeiroMovimento: string | null }>();
  // Mesmo escopo do saldo (listarSaldos): estoque único ou por sítio.
  const sitio = await filtroMovimentoEstoque(prisma, f.propriedadeId);
  const produtoId = { in: f.produtoIds };
  const [saidas, primeiros] = await Promise.all([
    prisma.movimentoEstoque.groupBy({
      by: ["produtoId"],
      where: { AND: [sitio, { produtoId, tipo: "SAIDA", origem: { not: "RECLASSIFICACAO_EMBALAGEM" }, status: "CONFIRMADO", reversaoDeId: null, data: { gte: new Date(`${f.de}T00:00:00.000Z`) } }] },
      _sum: { quantidade: true },
    }),
    prisma.movimentoEstoque.groupBy({
      by: ["produtoId"],
      where: { AND: [sitio, { produtoId, status: statusSaldoEstoque }] },
      _min: { data: true },
    }),
  ]);
  return new Map(f.produtoIds.map((id) => [id, {
    consumo: saidas.find((s) => s.produtoId === id)?._sum.quantidade?.toNumber() ?? 0,
    primeiroMovimento: primeiros.find((p) => p.produtoId === id)?._min.data?.toISOString().slice(0, 10) ?? null,
  }]));
}

/** Totais de entradas, saídas e ajustes por produto num período, sem estornados
 * nem inversos de estorno: o movimento líquido que de fato aconteceu. */
export async function totaisMovimentosPorProduto(f: { propriedadeId: number | null; q?: string; de: string; ate: string }) {
  // Mesmo escopo da lista de movimentações (listarMovimentos).
  const sitio = await filtroMovimentoPorSitioFato(prisma, f.propriedadeId);
  const termo = f.q?.trim();
  return prisma.movimentoEstoque.groupBy({
    by: ["produtoId", "tipo"],
    where: { AND: [sitio, {
      status: "CONFIRMADO", reversaoDeId: null,
      data: { gte: new Date(`${f.de}T00:00:00.000Z`), lte: new Date(`${f.ate}T23:59:59.999Z`) },
      ...(termo ? { produto: { nome: { contains: termo, mode: "insensitive" as const } } } : {}),
    }] },
    _sum: { quantidade: true },
    _count: { _all: true },
  });
}

// A existência de uma entrada ativa permite tentar a baixa. O lastro e a
// quantidade disponível são conferidos depois pelo motor de valorização.
async function filtroTemEstoque(db: DbTemEstoque, propriedadeId: number | null): Promise<Prisma.MovimentoEstoqueWhereInput> {
  return {
    status: "CONFIRMADO",
    reversaoDeId: null,
    AND: [
      { OR: [{ tipo: "ENTRADA" }, { tipo: "AJUSTE", quantidade: { gt: 0 } }] },
      await filtroMovimentoEstoque(db, propriedadeId),
    ],
  };
}

/** Baixas automáticas (aplicação agrícola) só consomem produto que tem estoque no sítio. */
export async function produtoTemEstoque(db: DbTemEstoque, produtoId: string, propriedadeId: number | null): Promise<boolean> {
  const mov = await db.movimentoEstoque.findFirst({ where: { produtoId, ...(await filtroTemEstoque(db, propriedadeId)) }, select: { id: true } });
  return mov != null;
}

/** Versão em lote de produtoTemEstoque: devolve o conjunto dos produtos com estoque no sítio. */
export async function produtosComEstoque(db: DbTemEstoque, produtoIds: string[], propriedadeId: number | null): Promise<Set<string>> {
  const ids = [...new Set(produtoIds)];
  if (ids.length === 0) return new Set();
  const grupos = await db.movimentoEstoque.groupBy({ by: ["produtoId"], where: { produtoId: { in: ids }, ...(await filtroTemEstoque(db, propriedadeId)) } });
  return new Set(grupos.map((g) => g.produtoId));
}

/** Valor residual das bases atuais, sem recalcular consumidores históricos. */
export async function obterBasesCusto(db: DbCusto, produtoIds: string[], propriedadeId: number | null, data = hojeFazendaDate()): Promise<Map<string, BaseCusto>> {
  const resultado = new Map<string, BaseCusto>();
  if (!produtoIds.length) return resultado;
  // Aberturas entram uma vez por base; parcelas são agregadas no banco, sem
  // transportar o histórico inteiro em cada atualização da lista de estoque.
  const bases = await db.$queryRaw<{ produtoId: string; quantidade: Prisma.Decimal; valor: Prisma.Decimal }[]>(Prisma.sql`
    WITH modo AS (SELECT modo='UNICO' AS unico FROM public."ConfiguracaoEstoque" WHERE id=1)
    SELECT valor_base."produtoId", SUM(valor_base.quantidade) AS quantidade, SUM(valor_base.valor) AS valor FROM (
    SELECT b."produtoId", b."quantidadeAbertura" + COALESCE(p.quantidade, 0) AS quantidade,
      b."valorAbertura" + COALESCE(p.valor, 0) AS valor
    FROM "public"."BaseValorizacaoEstoque" b
    JOIN "public"."Produto" produto ON produto.id = b."produtoId"
    LEFT JOIN LATERAL (SELECT SUM(parcela.quantidade) AS quantidade, SUM(parcela."valorTotal") AS valor
      FROM "public"."ParcelaValorizacaoEstoque" parcela
      JOIN public."MovimentoEstoque" mov ON mov.id = parcela."movimentoEstoqueId"
      WHERE parcela."baseId" = b.id AND mov.data <= ${data}::date) p ON true
    WHERE b."produtoId" IN (${Prisma.join([...new Set(produtoIds)])})
      AND b."disponivelDesde" <= ${data}::date AND (b."corteAbertura" IS NULL OR b."corteAbertura" <= ${data}::date)
      AND b.metodo = CASE WHEN produto."rastrearPartidas" THEN 'MEDIA_SALDO_V1' ELSE 'FIFO_AQUISICAO_V1' END
      ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND CASE WHEN (SELECT unico FROM modo) THEN b."estoqueUnico" ELSE b."propriedadeId" = ${propriedadeId} END`}
    UNION ALL
    SELECT m."produtoId", m.quantidade-COALESCE(consumos.quantidade,0) AS quantidade,
      ap."valorTotal"-COALESCE(consumos.valor,0) AS valor
    FROM pecuaria."EntradaProducaoLeite" e JOIN public."MovimentoEstoque" m ON m.id=e."movimentoId"
    JOIN LATERAL (SELECT a.id,a."valorTotal" FROM pecuaria."ApuracaoValorLeite" a WHERE a."entradaId"=e.id ORDER BY a.versao DESC LIMIT 1) ap ON true
    LEFT JOIN LATERAL (SELECT SUM(a.quantidade) AS quantidade,SUM(COALESCE(p."valorTotal",a."valorTotal")) AS valor,
      bool_or(COALESCE(p."valorTotal",a."valorTotal") IS NULL) AS pendente
      FROM pecuaria."AlocacaoLeiteEstoque" a JOIN public."MovimentoEstoque" sm ON sm.id=a."movimentoId"
      LEFT JOIN pecuaria."ApropriacaoValorLeite" p ON p."alocacaoId"=a.id AND p."apuracaoId"=ap.id
      WHERE a."entradaId"=e.id AND sm.status='CONFIRMADO' AND sm."reversaoDeId" IS NULL) consumos ON true
    WHERE e.status='CONFIRMADA' AND m.status='CONFIRMADO' AND m."produtoId" IN (${Prisma.join([...new Set(produtoIds)])})
      AND COALESCE(consumos.pendente,false)=false
      ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND CASE WHEN (SELECT unico FROM modo) THEN m."estoqueUnico" ELSE m."propriedadeId" = ${propriedadeId} END`}
    ) valor_base
    WHERE NOT EXISTS (
      SELECT 1 FROM pecuaria."EntradaProducaoLeite" pendente
      JOIN public."MovimentoEstoque" mp ON mp.id=pendente."movimentoId"
      WHERE pendente.status='CONFIRMADA' AND mp.status='CONFIRMADO' AND mp."produtoId"=valor_base."produtoId"
        ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND CASE WHEN (SELECT unico FROM modo) THEN mp."estoqueUnico" ELSE mp."propriedadeId" = ${propriedadeId} END`}
        AND NOT EXISTS (SELECT 1 FROM pecuaria."ApuracaoValorLeite" ap WHERE ap."entradaId"=pendente.id)
        AND mp.quantidade > COALESCE((SELECT SUM(a.quantidade) FROM pecuaria."AlocacaoLeiteEstoque" a
          JOIN public."MovimentoEstoque" sm ON sm.id=a."movimentoId"
          WHERE a."entradaId"=pendente.id AND sm.status='CONFIRMADO' AND sm."reversaoDeId" IS NULL),0)
    ) GROUP BY valor_base."produtoId"`);
  for (const base of bases) resultado.set(base.produtoId, { quantidade: new Prisma.Decimal(base.quantidade), valor: new Prisma.Decimal(base.valor) });
  return resultado;
}

export async function obterBaseCusto(db: DbCusto, produtoId: string, propriedadeId: number | null, data = hojeFazendaDate()): Promise<BaseCusto | null> {
  return (await obterBasesCusto(db, [produtoId], propriedadeId, data)).get(produtoId) ?? null;
}

/**
 * Custo médio ponderado (4 casas) por produto num sítio — só para EXIBIÇÃO.
 * Saídas são valorizadas por planejarSaidaTx, com parcelas autoritativas.
 */
export async function obterCustosMedios(db: DbCusto, produtoIds: string[], propriedadeId: number | null): Promise<Map<string, Prisma.Decimal>> {
  const resultado = new Map<string, Prisma.Decimal>();
  for (const [produtoId, base] of await obterBasesCusto(db, produtoIds, propriedadeId)) {
    const custo = custoMedioDaBase(base);
    if (custo != null) resultado.set(produtoId, custo);
  }
  return resultado;
}

export async function obterCustoMedio(db: DbCusto, produtoId: string, propriedadeId: number | null): Promise<Prisma.Decimal | null> {
  return (await obterCustosMedios(db, [produtoId], propriedadeId)).get(produtoId) ?? null;
}

/** Até três grupos por produto e sítio. A existência de um grupo, inclusive
 * de ajuste com soma zero, distingue o saldo zerado do cadastro sem abertura. */
export async function totaisFisicosPorProduto(
  db: Pick<Prisma.TransactionClient, "movimentoEstoque">, produtoIds: string[],
  estoque: Prisma.MovimentoEstoqueWhereInput, data: Date,
) {
  const totais = new Map<string, Parameters<typeof resumirDisponibilidadeProduto>[1]>();
  if (!produtoIds.length) return totais;
  const grupos = await db.movimentoEstoque.groupBy({
    by: ["produtoId", "propriedadeId", "tipo"],
    where: { ...estoque, produtoId: { in: produtoIds }, status: statusSaldoEstoque, data: { lte: data } },
    _sum: { quantidade: true }, _max: { data: true },
  });
  for (const { produtoId, propriedadeId, tipo, _sum, _max } of grupos) {
    if (_sum.quantidade == null || _max.data == null) throw new Error("Movimento de estoque sem data ou quantidade");
    const lista = totais.get(produtoId) ?? [];
    lista.push({ propriedadeId, tipo, quantidade: _sum.quantidade, data: _max.data });
    totais.set(produtoId, lista);
  }
  return totais;
}

const USO_CAMPO = { genetico: "usoGenetico" } as const;

export async function listarSaldos(f?:Parameters<typeof listarSaldosTx>[1]){
  return ambienteNutricao.NUTRICAO_MENSAL_ENABLED
    ? prisma.$transaction(tx=>listarSaldosTx(tx,f),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
    : listarSaldosTx(prisma,f);
}

export async function listarSaldosTx(db:Prisma.TransactionClient,f?: { centroCustoId?: string; propriedadeId?: number | null; uso?: keyof typeof USO_CAMPO; produtoIds?: string[]; materialGeneticoVisivel?: boolean }) {
  const propriedadeId = f?.propriedadeId ?? null;
  const modo = await modoEstoque(db);
  const data = hojeFazendaDate();
  const estoque = await filtroMovimentoEstoque(db, propriedadeId, modo);
  const escopoProvisao = propriedadeId == null || modo === "UNICO" ? {} : { propriedadeId };
  const presenca: Prisma.ProdutoWhereInput[] = [{ movimentos: { some: estoque } }];
  if (ambienteNutricao.NUTRICAO_MENSAL_ENABLED) {
    presenca.push({ itensConsumoDiario: { some: { dia: { situacao: { not: "EFETIVADO" }, mes: { configuracao: { modelo: "PROVISORIO" }, ...escopoProvisao } } } } });
  }
  // A lista geral permite iniciar um saldo mesmo sem limite de reposição cadastrado.
  if (!f?.produtoIds && !f?.uso) presenca.push({ servico: false });
  const comPresenca = presenca.length === 1 ? presenca[0] : { OR: presenca };
  const centroCustoId = f?.centroCustoId;
  const produtos = await db.produto.findMany({
    where: {
      ...comPresenca,
      // Com produtoIds o chamador já sabe quais produtos quer, sem filtrar ativo/uso.
      ...(f?.produtoIds ? { id: { in: f.produtoIds } } : { ativo: true, ...(f?.uso ? { [USO_CAMPO[f.uso]]: true } : {}) }),
      ...(centroCustoId ? { centrosCusto: centroCustoId === SEM_VINCULO ? { none: {} } : { some: { centroCustoId } } } : {}),
    },
    orderBy: { nome: "asc" },
    include: {
      centrosCusto: { include: { centroCusto: true } },
      categoria: true,
      materialGenetico: { select: { id: true } },
      // Mesma apresentação que a compra e o inventário usam para converter embalagens.
      produtoCatalogo: { select: selecionarEmbalagemCatalogo },
    },
  });
  const ids = produtos.map(p => p.id);
  const totaisFisicos = await totaisFisicosPorProduto(db, ids, estoque, data);
  const separarPorSitio = propriedadeId == null && modo === "POR_SITIO";
  const principal = modo === "POR_SITIO" && produtos.some(p => totaisFisicos.get(p.id)?.some(m => m.propriedadeId == null))
    ? await propriedadePrincipalId(db) : null;
  const escopo = { modo, propriedadeId, principal, data };
  const [bases, lotes, previstos] = await Promise.all([
    obterBasesCusto(db, ids, propriedadeId, data),
    consultarSaldosLotes(db, produtos.filter(p => p.rastrearPartidas).map(p => p.id), escopo),
    ambienteNutricao.NUTRICAO_MENSAL_ENABLED ? db.itemConsumoDiario.groupBy({by:["produtoId"],where:{produtoId:{in:ids},dia:{situacao:{not:"EFETIVADO"},mes:{revisadoEm:null,configuracao:{modelo:"PROVISORIO"},...escopoProvisao}}},_sum:{prevista:true}}) : [],
  ]);
  const previsaoPorProduto = new Map(previstos.map(i => [i.produtoId, i._sum.prevista]));
  return produtos.map((p) => {
    const base = bases.get(p.id) ?? null;
    const movimentos = totaisFisicos.get(p.id) ?? [];
    const { saldoFisico, porSitioReposicao, ...disponibilidade } = resumirDisponibilidadeProduto(p, movimentos, lotes.get(p.id) ?? [], escopo, base?.quantidade);
    const saldo = saldoFisico.toNumber();
    const porSitio = porSitioReposicao?.filter(s => s.saldo !== 0).map(({ propriedadeId, saldo }) => ({ propriedadeId, saldo }));
    const conhecido = base != null && base.quantidade.eq(saldoFisico);
    const custo = conhecido ? custoMedioDaBase(base) : null; // só exibição (4 casas)
    // Valor do estoque = saldo × Σvalor ÷ Σquantidade da base do sítio, com um
    // único arredondamento no fim — mesma matemática das saídas. Multiplicar o
    // saldo pelo custoMedio arredondado erraria até ~11% em produtos por g/mL.
    const valor = conhecido ? base.valor.toNumber() : saldo === 0 ? 0 : null;
    const minimo = p.minimoEstoque != null ? Number(p.minimoEstoque) : null;
    const consumoVirtual = previsaoPorProduto.get(p.id) ?? new Prisma.Decimal(0);
    const temMovimentacao = movimentos.length > 0;
    return {
      produtoId: p.id,
      usoGenetico: p.usoGenetico, usoSanitario: p.usoSanitario, usoNutricional: p.usoNutricional,
      nome: p.nome,
      apresentacao: p.apresentacao ?? p.produtoCatalogo?.apresentacao ?? null,
      materialGeneticoId: f?.materialGeneticoVisivel === false ? null : p.materialGenetico?.id ?? null,
      categoria: p.categoria
        ? { id: p.categoria.id, nome: p.categoria.nome, usoGenetico: p.categoria.usoGenetico }
        : null,
      unidade: p.unidade,
      // A conferência rápida manda produtos com lotes para o ajuste por lote.
      rastrearPartidas: p.rastrearPartidas,
      centrosCusto: p.centrosCusto.map(({ centroCusto }) => ({ id: centroCusto.id, nome: centroCusto.nome })),
      saldo,
      consumoVirtual: consumoVirtual.toNumber(),
      saldoProjetado: saldoFisico.minus(consumoVirtual).toNumber(),
      ...disponibilidade,
      custoMedio: custo == null ? null : custo.toNumber(),
      valor,
      minimoEstoque: minimo,
      avisoReposicao: p.avisoReposicao == null ? null : Number(p.avisoReposicao),
      ...controleEmbalagemDTO(p),
      temMovimentacao,
      abaixoMinimo: (temMovimentacao || !consumoVirtual.isZero()) && minimo != null && disponibilidade.saldoDisponivel < minimo,
      ...embalagemDTO(resolverEmbalagemProduto(p)),
      ...(separarPorSitio ? { porSitio, porSitioReposicao } : {}),
    };
  });
}

/** Para onde levar o usuário quando o movimento NÃO nasceu de uma operação financeira (saídas automáticas). */
export type VinculoMovimento =
  | { tipo: "TENTATIVA_REPRODUTIVA"; id: string; animalId: string }
  | { tipo: "APLICACAO_SANITARIA"; id: string; animalId: string }
  | { tipo: "MES_NUTRICIONAL"; id: string; loteId: string }
  | { tipo: "FECHAMENTO_NUTRICIONAL"; id: string; loteId: string };

/** Quais vínculos operacionais o leitor pode ver (quem só tem financeiro não vê o fato da pecuária). Ausente = todos. */
export type VinculosVisiveis = { pecuaria?: boolean };

export type FiltroMovimentos = {
  movimentoId?: string; produtoId?: string; partidaId?: string; tipo?: string; q?: string; origem?: string; centroCustoId?: string;
  de?: string; ate?: string; pagina?: number; porPagina?: number;
  propriedadeId?: number | null; vinculosVisiveis?: VinculosVisiveis; incluirBaixasDaFazenda?: boolean;
};

// "OP-0011", "op-11" ou só "11" também procuram pelo número sequencial da operação de origem.
function numeroOperacaoDaBusca(q: string): number | null {
  const m = /^(?:op-?)?(\d{1,9})$/i.exec(q.trim());
  return m ? Number(m[1]) : null;
}

const embalagemLancadaSchema = z.object({
  versao: z.literal(1),
  conteudo: conteudoEmbalagemSchema,
  rotulo: z.string().trim().min(1).nullable(),
  quantidadeEstoque: conteudoEmbalagemSchema,
});

export async function listarMovimentos(f?: FiltroMovimentos) {
  const visiveis = f?.vinculosVisiveis ?? { pecuaria: true };
  const pagina = f?.pagina ?? 1;
  const porPagina = f?.porPagina ?? 15;
  const sitioFato = await filtroMovimentoPorSitioFato(prisma, f?.propriedadeId ?? null);
  const baixaDaFazenda: Prisma.MovimentoEstoqueWhereInput = {
    estoqueUnico: true, OR: [{ baixaManual: { isNot: null } }, { reversaoDe: { baixaManual: { isNot: null } } }],
  };
  const and: Prisma.MovimentoEstoqueWhereInput[] = [sitioFato];
  if (f?.propriedadeId != null) {
    // A baixa sem sítio aparece na ficha compartilhada e em links diretos;
    // um filtro de sítio do histórico não atribui o movimento à âncora técnica.
    if (f.movimentoId || f.incluirBaixasDaFazenda) and[0] = { OR: [sitioFato, baixaDaFazenda] };
    else and.push({ NOT: baixaDaFazenda });
  }
  const where: Prisma.MovimentoEstoqueWhereInput = { status: statusSaldoEstoque, AND: and };
  const idsGrupo = f?.partidaId ? await idsGrupoPartidaTx(prisma, f.partidaId) : null;
  if (f?.movimentoId) where.id = f.movimentoId;
  if (f?.produtoId) where.produtoId = f.produtoId;
  if (idsGrupo) where.alocacaoPartidaEstoques = { some: { partidaId: { in: idsGrupo } } };
  if (f?.tipo) where.tipo = f.tipo as TipoMovimento;
  if (f?.origem === "CONSUMO_INTERNO") {
    where.origem = "CONSUMO_DIRETO";
    where.baixaManual = { isNot: null };
  } else if (f?.origem) {
    where.origem = f.origem as OrigemMovimentoEstoque;
    if (f.origem === "CONSUMO_DIRETO") where.baixaManual = { is: null };
  }
  if (f?.centroCustoId) {
    const semCentro = f.centroCustoId === SEM_VINCULO;
    const manual: Prisma.MovimentoEstoqueWhereInput = { OR: [{ baixaManual: { isNot: null } }, { reversaoDe: { baixaManual: { isNot: null } } }] };
    const centrosCusto = semCentro ? { none: {} } : { some: { centroCustoId: f.centroCustoId } };
    and.push({ OR: [
      { ...manual, centroCustoId: semCentro ? null : f.centroCustoId },
      { NOT: manual, produto: { centrosCusto } },
    ] });
  }
  if (f?.de || f?.ate) {
    and.push({ data: {
      ...(f.de ? { gte: new Date(`${f.de}T00:00:00.000Z`) } : {}),
      ...(f.ate ? { lte: new Date(`${f.ate}T23:59:59.999Z`) } : {}),
    } });
  }
  const termo = f?.q?.trim();
  if (termo) {
    const numeroOperacao = numeroOperacaoDaBusca(termo);
    and.push({ OR: [
      { produto: { nome: { contains: termo, mode: "insensitive" } } },
      { operacao: { parceiro: { nome: { contains: termo, mode: "insensitive" } } } },
      ...(numeroOperacao != null ? [{ operacao: { numero: numeroOperacao } }] : []),
    ] });
  }
  const [total, ms] = await Promise.all([
    prisma.movimentoEstoque.count({ where }),
    prisma.movimentoEstoque.findMany({
      where,
      orderBy: [{ data: "desc" }, { seq: "desc" }],
      skip: (pagina - 1) * porPagina,
      take: porPagina,
      include: {
        produto: { include: { centrosCusto: { include: { centroCusto: true } }, materialGenetico: { select: { id: true } } } },
        operacao: { include: { parceiro: true } },
        revertidoPor: { select: { id: true } },
        baixaManual: { omit: { chave: true, revisao: true } },
        reversaoDe: { select: {
          baixaManual: { select: { centroCustoNome: true, unidadeInformada: true, conteudoEstoque: true, rotuloEmbalagem: true } },
          itemOperacao: { select: { embalagemSnapshot: true } },
          retiradaCaixa: { select: { quantidadeCaixas: true, fatorCaixa: true, rotuloEmbalagem: true } },
        } },
        criadoPor: { select: { nome: true } },
        // Origem das saídas automáticas (sem operação financeira): um único join por relação, sem N+1.
        aplicacaoProduto: { select: { id: true, animalId: true } },
        itemFechamentoConsumo: { select: { fechamento: { select: { id: true, loteId: true } } } },
        parcelasValorizacao: { include: { base: { select: { partidaId: true } } } },
        itemOperacao: { select: { embalagemSnapshot: true } },
        retiradaCaixa: { select: { quantidadeCaixas: true, quantidadeBase: true, fatorCaixa: true, rotuloEmbalagem: true, saldoAnterior: true } },
        alocacaoPartidaEstoques: { include: { partida: { select: { codigo: true, nome: true, validade: true, lotePrincipalId: true, lotePrincipal: { select: { nome: true } } } } } },
      },
    }),
  ]);
  const idsReproducao = [...new Set(ms.filter((m) => m.origem === "REPRODUCAO" || m.reversaoDeId).map((m) => m.reversaoDeId ?? m.id))];
  const tentativas = idsReproducao.length ? await prisma.tentativaReprodutiva.findMany({ where: { movimentoEstoqueId: { in: idsReproducao } }, select: { id: true, animalId: true, movimentoEstoqueId: true } }) : [];
  const diarios=ambienteNutricao.NUTRICAO_MENSAL_ENABLED?await prisma.movimentoConsumoDiario.findMany({where:{movimentoId:{in:ms.map(m=>m.id)}},include:{item:{include:{dia:{include:{mes:true}}}}}}):[];
  const mesPorMovimento=new Map(diarios.map(v=>[v.movimentoId,v.item.dia.mes]));
  const tentativaPorMovimento = new Map(tentativas.map((t) => [t.movimentoEstoqueId, t]));
  const valoresLeite = await valoresMovimentosLeiteTx(prisma, ms.filter(m => m.metodoValorizacao === METODO_LEITE).map(m => m.id));
  const itens = ms.map((original) => {
    const m = valoresLeite.has(original.id) ? { ...original, ...valoresLeite.get(original.id)! } : original;
    const quantidadeConsulta = idsGrupo ? (m.alocacaoPartidaEstoques ?? []).filter((a) => idsGrupo.includes(a.partidaId)).reduce((s, a) => s.plus(a.quantidade), new Prisma.Decimal(0)) : m.quantidade;
    const baixa = m.baixaManual;
    const embalagemItem = embalagemLancadaSchema.safeParse((m.itemOperacao ?? m.reversaoDe?.itemOperacao)?.embalagemSnapshot);
    const baixaLancada = baixa ?? m.reversaoDe?.baixaManual;
    const retiradaOriginal = m.reversaoDe?.retiradaCaixa;
    const detalheEmbalagem = baixaLancada?.unidadeInformada === "EMBALAGEM" && baixaLancada.conteudoEstoque
      ? { fator: baixaLancada.conteudoEstoque, rotulo: baixaLancada.rotuloEmbalagem }
      : retiradaOriginal?.quantidadeCaixas != null
        ? { fator: retiradaOriginal.fatorCaixa, rotulo: retiradaOriginal.rotuloEmbalagem }
        : embalagemItem.success && m.quantidade.abs().eq(embalagemItem.data.quantidadeEstoque)
        ? { fator: new Prisma.Decimal(embalagemItem.data.conteudo), rotulo: embalagemItem.data.rotulo }
        : null;
    const embalagemLancada = detalheEmbalagem?.fator.gt(0) && quantidadeConsulta.mod(detalheEmbalagem.fator).isZero()
      ? { quantidade: quantidadeConsulta.div(detalheEmbalagem.fator).toNumber(), rotulo: detalheEmbalagem.rotulo }
      : null;
    // Apenas recorte de exibição do valor já gravado, sem recalcular o custo médio
    // nem atribuir um método de custeio independente ao lote.
    const parcelasDoGrupo = idsGrupo ? (m.parcelasValorizacao ?? []).filter(p => p.base.partidaId != null && idsGrupo.includes(p.base.partidaId)) : [];
    const valorConsulta = !idsGrupo || quantidadeConsulta.eq(m.quantidade) ? m.valorTotal
      : parcelasDoGrupo.length > 0 ? parcelasDoGrupo.reduce((v,p) => v.plus(p.valorTotal), new Prisma.Decimal(0)).mul(m.tipo === "SAIDA" ? -1 : 1) : null;
    const mesNutricional=mesPorMovimento.get(m.id);
    let vinculo: VinculoMovimento | null = null;
    let oculto = false;
    const tentativa = tentativaPorMovimento.get(m.reversaoDeId ?? m.id);
    if (tentativa) {
      if (visiveis.pecuaria !== false) vinculo = { tipo: "TENTATIVA_REPRODUTIVA", id: tentativa.id, animalId: tentativa.animalId };
      else oculto = true;
    } else if (m.origem === "REPRODUCAO" && visiveis.pecuaria === false) {
      oculto = true;
    } else if (m.aplicacaoProduto) {
      if (visiveis.pecuaria !== false) vinculo = { tipo: "APLICACAO_SANITARIA", id: m.aplicacaoProduto.id, animalId: m.aplicacaoProduto.animalId };
      else oculto = true;
    } else if(mesNutricional){
      if(visiveis.pecuaria!==false)vinculo={tipo:"MES_NUTRICIONAL",id:mesNutricional.id,loteId:mesNutricional.loteId};else oculto=true;
    } else if (m.itemFechamentoConsumo?.fechamento) {
      if (visiveis.pecuaria !== false) vinculo = { tipo: "FECHAMENTO_NUTRICIONAL", id: m.itemFechamentoConsumo.fechamento.id, loteId: m.itemFechamentoConsumo.fechamento.loteId };
      else oculto = true;
    }
    const baixaOriginal = m.reversaoDe?.baixaManual;
    const centroDaBaixa = (baixa ?? baixaOriginal)?.centroCustoNome;
    return {
      id: m.id,
      propriedadeId: m.estoqueUnico && (baixa || baixaOriginal) ? null : m.propriedadeId,
      seq: m.seq,
      produtoId: m.produtoId,
      partidas: (m.alocacaoPartidaEstoques ?? []).filter((a) => !idsGrupo || idsGrupo.includes(a.partidaId)).map((a) => ({ partidaId: a.partidaId, lotePrincipalId: a.partida.lotePrincipalId ?? a.partidaId, nome: a.partida.lotePrincipal?.nome ?? a.partida.nome, codigo: a.partida.codigo, validade: a.partida.validade, quantidade: a.quantidade.toString() })),
      produto: m.produto.nome,
      materialGeneticoId: visiveis.pecuaria !== false ? m.produto.materialGenetico?.id ?? null : null,
      centrosCusto: baixa || baixaOriginal
        ? centroDaBaixa && m.centroCustoId ? [{ id: m.centroCustoId, nome: centroDaBaixa }] : []
        : m.produto.centrosCusto.map(({ centroCusto }) => ({ id: centroCusto.id, nome: centroCusto.nome })),
      tipo: m.tipo,
      origem: baixa && m.origem === "CONSUMO_DIRETO" ? "CONSUMO_INTERNO" as const : m.origem,
      retiradaCaixa: m.retiradaCaixa ? {
        quantidadeCaixas: m.retiradaCaixa.quantidadeCaixas,
        quantidadeBase: m.retiradaCaixa.quantidadeBase?.toString() ?? null,
        rotuloEmbalagem: m.retiradaCaixa.rotuloEmbalagem ?? null,
        fatorCaixa: m.retiradaCaixa.fatorCaixa.toString(),
        saldoAnterior: m.retiradaCaixa.saldoAnterior.toString(),
        saldo: m.retiradaCaixa.saldoAnterior.minus(m.quantidade).toString(),
      } : null,
      status: m.status,
      reversaoDeId: m.reversaoDeId,
      estorno: m.revertidoPor ?? null,
      data: iso(m.data),
      quantidade: Number(quantidadeConsulta),
      ...(embalagemLancada ? { embalagemLancada } : {}),
      ...(embalagemLancada && /^(caixa|cx)$/i.test(embalagemLancada.rotulo?.trim() ?? "")
        ? { quantidadeCaixasLancadas: embalagemLancada.quantidade } : {}),
      quantidadeMovimento: Number(m.quantidade),
      custoUnitario: m.custoUnitario == null ? null : Number(m.custoUnitario),
      metodoValorizacao: m.metodoValorizacao ?? "LEGADO",
      valorTotal: valorConsulta == null ? null : Number(valorConsulta),
      valorTotalMovimento: m.valorTotal == null ? null : Number(m.valorTotal),
      fornecedor: m.tipo === "ENTRADA" && !m.reversaoDeId ? m.operacao?.parceiro?.nome ?? null : null,
      observacao: oculto ? null : m.observacao ?? null,
      /** Operação financeira de origem (compra, ajuste, inventário…); null nas saídas automáticas. */
      operacaoId: m.operacaoId ?? null,
      operacaoNumero: m.operacao?.numero ?? null,
      baixaManual: baixa ? {
        tipo: baixa.motivoPerda ? "PERDA" as const : "CONSUMO_INTERNO" as const,
        quantidadeInformada: baixa.quantidadeInformada.toString(),
        unidadeInformada: baixa.unidadeInformada,
        unidadeEstoque: baixa.unidadeEstoque,
        embalagem: baixa.conteudoEstoque ? { conteudoEstoque: baixa.conteudoEstoque.toString(), rotulo: baixa.rotuloEmbalagem } : null,
        justificativa: m.observacao,
        pessoaVinculada: baixa.pessoaVinculada,
        motivoPerda: baixa.motivoPerda,
        centroCusto: baixa.centroCustoNome ? { id: m.centroCustoId, nome: baixa.centroCustoNome } : null,
        registradoPor: { id: m.criadoPorId, nome: baixa.registradoPorNome },
        registradoEm: m.createdAt.toISOString(),
        saldoApos: baixa.saldoApos.toString(),
        modo: m.estoqueUnico ? "UNICO" as const : "POR_SITIO" as const,
      } : null,
      ...(baixaOriginal ? {
        estornoBaixaManual: { registradoPor: m.criadoPor ? { id: m.criadoPorId, nome: m.criadoPor.nome } : null, registradoEm: m.createdAt.toISOString() },
      } : {}),
      /** Talhão de origem das saídas automáticas (aplicação agrícola); null nos demais. */
      vinculo,
    };
  });
  return { itens, total };
}

// Um mês está fechado quando o período financeiro da propriedade está FECHADO.
// Recebe o client da transação para que a decisão e a escrita sejam uma unidade atômica.
async function mesFechado(tx: Prisma.TransactionClient, propriedadeId: number, data: Date): Promise<boolean> {
  const ano = data.getUTCFullYear();
  const mes = data.getUTCMonth() + 1;
  return (await tx.periodoFinanceiro.findUnique({ where: { propriedadeId_ano_mes: { propriedadeId, ano, mes } } }))?.status === "FECHADO";
}

export async function registrarMovimento(input: MovimentoInput & { usuarioId?: number | null }) {
  const data = resolverDataFisica(input.data);
  if (!data) throw new EstoqueError("VALIDACAO", "Informe uma data válida até hoje.", "data");
  const propriedadeId = input.propriedadeId ?? (await propriedadePrincipalId()); // sítio ativo ou principal

  return transacaoValidada(async (tx) => {
    const { produtoCatalogoId, categoriaId, ...dados } = input;
    const produtoId = await resolverProdutoIdTx(tx, { produtoId: input.produtoId, produtoCatalogoId, categoriaId }, input.usuarioId);
    const resultado = await registrarMovimentoTx(tx, { ...dados, produtoId, data }, propriedadeId, input.usuarioId);
    await auditar(tx, { entidade: "Operacao", entidadeId: resultado.operacaoId, acao: "AJUSTE_MANUAL", usuarioId: input.usuarioId, motivo: input.observacao,
      depois: { produtoId, propriedadeId, quantidade: input.quantidade, data: input.data, centroCustoId: input.centroCustoId ?? null, movimentoId: resultado.id } });
    return { ...resultado, produtoId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

type ProdutoEmbalagem = Parameters<typeof resolverEmbalagemRetirada>[0];

function conferirFator(produto: ProdutoEmbalagem, medida: { unidade: UnidadeMedida; fator: string }, campo: "contagemEmbalagem" | "custoEmbalagem" | "medidaEmbalagem") {
  const fator = resolverEmbalagemRetirada(produto)?.fator ?? resolverEmbalagemProduto(produto)?.conteudoEstoque;
  if (medida.unidade !== produto.unidade || !fator?.eq(medida.fator)) {
    throw new EstoqueError("CONFLITO", "A unidade ou o conteúdo da embalagem mudou. Atualize o cadastro e confira a contagem.", campo);
  }
  return fator;
}

/** A base de valor vem da nota. Arredondar o custo por mL antes da
 * multiplicação alteraria o total da embalagem. */
function valorInformado(produto: ProdutoEmbalagem, quantidade: Prisma.Decimal, input: CustoInformado) {
  if (!input.custoEmbalagem) return input.custoUnitario == null ? null : quantidade.mul(input.custoUnitario).toDecimalPlaces(2);
  const fator = conferirFator(produto, input.custoEmbalagem, "custoEmbalagem");
  const total = quantidade.mul(input.custoEmbalagem.valor).div(fator).toDecimalPlaces(2);
  if (!valorEstoqueRepresentavel(total) || !custoEstoqueRepresentavel(total.div(quantidade).toDecimalPlaces(4))) {
    throw new EstoqueError("VALIDACAO", "O valor do ajuste excede o limite do estoque.", "custoEmbalagem");
  }
  return total;
}

async function registrarMovimentoTx(tx: Prisma.TransactionClient, input: MovimentoTxInput, propriedadeId: number, usuarioId?: number | null) {
    await travarValorizacaoTx(tx, [input.produtoId]);
    const produto = await tx.produto.findUnique({ where: { id: input.produtoId }, include: {
      centrosCusto: { select: { centroCustoId: true } }, produtoCatalogo: { select: selecionarEmbalagemCatalogo },
    } });
    if (!produto) throw new EstoqueError("NAO_ENCONTRADO", "produto não encontrado");
    if (produto.ativo === false) throw new EstoqueError("CONFLITO", "Reative o produto antes de ajustar o estoque.", "produtoId");
    if (produto.servico) throw new EstoqueError("VALIDACAO", "Serviço não movimenta estoque físico.");
    if (input.tipo !== "AJUSTE") {
      throw new EstoqueError("ORIGEM_AUTOMATICA", "Entradas e saídas devem nascer de uma operação financeira ou de um evento operacional; aqui só é permitido ajuste justificado de inventário");
    }
    const data = input.data;
    if (await mesFechado(tx, propriedadeId, data)) throw new EstoqueError("MES_FECHADO", "período financeiro fechado");
    const quantidadeBaseAjuste = new Prisma.Decimal(input.quantidade);
    const contagemInteira = exigeContagemInteira(produto);
    if (!quantidadeEstoqueRepresentavel(quantidadeBaseAjuste, { permiteNegativo: true })) throw new EstoqueError("VALIDACAO", mensagemQuantidadeEstoque, "quantidade");
    if (contagemInteira && !quantidadeBaseAjuste.isInteger()) throw new EstoqueError("VALIDACAO", "Informe uma quantidade inteira para o ajuste deste produto.", "quantidade");
    if (input.centroCustoId != null && !(await tx.centroCusto.findFirst({ where: { id: input.centroCustoId, ativo: true } }))) throw new EstoqueError("NAO_ENCONTRADO", "centro de custo não encontrado");
    const centroCustoId = resolverCentroSaida({ produtoCentroIds: produto.centrosCusto.map((cc) => cc.centroCustoId), contextoCentroId: input.centroCustoId });
    const distribuicao = await prepararPartidasTx(tx, { produtoId: produto.id, rastrearPartidas: produto.rastrearPartidas,
      propriedadeId, tipo: "AJUSTE", quantidade: quantidadeBaseAjuste, partidas: input.partidas, contagemInteira, data, usuarioId });
    const negativo = input.quantidade < 0;
    if (negativo && !(await produtoTemEstoque(tx, produto.id, propriedadeId))) {
      const local = (await modoEstoque(tx)) === "UNICO" ? "na fazenda" : "neste sítio";
      throw new EstoqueError("VALIDACAO", `Este produto não tem estoque ${local}. Registre uma compra ou um inventário primeiro.`);
    }
    const plano = negativo ? await planejarSaidaTx(tx, { produtoId: produto.id, propriedadeId, quantidade: quantidadeBaseAjuste.abs(), data, partidas: distribuicao.map(p => ({ ...p, quantidade: p.quantidade.abs() })) }) : null;
    let planoEntrada: import("./valorizacao.js").PlanoSaida | undefined;
    let valorTotal: Prisma.Decimal;
    if (plano) valorTotal = plano.valorTotal.negated();
    else {
      const bases = await saldosBasesTx(tx, produto.id, propriedadeId, data);
      const documentado = valorInformado(produto, quantidadeBaseAjuste, input);
      const basesAplicaveis = produto.rastrearPartidas ? bases.filter(b => distribuicao.some(p => p.partidaId === b.partidaId)) : bases;
      const quantidadeBase = basesAplicaveis.reduce((q,b) => q.plus(b.quantidade), new Prisma.Decimal(0));
      if (!quantidadeBase.gt(0)) {
        if (documentado == null) throw new ValorizacaoError("SEM_LASTRO", "Registre uma entrada com valor documentado ou regularize a valorização na ficha do produto.");
        if (!input.referenciaValor || !input.evidenciaValor) throw new ValorizacaoError("VALIDACAO", "Inventário inicial exige referência e evidência explícitas do valor");
        valorTotal = documentado;
      } else if (produto.rastrearPartidas) {
        valorTotal = new Prisma.Decimal(0);
        const parcelasEntrada: import("./valorizacao.calc.js").ParcelaSaida[] = [];
        for (const p of distribuicao) {
          const b = bases.find(b => b.partidaId === p.partidaId);
          if (!b?.quantidade.gt(0)) throw new ValorizacaoError("SEM_LASTRO", "Separe os lotes que já têm valor e registre uma entrada documentada para os demais.");
          const valorGrupo = b.valor.mul(p.quantidade).div(b.quantidade).toDecimalPlaces(2);
          valorTotal = valorTotal.plus(valorGrupo);
          parcelasEntrada.push({ baseId: b.id, quantidade: p.quantidade, valorTotal: valorGrupo });
        }
        planoEntrada = { metodo: "MEDIA_SALDO_V1", parcelas: parcelasEntrada, valorTotal, custoUnitario: valorTotal.div(input.quantidade).toDecimalPlaces(4) };
      } else valorTotal = bases.reduce((v,b) => v.plus(b.valor), new Prisma.Decimal(0)).mul(input.quantidade).div(quantidadeBase).toDecimalPlaces(2);
      if (quantidadeBase.gt(0) && documentado != null && !valorTotal.eq(documentado)) throw new ValorizacaoError("VALIDACAO", "O ajuste conserva o valor da base existente; o custo informado é diferente");
    }
    const custo = valorTotal.div(quantidadeBaseAjuste).toDecimalPlaces(4);
    if (!valorEstoqueRepresentavel(valorTotal.abs()) || !custoEstoqueRepresentavel(custo)) {
      throw new EstoqueError("VALIDACAO", "O valor do ajuste excede o limite do estoque.", "custoUnitario");
    }
    const operacao = await tx.operacao.create({ data: {
      tipo: "AJUSTE_ESTOQUE", status: "CONFIRMADA", data, descricao: input.observacao,
      valorTotal: valorTotal.abs(), propriedadeId, criadoPorId: usuarioId ?? null,
      itens: { create: { ordem: 1, produtoId: produto.id, descricao: `Ajuste: ${produto.nome}`, quantidade: new Prisma.Decimal(input.quantidade).abs(), unidade: rotuloUnidade(produto.unidade), valorUnitario: custo, valorTotal: valorTotal.abs(), estocavel: true,
        ...(distribuicao.length ? { partidasSnapshot: distribuicao.map((p) => ({ partidaId: p.partidaId, codigo: p.codigo, validade: p.validade?.toISOString().slice(0, 10) ?? null, quantidade: p.quantidade.toString() })) } : {}) } },
    }, include: { itens: true } });
    const m = await tx.movimentoEstoque.create({
      data: {
        produtoId: input.produtoId,
        tipo: input.tipo,
        origem: "AJUSTE_INVENTARIO",
        data,
        quantidade: input.quantidade,
        custoUnitario: custo,
        valorTotal,
        ...(input.referenciaValor && input.evidenciaValor ? { evidenciaValor: { referencia: input.referenciaValor, evidencia: input.evidenciaValor, usuarioId: usuarioId ?? null, valorTotal: valorTotal.toFixed(2), ...(input.custoEmbalagem ? { custoEmbalagem: input.custoEmbalagem } : {}) } } : {}),
        operacaoId: operacao.id,
        itemOperacaoId: operacao.itens[0]?.id,
        propriedadeId,
        centroCustoId,
        observacao: input.observacao,
        criadoPorId: usuarioId ?? null,
        ...(distribuicao.length ? { alocacaoPartidaEstoques: { create: distribuicao.map((p) => ({ partidaId: p.partidaId, quantidade: p.quantidade })) } } : {}),
      },
    });

    if (plano) await registrarSaidaValorizadaTx(tx, m.id, plano);
    else await registrarEntradaValorizadaTx(tx, m, distribuicao, planoEntrada);
    return { id: m.id, operacaoId: operacao.id, valorTotal: valorTotal.toNumber(), custoUnitario: custo.toNumber() };
}

function conferirContagem(
  produto: ProdutoEmbalagem,
  input: z.infer<typeof ajusteContagemSchema>,
) {
  const quantidade = new Prisma.Decimal(input.quantidadeContada!);
  const embalagem = input.contagemEmbalagem;
  if (embalagem) {
    const fatorAtual = conferirFator(produto, embalagem, "contagemEmbalagem");
    const digitada = new Prisma.Decimal(embalagem.quantidade);
    if (!digitada.isInteger() || digitada.lt(0) || !digitada.mul(fatorAtual).eq(quantidade)) {
      throw new EstoqueError("VALIDACAO", "Confira a contagem em embalagens e a quantidade correspondente na unidade de estoque.", "contagemEmbalagem");
    }
  }
  if (!quantidadeEstoqueRepresentavel(quantidade, { permiteZero: true })) {
    throw new EstoqueError("VALIDACAO", mensagemQuantidadeEstoque, "quantidadeContada");
  }
  if (exigeContagemInteira(produto) && !quantidade.isInteger()) {
    throw new EstoqueError("VALIDACAO", "Informe uma quantidade inteira na contagem deste produto.", "quantidadeContada");
  }
  return quantidade;
}

async function saldoAjusteTx(tx: Prisma.TransactionClient, produtoId: string, propriedadeId: number, data: Date) {
  const movimentos = await tx.movimentoEstoque.findMany({ where: { produtoId, status: statusSaldoEstoque, data: { lte: data }, ...(await filtroMovimentoEstoque(tx, propriedadeId)) }, select: { tipo: true, quantidade: true } });
  return movimentos.reduce((total, m) => m.tipo === "SAIDA" ? total.minus(m.quantidade) : total.plus(m.quantidade), new Prisma.Decimal(0));
}

/**
 * Prévia da conferência rápida, sem gravar nada: saldo novo e o valor que o ajuste moverá,
 * pelas mesmas bases que `registrarMovimentoTx` usa. A média do conjunto é apenas
 * uma estimativa enquanto não há lote escolhido. Lote sem base exige valor documentado.
 */
export async function previaAjuste(input: z.infer<typeof previaAjusteSchema> & { propriedadeId: number }) {
  const data = resolverDataFisica(input.data);
  if (!data) throw new EstoqueError("VALIDACAO", "Informe uma data válida até hoje.", "data");
  return prisma.$transaction(async tx => {
    const produto = await tx.produto.findFirst({ where: { id: input.produtoId, ativo: true }, select: {
      id: true, rastrearPartidas: true, unidade: true, unidadePrincipal: true, unidadeContagem: true, controlePorCaixa: true,
      servico: true, apresentacao: true, conteudoEmbalagem: true, unidadeConteudoEmbalagem: true, rotuloEmbalagem: true,
      produtoCatalogo: input.custoEmbalagem || input.medidaEmbalagem ? { select: selecionarEmbalagemCatalogo } : false,
    } });
    if (!produto) throw new EstoqueError("NAO_ENCONTRADO", "Produto ativo não encontrado");
    const saldo = await saldoAjusteTx(tx, produto.id, input.propriedadeId, data);
    const delta = input.diferenca != null ? new Prisma.Decimal(input.diferenca) : new Prisma.Decimal(input.quantidadeContada!).minus(saldo);
    const resposta = { saldoAnterior: saldo.toNumber(), saldoNovo: saldo.plus(delta).toNumber(), diferenca: delta.toNumber(),
      saldoMudou: !saldo.eq(input.saldoEsperado), semBase: false, estimado: produto.rastrearPartidas,
      valorTotal: null as number | null, custoUnitario: null as number | null, impedimento: null as string | null };
    if (delta.isZero()) return { ...resposta, valorTotal: 0 };
    if (saldo.plus(delta).isNegative()) return { ...resposta, impedimento: `A retirada passa do saldo: há ${saldo.toNumber().toLocaleString("pt-BR")} no estoque.` };
    try {
      if (input.medidaEmbalagem) conferirFator(produto, input.medidaEmbalagem, "medidaEmbalagem");
      let valor: Prisma.Decimal;
      const escolha = input.partidas?.[0];
      let loteId: string | undefined;
      if (escolha) {
        if (!produto.rastrearPartidas) throw new EstoqueError("VALIDACAO", "Este Produto não controla lotes");
        conferirQuantidadesPartidas([escolha], delta, { negativo: delta.isNegative() });
        if (delta.isNegative() && !escolha.partidaId) throw new EstoqueError("VALIDACAO", "Selecione um lote existente para a saída");
        loteId = escolha.partidaId
          ? (await resolverLotePrincipalTx(tx, escolha.partidaId, produto.id)).id
          : (await buscarGrupoValidadeTx(tx, produto.id, escolha)).existente?.id;
        resposta.estimado = false;
      }
      if (delta.isNegative() && (!produto.rastrearPartidas || loteId)) {
        const partidas = loteId ? [{ partidaId: loteId, quantidade: delta.abs() }] : [];
        valor = (await planejarSaidaTx(tx, { produtoId: produto.id, propriedadeId: input.propriedadeId, quantidade: delta.abs(), data, partidas })).valorTotal.negated();
      } else {
        const saldos = await saldosBasesTx(tx, produto.id, input.propriedadeId, data);
        const bases = escolha ? saldos.filter(b => loteId && b.partidaId === loteId) : saldos;
        const quantidadeBase = bases.reduce((q, b) => q.plus(b.quantidade), new Prisma.Decimal(0));
        if (!quantidadeBase.gt(0)) {
          if (delta.isNegative()) return { ...resposta, impedimento: "Este produto não tem valor registrado para dar saída." };
          const documentado = valorInformado(produto, delta, input);
          if (documentado == null) return { ...resposta, semBase: true };
          return { ...resposta, semBase: true, estimado: false, valorTotal: documentado.toNumber(),
            custoUnitario: input.custoUnitario ?? documentado.div(delta).toDecimalPlaces(4).toNumber() };
        }
        valor = bases.reduce((v, b) => v.plus(b.valor), new Prisma.Decimal(0)).mul(delta).div(quantidadeBase).toDecimalPlaces(2);
      }
      return { ...resposta, valorTotal: valor.toNumber(), custoUnitario: valor.div(delta).toDecimalPlaces(4).toNumber() };
    } catch (erro) {
      if (erro instanceof ValorizacaoError || erro instanceof EstoqueError) return { ...resposta, impedimento: erro.message };
      throw erro;
    }
  });
}

type ReciboContagem = Awaited<ReturnType<typeof registrarMovimentoTx>> & {
  saldoAnterior: number; quantidadeContada: number; diferenca: number;
};

export async function ajustarContagem(input: z.infer<typeof ajusteContagemSchema> & { usuarioId?: number | null }) {
  const data = resolverDataFisica(input.data);
  if (!data) throw new EstoqueError("VALIDACAO", "Informe uma data válida até hoje.", "data");
  const propriedadeId = input.propriedadeId ?? await escopoPadraoLeitura();
  if (propriedadeId == null) throw new EstoqueError("VALIDACAO", "Selecione uma fazenda para ajustar o estoque.");
  try {
    return await transacaoValidada(async tx => {
      const confirmacao = await reservarConfirmacaoTx(tx, "AJUSTE_CONTAGEM", { ...input, propriedadeId },
        () => new EstoqueError("CONFLITO", "Chave de reenvio usada com outros dados. Confira o ajuste antes de confirmar novamente."));
      if (confirmacao?.anterior) {
        // O saldo pode ter mudado desde a gravação. Devolva o efeito do ajuste original.
        return (confirmacao.anterior.estadoPosterior as { recibo: ReciboContagem }).recibo;
      }
      await travarValorizacaoTx(tx, [input.produtoId]);
      const produto = await tx.produto.findFirst({ where: { id: input.produtoId, ativo: true }, include: {
        produtoCatalogo: { select: selecionarEmbalagemCatalogo },
      } });
      if (!produto) throw new EstoqueError("NAO_ENCONTRADO", "Produto ativo não encontrado");
      if (input.medidaEmbalagem) conferirFator(produto, input.medidaEmbalagem, "medidaEmbalagem");
      const saldo = await saldoAjusteTx(tx, input.produtoId, propriedadeId, data);
      const contada = input.diferenca != null ? saldo.plus(input.diferenca) : conferirContagem(produto, input);
      if (contada.isNegative()) throw new EstoqueError("VALIDACAO", `A retirada passa do saldo: há ${saldo.toNumber().toLocaleString("pt-BR")} no estoque.`, "diferenca");
      if (!saldo.eq(input.saldoEsperado)) throw new EstoqueError("CONFLITO", "O estoque mudou desde a consulta. Atualize o saldo e confira a diferença antes de confirmar.", "saldoEsperado");
      const delta = contada.minus(saldo);
      if (delta.isZero()) throw new EstoqueError("VALIDACAO", "A quantidade contada já corresponde ao estoque. Nenhum ajuste é necessário.");
      if (!quantidadeEstoqueRepresentavel(delta, { permiteNegativo: true })) throw new EstoqueError("VALIDACAO", "A diferença excede o limite permitido para um ajuste.", "quantidadeContada");
      const resultado = await registrarMovimentoTx(tx, { produtoId: input.produtoId, tipo: "AJUSTE", quantidade: delta.toNumber(), data, observacao: input.observacao, centroCustoId: input.centroCustoId, partidas: input.partidas,
        custoUnitario: input.custoUnitario, custoEmbalagem: input.custoEmbalagem, referenciaValor: input.referenciaValor, evidenciaValor: input.evidenciaValor }, propriedadeId, input.usuarioId);
      const recibo = { ...resultado, saldoAnterior: saldo.toNumber(), quantidadeContada: contada.toNumber(), diferenca: delta.toNumber() };
      await auditar(tx, { entidade: "Operacao", entidadeId: resultado.operacaoId, acao: "AJUSTE_CONTAGEM", usuarioId: input.usuarioId, motivo: input.observacao,
        antes: { produtoId: produto.id, propriedadeId, quantidade: saldo.toNumber() },
        depois: { quantidade: contada.toNumber(), diferenca: delta.toNumber(), movimentoId: resultado.id, valorTotal: resultado.valorTotal,
          ...(confirmacao ? { ...confirmacao.identidade, recibo } : {}),
          ...(input.medidaEmbalagem ? { medidaEmbalagem: input.medidaEmbalagem } : {}),
          ...(input.custoEmbalagem ? { custoEmbalagem: input.custoEmbalagem } : {}),
          ...(input.contagemEmbalagem ? { contagemEmbalagem: input.contagemEmbalagem } : {}) } });
      return recibo;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error) {
    if (conflitoTransacaoValidada(error)) throw new EstoqueError("CONFLITO", "O estoque mudou durante a confirmação. Atualize o saldo e tente novamente.");
    throw error;
  }
}

/**
 * Estorna um movimento de estoque dentro de uma transação já aberta: cria o
 * movimento inverso (reversaoDeId) copiando centro/propriedade/operação e marca
 * o original como REVERTIDO. A validação da origem cabe ao domínio que chama.
 */
export async function estornarMovimentoTx(
  tx: Prisma.TransactionClient,
  movimentoId: string,
  opts: { usuarioId?: number | null; observacao?: string; data?: Date; propriedadeId?: number | null; estornoDeRetirada?: boolean } = {},
) {
  const data = opts.data && !Number.isFinite(opts.data.valueOf()) ? null : resolverDataFisica(opts.data ? iso(opts.data) : undefined);
  if (!data) throw new EstoqueError("VALIDACAO", "Informe uma data válida até hoje.", "data");
  const filtroPropriedade = opts.propriedadeId != null ? { propriedadeId: opts.propriedadeId } : {};
  const referencia = await tx.movimentoEstoque.findFirst({ where: { id: movimentoId, ...filtroPropriedade }, select: { operacaoId: true, produtoId: true } });
  if (!referencia) throw new EstoqueError("NAO_ENCONTRADO", "movimento não encontrado");

  await travarValorizacaoTx(tx, [referencia.produtoId]);
  // Usa o mesmo lock do cancelamento financeiro. Depois de obtê-lo, relê o
  // movimento para decidir com o estado que venceu a corrida.
  if (referencia.operacaoId != null) {
    await tx.$queryRaw`SELECT "id" FROM "Operacao" WHERE "id" = ${referencia.operacaoId} FOR NO KEY UPDATE`;
  } else {
    await tx.$queryRaw`SELECT "id" FROM "MovimentoEstoque" WHERE "id" = ${movimentoId} FOR NO KEY UPDATE`;
  }
  const mov = await tx.movimentoEstoque.findFirst({ where: { id: movimentoId, ...filtroPropriedade }, include: { revertidoPor: true, alocacaoPartidaEstoques: true } });
  if (!mov) throw new EstoqueError("NAO_ENCONTRADO", "movimento não encontrado");
  if (ambienteNutricao.NUTRICAO_MENSAL_ENABLED && await tx.movimentoConsumoDiario.findUnique({where:{movimentoId}})) throw new EstoqueError("CONFLITO", "Corrija este consumo pelo fechamento mensal da Nutrição");
  const alocacoes = mov.alocacaoPartidaEstoques ?? [];
  if (mov.revertidoPor || mov.status === "REVERTIDO") throw new EstoqueError("ORIGEM_AUTOMATICA", "movimento já estornado");
  if (mov.reversaoDeId != null) throw new EstoqueError("ORIGEM_AUTOMATICA", "um movimento de estorno não pode ser estornado novamente");

  if (mov.origem === "RECLASSIFICACAO_EMBALAGEM") {
    throw new EstoqueError("ORIGEM_AUTOMATICA", "Corrija a reclassificação de embalagem em conjunto, com a saída e a entrada correspondentes.");
  }
  await exigirEstornoForaDoPredecessorTx(tx, mov.produtoId);

  if (mov.origem === "RETIRADA_LEITE") {
    throw new EstoqueError("ORIGEM_AUTOMATICA", "Retirada de leite não permite estorno genérico. Correção comercial não devolve litros ao estoque.");
  }
  if (mov.origem === "RETIRADA_CAIXA" && !opts.estornoDeRetirada) {
    throw new EstoqueError("ORIGEM_AUTOMATICA", "Estorne a retirada no histórico do produto.");
  }

  if (mov.origem === "NUTRICAO" && mov.metodoValorizacao === "LEITE_FIFO_V1") {
    const fornecimento = await tx.movimentoFornecimentoNutricionalLeite.findUnique({ where: { movimentoId: mov.id }, select: { id: true } });
    if (fornecimento) throw new EstoqueError("ORIGEM_AUTOMATICA", "Este leite pertence a um fechamento de Nutrição. Estorne o fechamento para preservar suas origens e atribuições aos animais.");
  }

  if (mov.origem === "REPRODUCAO") {
    const tentativa = await tx.tentativaReprodutiva.findFirst({ where: { movimentoEstoqueId: mov.id, status: "VALIDO" }, select: { id: true } });
    if (tentativa) throw new EstoqueError("CONFLITO", "Este consumo pertence a uma tentativa reprodutiva válida. Anule a tentativa no fluxo de reprodução antes de estornar o consumo.");
  }
  const pid = mov.propriedadeId ?? await propriedadePrincipalId(tx);
  if (mov.tipo === "ENTRADA" || (mov.tipo === "AJUSTE" && mov.quantidade.gt(0))) {
    await conferirSaldoEstornoPartidasTx(tx, alocacoes, pid);
  }
  if (await mesFechado(tx, pid, data)) throw new EstoqueError("MES_FECHADO", "período financeiro fechado");
  const inverso = await tx.movimentoEstoque.create({ data: {
    produtoId: mov.produtoId,
    tipo: mov.tipo === "ENTRADA" ? "SAIDA" : mov.tipo === "SAIDA" ? "ENTRADA" : "AJUSTE",
    origem: "AJUSTE_INVENTARIO", data,
    quantidade: mov.tipo === "AJUSTE" ? mov.quantidade.negated() : mov.quantidade,
    custoUnitario: mov.custoUnitario, valorTotal: mov.tipo === "AJUSTE" ? mov.valorTotal?.negated() ?? null : mov.valorTotal,
    propriedadeId: pid, operacaoId: mov.operacaoId, reversaoDeId: mov.id, centroCustoId: mov.centroCustoId,
    observacao: opts.observacao ?? `Estorno do movimento #${mov.seq}`,
    criadoPorId: opts.usuarioId ?? null,
    ...(alocacoes.length ? { alocacaoPartidaEstoques: { create: alocacoes.map((a) => ({ partidaId: a.partidaId, quantidade: mov.tipo === "AJUSTE" ? a.quantidade.negated() : a.quantidade })) } } : {}),
  } });
  await registrarInversoValorizadoTx(tx, mov.id, inverso.id);
  await tx.movimentoEstoque.update({ where: { id: movimentoId }, data: { status: "REVERTIDO" } });
  await auditar(tx, { entidade: "MovimentoEstoque", entidadeId: mov.id, acao: "ESTORNO_MOVIMENTO", usuarioId: opts.usuarioId, motivo: opts.observacao,
    antes: { produtoId: mov.produtoId, tipo: mov.tipo, origem: mov.origem, quantidade: mov.quantidade.toNumber(), operacaoId: mov.operacaoId, centroCustoId: mov.centroCustoId },
    depois: { status: "REVERTIDO", movimentoInversoId: inverso.id } });
  return { original: mov, inverso };
}

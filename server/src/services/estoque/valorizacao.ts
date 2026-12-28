import crypto from "node:crypto";
import { Prisma, type MovimentoEstoque, type OrigemMovimentoEstoque } from "@prisma/client";
import { prisma } from "../../db.js";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { propriedadePrincipalId } from "../propriedade.js";
import { auditar, exigirPeriodoAberto } from "../financeiro/regras.js";
import { transacaoEstoque } from "./transacao.js";
import { travarConfiguracaoEstoqueTx } from "./configuracao.js";
import { filtroBaseEstoque, filtroMovimentoEstoque, filtroMovimentoPorSitioFato } from "./escopo.js";
import { custoEstoqueRepresentavel, mensagemQuantidadeEstoque, quantidadeEstoqueRepresentavel, resolverDataFisica, valorEstoqueRepresentavel } from "./validacoes.js";
import { repartirValor, valorizarSaida, ValorizacaoError, type MetodoValorizacao, type ParcelaSaida } from "./valorizacao.calc.js";

export { ValorizacaoError } from "./valorizacao.calc.js";
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const dia = (d: Date) => d.toISOString().slice(0, 10);
const estadosSaldo = { in: ["CONFIRMADO", "REVERTIDO"] as ("CONFIRMADO" | "REVERTIDO")[] };
type Db = Prisma.TransactionClient;
const conflitoValorizacaoLeite = () => new ValorizacaoError("CONFLITO", "Este produto tem origens de produção de leite. Use o fluxo de leite no sítio da origem para apurar valor, retirar ou descartar.");
export type DistribuicaoValor = { partidaId: string; quantidade: Prisma.Decimal.Value };
export type PlanoSaida = { metodo: MetodoValorizacao; parcelas: ParcelaSaida[]; valorTotal: Prisma.Decimal; custoUnitario: Prisma.Decimal };

/** Trava comum a TODOS os gravadores antes de consultar bases ou saldo. */
export async function travarValorizacaoTx(tx: Db, produtoIds: string[]) {
  const chaves = [...new Set(produtoIds)].map(id => `valorizacao-estoque:${id}`);
  if (!chaves.length) return;
  await travarConfiguracaoEstoqueTx(tx);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(h) FROM (SELECT DISTINCT hashtext(k) AS h FROM unnest(${chaves}::text[]) AS k) chaves ORDER BY h`;
}
async function metodoProduto(tx: Db, produtoId: string): Promise<MetodoValorizacao> {
  const produto = await tx.produto.findUniqueOrThrow({ where: { id: produtoId }, select: { rastrearPartidas: true } });
  return produto.rastrearPartidas ? "MEDIA_SALDO_V1" : "FIFO_AQUISICAO_V1";
}
async function grupos(tx: Db, distribuicao: DistribuicaoValor[]) {
  const resultado = new Map<string, Prisma.Decimal>();
  for (const item of distribuicao) {
    const partida = await tx.partidaProduto.findUniqueOrThrow({ where: { id: item.partidaId } });
    const id = partida.lotePrincipalId ?? partida.id;
    resultado.set(id, (resultado.get(id) ?? D(0)).plus(item.quantidade));
  }
  return [...resultado].map(([partidaId, quantidade]) => ({ partidaId, quantidade }));
}
export async function saldosBasesTx(tx: Db, produtoId: string, propriedadeId: number, data?: Date) {
  return consultarBasesTx(tx, produtoId, propriedadeId, await metodoProduto(tx, produtoId), data);
}
async function consultarBasesTx(tx: Db, produtoId: string, propriedadeId: number, metodo: MetodoValorizacao, data?: Date) {
  const bases = await tx.baseValorizacaoEstoque.findMany({ where: { produtoId, ...await filtroBaseEstoque(tx, propriedadeId), metodo, ...(data ? { disponivelDesde: { lte: data }, OR: [{ corteAbertura: null }, { corteAbertura: { lte: data } }] } : {}) },
    include: { parcelas: { orderBy: [{ ordem: "asc" }, { id: "asc" }], ...(data ? { where: { movimentoEstoque: { data: { lte: data } } } } : {}) } }, orderBy: [{ disponivelDesde: "asc" }, { ordem: "asc" }, { id: "asc" }] });
  return bases.map(b => ({ ...b, quantidade: b.parcelas.reduce((s, p) => s.plus(p.quantidade), b.quantidadeAbertura),
    valor: b.parcelas.reduce((s, p) => s.plus(p.valorTotal), b.valorAbertura) }));
}
const camposSaldoFisico = {
  tipo: true, quantidade: true, metodoValorizacao: true,
  alocacaoPartidaEstoques: {
    select: { partidaId: true, quantidade: true, partida: { select: { lotePrincipalId: true } } },
  },
} as const;
type MovimentoFisico = Prisma.MovimentoEstoqueGetPayload<{ select: typeof camposSaldoFisico }>;

/** O saldo do produto vem dos movimentos. Cada lote soma só suas alocações,
 * incluindo as de lotes agrupados na mesma raiz e as reversões já gravadas. */
function resumirFisico(movimentos: MovimentoFisico[]) {
  let total = D(0);
  const porLote = new Map<string, Prisma.Decimal>();
  for (const movimento of movimentos) {
    const saida = movimento.tipo === "SAIDA";
    total = saida ? total.minus(movimento.quantidade) : total.plus(movimento.quantidade);
    for (const alocacao of movimento.alocacaoPartidaEstoques) {
      const id = alocacao.partida.lotePrincipalId ?? alocacao.partidaId;
      const saldo = porLote.get(id) ?? D(0);
      porLote.set(id, saida ? saldo.minus(alocacao.quantidade) : saldo.plus(alocacao.quantidade));
    }
  }
  return { total, porLote, quantidade: (id: string | null) => id == null ? total : porLote.get(id) ?? D(0) };
}

async function saldosFisicosTx(tx: Db, produtoId: string, propriedadeId: number, opcoes: {
  excluirMovimentoId?: string; data?: Date; validarValorizacaoComum?: true;
} = {}) {
  const { excluirMovimentoId, data, validarValorizacaoComum } = opcoes;
  const escopo = await filtroMovimentoEstoque(tx, propriedadeId);
  const movimentos = await tx.movimentoEstoque.findMany({
    where: { produtoId, status: estadosSaldo, ...escopo, ...(data ? { data: { lte: data } } : {}), ...(excluirMovimentoId ? { id: { not: excluirMovimentoId } } : {}) },
    select: camposSaldoFisico,
  });
  if (validarValorizacaoComum && escopo.estoqueUnico === true && movimentos.some(m => m.metodoValorizacao === "LEITE_FIFO_V1"))
    throw conflitoValorizacaoLeite();
  return resumirFisico(movimentos);
}

/** Cobertura física e valorizada no mesmo corte, incluindo grupos sem base. */
export async function coberturaSaldoTx(tx: Db, produtoId: string, propriedadeId: number, data: Date) {
  const metodo = await metodoProduto(tx, produtoId);
  const bases = await consultarBasesTx(tx, produtoId, propriedadeId, metodo, data);
  const saldos = await saldosFisicosTx(tx, produtoId, propriedadeId, { data });
  const valorizado = bases.reduce((s, b) => s.plus(b.quantidade), D(0));
  let completa = saldos.total.eq(valorizado);
  if (metodo === "MEDIA_SALDO_V1") {
    const porLote = new Map<string, Prisma.Decimal>();
    for (const base of bases) {
      if (base.partidaId == null) { completa = false; continue; }
      porLote.set(base.partidaId, (porLote.get(base.partidaId) ?? D(0)).plus(base.quantidade));
    }
    for (const id of new Set([...porLote.keys(), ...saldos.porLote.keys()])) {
      const fisico = saldos.quantidade(id);
      if (fisico.lt(0) || !fisico.eq(porLote.get(id) ?? 0)) completa = false;
    }
  }
  return { fisico: saldos.total, completa, quantidade: valorizado, valor: bases.reduce((s, b) => s.plus(b.valor), D(0)) };
}
async function conferirLastroTx(tx: Db, produtoId: string, propriedadeId: number, excluirMovimentoId?: string, data?: Date) {
  const saldos = await saldosFisicosTx(tx, produtoId, propriedadeId, { excluirMovimentoId, validarValorizacaoComum: true, data });
  const metodo = await metodoProduto(tx, produtoId);
  const bases = await consultarBasesTx(tx, produtoId, propriedadeId, metodo, data);
  if (!saldos.total.eq(bases.reduce((s, b) => s.plus(b.quantidade), D(0))))
    throw new ValorizacaoError("SEM_LASTRO", "O saldo físico ainda não tem abertura de valor documentada. Confira a valorização na ficha do produto.");
  if (metodo === "MEDIA_SALDO_V1") {
    for (const base of bases) if (!base.quantidade.eq(saldos.quantidade(base.partidaId)))
      throw new ValorizacaoError("SEM_LASTRO", "O saldo do grupo diverge da base de valor; regularize a abertura documentada");
  }
  return { bases, metodo };
}
type OpcoesCronologia = { porSitioFato?: true; ignorarAquisicoesFuturasApos?: Date };
const origensEntradaIndependente: OrigemMovimentoEstoque[] = ["COMPRA", "INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"];
const origensSaidaOperacional: OrigemMovimentoEstoque[] = ["AJUSTE_INVENTARIO", "CONSUMO_DIRETO", "DEVOLUCAO", "PERDA", "RETIRADA_CAIXA", "TRANSFERENCIA", "SANIDADE", "APLICACAO", "NUTRICAO", "REPRODUCAO"];
const origensAquisicao: Prisma.MovimentoEstoqueWhereInput = {
  tipo: "ENTRADA", origem: { in: origensEntradaIndependente },
  reversaoDeId: null, metodoValorizacao: { in: ["FIFO_AQUISICAO_V1", "MEDIA_SALDO_V1"] },
};

export async function previaRetroatividadeTx(tx: Db, produtoId: string, propriedadeId: number, data: Date, excluirMovimentoId?: string, opcoes?: OpcoesCronologia) {
  const sitioFato = opcoes?.porSitioFato === true;
  const escopo = sitioFato ? await filtroMovimentoPorSitioFato(tx, propriedadeId) : await filtroMovimentoEstoque(tx, propriedadeId);
  const hoje = opcoes?.ignorarAquisicoesFuturasApos;
  // A aquisição futura adiciona quantidade e valor próprios. Os demais fatos
  // podem depender do saldo anterior e continuam impedindo a retroatividade.
  const futuroIndependente: Prisma.MovimentoEstoqueWhereInput = { data: { gt: hoje }, OR: [
    origensAquisicao,
    { tipo: "SAIDA", origem: "AJUSTE_INVENTARIO", reversaoDe: { is: { ...origensAquisicao, status: "REVERTIDO", data: { gt: hoje } } } },
  ] };
  const posteriores = await tx.movimentoEstoque.findMany({ where: { produtoId, ...escopo, status: estadosSaldo,
    data: { gt: data }, ...(excluirMovimentoId ? { id: { not: excluirMovimentoId } } : {}), ...(hoje ? { NOT: futuroIndependente } : {}) },
    select: { id: true, seq: true, data: true, origem: true }, orderBy: { seq: "asc" }, take: 20 });
  const aberturasPosteriores = await tx.baseValorizacaoEstoque.count({ where: { produtoId, ...(sitioFato ? { propriedadeId } : await filtroBaseEstoque(tx, propriedadeId)), corteAbertura: { gt: data }, aberturaDocumentada: { not: Prisma.DbNull } } });
  return { permitido: posteriores.length === 0 && aberturasPosteriores === 0, posteriores, aberturasPosteriores,
    motivo: posteriores.length ? `Este produto já tem ${posteriores.length === 20 ? "20 ou mais movimentações" : posteriores.length === 1 ? "1 movimentação" : `${posteriores.length} movimentações`} depois desta data (a primeira em ${posteriores[0].data.toISOString().slice(0, 10).split("-").reverse().join("/")}). Um registro com data anterior mudaria o custo delas, e o sistema não recalcula o passado. Corrija com um ajuste de estoque na data de hoje.`
      : aberturasPosteriores ? "Este produto teve a valorização aberta depois desta data. Um registro com data anterior mudaria essa base de custo, e o sistema não recalcula o passado. Corrija com um ajuste de estoque na data de hoje." : null };
}
async function conferirCronologiaTx(tx: Db, produtoId: string, propriedadeId: number, data: Date, excluir?: string, opcoes?: OpcoesCronologia) {
  const previa = await previaRetroatividadeTx(tx, produtoId, propriedadeId, data, excluir, opcoes);
  if (!previa.permitido) throw new ValorizacaoError("CONFLITO", previa.motivo!);
}
export async function planejarSaidaTx(tx: Db, input: { produtoId: string; propriedadeId: number; data: Date; quantidade: Prisma.Decimal.Value; partidas?: DistribuicaoValor[]; hoje?: Date }): Promise<PlanoSaida> {
  if (!quantidadeEstoqueRepresentavel(D(input.quantidade))) throw new ValorizacaoError("VALIDACAO", mensagemQuantidadeEstoque);
  await travarValorizacaoTx(tx, [input.produtoId]);
  await exigirPeriodoAberto(tx, input.propriedadeId, input.data);
  const hoje = input.hoje ?? hojeFazendaDate();
  await conferirCronologiaTx(tx, input.produtoId, input.propriedadeId, input.data, undefined, { ignorarAquisicoesFuturasApos: hoje });
  const { bases, metodo } = await conferirLastroTx(tx, input.produtoId, input.propriedadeId, undefined, input.data);
  const parcelas: ParcelaSaida[] = [];
  const converter = (b: typeof bases[number]) => ({ id: b.id, quantidade: b.quantidade, valor: b.valor, estadoValor: "CONHECIDO" as const, data: dia(b.disponivelDesde), ordem: b.ordem });
  if (metodo === "MEDIA_SALDO_V1") {
    const distribuicao = await grupos(tx, input.partidas ?? []);
    if (!distribuicao.reduce((s, p) => s.plus(p.quantidade), D(0)).eq(input.quantidade)) throw new ValorizacaoError("VALIDACAO", "Informe os grupos da saída com a quantidade total");
    for (const p of distribuicao) {
      const base = bases.find(b => b.partidaId === p.partidaId);
      if (!base) throw new ValorizacaoError("SEM_LASTRO", "Grupo sem valor comprovado: registre a abertura documentada");
      parcelas.push(...valorizarSaida({ quantidade: p.quantidade, metodo, bases: [converter(base)], dataReferencia: dia(input.data) }).parcelas);
    }
  } else parcelas.push(...valorizarSaida({ quantidade: input.quantidade, metodo, bases: bases.map(converter), dataReferencia: dia(input.data) }).parcelas);
  const valorTotal = parcelas.reduce((s, p) => s.plus(p.valorTotal), D(0));
  const custoUnitario = valorTotal.div(input.quantidade).toDecimalPlaces(4);
  if (!valorEstoqueRepresentavel(valorTotal) || !custoEstoqueRepresentavel(custoUnitario)) {
    throw new ValorizacaoError("VALIDACAO", "A quantidade informada gera custo unitário ou valor total além do limite do estoque");
  }
  return { metodo, parcelas, valorTotal, custoUnitario };
}
export async function registrarSaidaValorizadaTx(tx: Db, movimentoId: string, plano: PlanoSaida) {
  await tx.movimentoEstoque.update({ where: { id: movimentoId }, data: { metodoValorizacao: plano.metodo } });
  await tx.parcelaValorizacaoEstoque.createMany({ data: plano.parcelas.map((p, ordem) => ({ movimentoEstoqueId: movimentoId, baseId: p.baseId, ordem, quantidade: p.quantidade.negated(), valorTotal: p.valorTotal.negated() })) });
}
export async function registrarEntradaValorizadaTx(tx: Db, movimento: MovimentoEstoque, distribuicao: DistribuicaoValor[], origemPlano?: PlanoSaida, hoje = hojeFazendaDate()) {
  if (movimento.valorTotal == null || movimento.custoUnitario == null)
    throw new ValorizacaoError("VALIDACAO", "Valor pendente é permitido somente pelo fluxo próprio de produção de leite");
  const propriedadeId = movimento.propriedadeId ?? await propriedadePrincipalId(tx);
  if (["INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"].includes(movimento.origem)) {
    const evidencia = movimento.evidenciaValor as { referencia?: unknown; evidencia?: unknown } | null;
    if (!evidencia || typeof evidencia.referencia !== "string" || evidencia.referencia.trim().length < 2 || typeof evidencia.evidencia !== "string" || evidencia.evidencia.trim().length < 5)
      throw new ValorizacaoError("VALIDACAO", "Entrada sem compra exige referência e evidência explícitas do valor, inclusive zero");
  }
  await travarValorizacaoTx(tx, [movimento.produtoId]);
  const entradaAtual = movimento.tipo === "ENTRADA" && origensEntradaIndependente.includes(movimento.origem) && dia(movimento.data) === dia(hoje);
  await conferirCronologiaTx(tx, movimento.produtoId, propriedadeId, movimento.data, movimento.id,
    entradaAtual ? { ignorarAquisicoesFuturasApos: hoje } : undefined);
  const { metodo } = await conferirLastroTx(tx, movimento.produtoId, propriedadeId, movimento.id, entradaAtual ? movimento.data : undefined);
  if (metodo === "FIFO_AQUISICAO_V1" && origemPlano) {
    if (!origemPlano.parcelas.reduce((q,p) => q.plus(p.quantidade),D(0)).eq(movimento.quantidade) || !origemPlano.valorTotal.eq(movimento.valorTotal)) throw new ValorizacaoError("CONFLITO", "Parcelas de aquisição não conciliam a transferência");
    for (const [ordem, parcela] of origemPlano.parcelas.entries()) {
      const base = await tx.baseValorizacaoEstoque.create({ data: { produtoId: movimento.produtoId, propriedadeId, metodo, origemMovimentoId: movimento.id, baseOrigemId: parcela.baseId, disponivelDesde: movimento.data } });
      await tx.parcelaValorizacaoEstoque.create({ data: { movimentoEstoqueId: movimento.id, baseId: base.id, ordem, quantidade: parcela.quantidade, valorTotal: parcela.valorTotal } });
    }
    await tx.movimentoEstoque.update({ where: { id: movimento.id }, data: { metodoValorizacao: metodo } });
    return;
  }
  const partes = metodo === "MEDIA_SALDO_V1" ? await grupos(tx, distribuicao) : [{ partidaId: null, quantidade: movimento.quantidade }];
  if (!partes.reduce((s, p) => s.plus(p.quantidade), D(0)).eq(movimento.quantidade)) throw new ValorizacaoError("VALIDACAO", "Grupos da entrada não fecham a quantidade");
  const valores = repartirValor(movimento.valorTotal, partes.map(p => p.quantidade));
  if (origemPlano && metodo === "MEDIA_SALDO_V1") {
    const origens = await tx.baseValorizacaoEstoque.findMany({ where: { id: { in: origemPlano.parcelas.map(p => p.baseId) } } });
    partes.forEach((p, i) => { valores[i] = origemPlano.parcelas.filter(o => origens.find(b => b.id === o.baseId)?.partidaId === p.partidaId).reduce((s, o) => s.plus(o.valorTotal), D(0)); });
    if (!valores.reduce((s, v) => s.plus(v), D(0)).eq(movimento.valorTotal)) throw new ValorizacaoError("CONFLITO", "Parcelas transferidas não fecham o valor recebido");
  }
  for (const [ordem, p] of partes.entries()) {
    let base = p.partidaId ? await tx.baseValorizacaoEstoque.findFirst({ where: { produtoId: movimento.produtoId, ...await filtroBaseEstoque(tx, propriedadeId), partidaId: p.partidaId, metodo } }) : null;
    if (base && base.disponivelDesde > movimento.data) {
      throw new ValorizacaoError("CONFLITO", "A base de valor deste lote começa em uma data posterior. Confira a data e o lote antes de registrar a entrada.");
    }
    if (!base) base = await tx.baseValorizacaoEstoque.create({ data: { produtoId: movimento.produtoId, propriedadeId, partidaId: p.partidaId,
      origemMovimentoId: movimento.id, metodo, disponivelDesde: movimento.data } });
    await tx.parcelaValorizacaoEstoque.create({ data: { movimentoEstoqueId: movimento.id, baseId: base.id, ordem, quantidade: p.quantidade, valorTotal: valores[ordem] } });
  }
  await tx.movimentoEstoque.update({ where: { id: movimento.id }, data: { metodoValorizacao: metodo } });
}
export async function registrarInversoValorizadoTx(tx: Db, originalId: string, inversoId: string, hoje = hojeFazendaDate()) {
  const original = await tx.movimentoEstoque.findUniqueOrThrow({ where: { id: originalId }, include: { parcelasValorizacao: { include: { base: true } } } });
  const propriedadeId = original.propriedadeId ?? await propriedadePrincipalId(tx);
  await travarValorizacaoTx(tx, [original.produtoId]);
  const futuro = original.data > hoje;
  const legado = original.metodoValorizacao === "LEGADO";
  const inverso = !legado || futuro ? await tx.movimentoEstoque.findUniqueOrThrow({ where: { id: inversoId } }) : null;
  if (futuro && inverso && dia(inverso.data) !== dia(original.data)) {
    throw new ValorizacaoError("CONFLITO", "O estorno de estoque futuro deve conservar a data física original");
  }
  if (legado) {
    if (await tx.baseValorizacaoEstoque.count({ where: { produtoId: original.produtoId, ...await filtroBaseEstoque(tx, propriedadeId) } }))
      throw new ValorizacaoError("CONFLITO", "Movimento legado já abrangido pela abertura: a correção exige regularização documentada");
    return;
  }
  if (original.metodoValorizacao !== await metodoProduto(tx, original.produtoId)) throw new ValorizacaoError("CONFLITO", "O rastreio mudou após este movimento; regularize a transição antes de estornar");
  const estornoSaidaAtual = inverso && dia(inverso.data) === dia(hoje)
    && original.tipo === "SAIDA" && origensSaidaOperacional.includes(original.origem);
  await conferirCronologiaTx(tx, original.produtoId, propriedadeId, inverso!.data, inversoId,
    futuro || estornoSaidaAtual ? { ignorarAquisicoesFuturasApos: hoje } : undefined);
  const entrada = original.tipo === "ENTRADA" || original.tipo === "AJUSTE" && original.quantidade.gt(0);
  if (entrada && await tx.parcelaValorizacaoEstoque.count({ where: { baseId: { in: original.parcelasValorizacao.map(p => p.baseId) }, quantidade: { lt: 0 }, movimentoEstoque: { seq: { gt: original.seq }, ...(futuro ? { data: { gte: original.data } } : {}), status: "CONFIRMADO", reversaoDeId: null } } }))
    throw new ValorizacaoError("CONFLITO", "A entrada tem consumidores posteriores; regularize antes de estornar");
  await tx.movimentoEstoque.update({ where: { id: inversoId }, data: { metodoValorizacao: original.metodoValorizacao } });
  await tx.parcelaValorizacaoEstoque.createMany({ data: original.parcelasValorizacao.map(p => ({ movimentoEstoqueId: inversoId, baseId: p.baseId, ordem: p.ordem, quantidade: p.quantidade.negated(), valorTotal: p.valorTotal.negated() })) });
}

export async function diagnosticarValorizacaoTx(tx: Db, produtoId: string, propriedadeId: number, data: Date) {
  const produto = await tx.produto.findUniqueOrThrow({ where: { id: produtoId }, select: { id: true, rastrearPartidas: true } });
  const escopo = await filtroMovimentoEstoque(tx, propriedadeId);
  if (escopo.estoqueUnico === true && await tx.movimentoEstoque.findFirst({
    where: { produtoId, estoqueUnico: true, metodoValorizacao: "LEITE_FIFO_V1", entradaProducaoLeite: { isNot: null } },
    select: { id: true },
  })) throw conflitoValorizacaoLeite();
  const movimentos = await tx.movimentoEstoque.findMany({ where: { produtoId, ...escopo, status: estadosSaldo, data: { lte: data } }, orderBy: { seq: "asc" },
    include: { alocacaoPartidaEstoques: { orderBy: [{ partidaId: "asc" }, { id: "asc" }], include: { partida: { select: { lotePrincipalId: true } } } } } });
  const metodo = produto.rastrearPartidas ? "MEDIA_SALDO_V1" : "FIFO_AQUISICAO_V1";
  const bases = await consultarBasesTx(tx, produtoId, propriedadeId, metodo, data);
  // Preserve a mesma sequência de movimentos do cálculo da revisão.
  const saldos = resumirFisico(movimentos);
  const ids = produto.rastrearPartidas ? [...saldos.porLote.keys()] : [];
  const partidas = ids.length ? await tx.partidaProduto.findMany({
    where: { id: { in: ids } }, select: { id: true, nome: true, codigo: true, validade: true },
  }) : [];
  const porId = new Map(partidas.map(partida => [partida.id, partida]));
  const gruposSaldo = (produto.rastrearPartidas ? ids : [null]).map(partidaId => {
    const partida = partidaId ? porId.get(partidaId) : null;
    const quantidade = saldos.quantidade(partidaId);
    const existentes = bases.filter(b => b.partidaId === partidaId);
    const quantidadeValorizada = existentes.reduce((s, b) => s.plus(b.quantidade), D(0));
    const conhecido = quantidade.eq(quantidadeValorizada);
    return { partidaId, grupoNome: partida?.nome ?? partida?.codigo ?? "Sem rastreio — aquisições", codigo: partida?.codigo ?? null, validade: partida?.validade ? dia(partida.validade) : null, quantidade: quantidade.toString(), quantidadeValorizada: quantidadeValorizada.toString(), estadoValor: conhecido ? "CONHECIDO" as const : "DESCONHECIDO" as const,
      valor: conhecido ? existentes.reduce((s, b) => s.plus(b.valor), D(0)).toFixed(2) : null, metodo };
  });
  const revisao = crypto.createHash("sha256").update(JSON.stringify({ produto, propriedadeId, data: dia(data), movimentos, bases })).digest("hex");
  return { produtoId, propriedadeId, data: dia(data), revisao, grupos: gruposSaldo, retroatividade: await previaRetroatividadeTx(tx, produtoId, propriedadeId, data),
    legado: "Consumidores anteriores conservam seus valores e método. Quantidade sem valor comprovado exige abertura documentada." };
}
export async function diagnosticarValorizacao(produtoId: string, propriedadeId: number, data: Date) {
  return prisma.$transaction(tx => diagnosticarValorizacaoTx(tx, produtoId, propriedadeId, data));
}
export async function abrirValorizacao(input: { chave: string; produtoId: string; propriedadeId: number; data: string; revisao: string; motivo: string; evidencia: string; bases: { partidaId?: string | null; quantidade: string; valor: string; disponivelDesde?: string; referencia: string }[] }, usuarioId: number | null) {
  const data = resolverDataFisica(input.data);
  return transacaoEstoque(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`abertura-valorizacao:${input.chave}`}))`;
    await travarValorizacaoTx(tx, [input.produtoId]);
    const hash = crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const anterior = await tx.auditoriaFinanceira.findFirst({ where: { entidade: "AberturaValorizacaoEstoque", entidadeId: input.chave } });
    if (anterior) {
      const estado = anterior.estadoPosterior as { hash: string };
      if (estado.hash !== hash || anterior.usuarioId !== usuarioId) throw new ValorizacaoError("CONFLITO", "Chave de abertura utilizada com outros dados");
      return { salvo: true, reenvio: true };
    }
    if (!data) throw new ValorizacaoError("VALIDACAO", "Informe uma data válida para a abertura, até hoje");
    await exigirPeriodoAberto(tx, input.propriedadeId, data);
    const previa = await diagnosticarValorizacaoTx(tx, input.produtoId, input.propriedadeId, data);
    if (previa.revisao !== input.revisao) throw new ValorizacaoError("CONFLITO", "O estoque mudou desde a prévia. Confira novamente a abertura.");
    if (!previa.retroatividade.permitido) throw new ValorizacaoError("CONFLITO", previa.retroatividade.motivo!);
    const metodo = await metodoProduto(tx, input.produtoId);
    const porGrupo = new Map<string | null, typeof input.bases>();
    for (const item of input.bases) {
      if (!quantidadeEstoqueRepresentavel(D(item.quantidade))) throw new ValorizacaoError("VALIDACAO", mensagemQuantidadeEstoque);
      if (!valorEstoqueRepresentavel(D(item.valor))) throw new ValorizacaoError("VALIDACAO", "O valor da abertura excede a faixa monetária permitida");
      const partidaId = item.partidaId ?? null;
      if ((metodo === "MEDIA_SALDO_V1") !== !!partidaId) throw new ValorizacaoError("VALIDACAO", "Grupo de abertura incompatível com o rastreio");
      if (partidaId && !await tx.partidaProduto.findFirst({ where: { id: partidaId, produtoId: input.produtoId, lotePrincipalId: null } })) throw new ValorizacaoError("VALIDACAO", "Selecione um grupo raiz deste produto");
      const itens = porGrupo.get(partidaId) ?? []; itens.push(item); porGrupo.set(partidaId, itens);
    }
    // A abertura exige o saldo atual sem corte de data, diferente do diagnóstico.
    const saldos = await saldosFisicosTx(tx, input.produtoId, input.propriedadeId);
    for (const [partidaId, itens] of porGrupo) {
      if (await tx.baseValorizacaoEstoque.count({ where: { produtoId: input.produtoId, ...await filtroBaseEstoque(tx, input.propriedadeId), metodo, partidaId } })) throw new ValorizacaoError("CONFLITO", "Grupo já tem abertura ou movimentos valorizados; não duplique o saldo");
      if (metodo === "MEDIA_SALDO_V1" && itens.length !== 1) throw new ValorizacaoError("VALIDACAO", "Informe uma abertura por grupo");
      const quantidade = itens.reduce((s, i) => s.plus(i.quantidade), D(0));
      if (!quantidade.gt(0) || !quantidade.eq(saldos.quantidade(partidaId))) throw new ValorizacaoError("VALIDACAO", "A abertura deve corresponder exatamente ao saldo físico do grupo");
      for (const item of [...itens].sort((a,b) => (a.disponivelDesde ?? input.data).localeCompare(b.disponivelDesde ?? input.data))) {
        const disponivel = resolverDataFisica(item.disponivelDesde ?? input.data, input.data);
        if (!disponivel) throw new ValorizacaoError("VALIDACAO", "Informe uma data de disponibilidade válida, até a data de abertura");
        await tx.baseValorizacaoEstoque.create({ data: { produtoId: input.produtoId, propriedadeId: input.propriedadeId, partidaId, metodo,
          disponivelDesde: disponivel, corteAbertura: data, quantidadeAbertura: item.quantidade, valorAbertura: item.valor,
          aberturaDocumentada: { chave: input.chave, corte: input.data, disponibilidadeOrigem: item.disponivelDesde ?? input.data, referencia: item.referencia, motivo: input.motivo, evidencia: input.evidencia, usuarioId, revisao: input.revisao } } });
      }
    }
    await auditar(tx, { entidade: "AberturaValorizacaoEstoque", entidadeId: input.chave, acao: "ABERTURA_DOCUMENTADA", usuarioId, motivo: input.motivo, antes: previa,
      depois: { hash, produtoId: input.produtoId, propriedadeId: input.propriedadeId, data: input.data, bases: input.bases, evidencia: input.evidencia } });
    return { salvo: true, reenvio: false };
  });
}

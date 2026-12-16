import { Prisma, type FolhaSalarial, type Operacao } from "@prisma/client";
import { prisma } from "../../db.js";
import { transacaoValidada } from "../../lib/transacao-validada.js";
import { lerConfiguracaoGastosTx, movimentosContaVisiveis, resolverVinculoFinanceiro } from "./configuracao-gastos.js";
import { exigirFolha } from "./folha.js";
import { atualizarSituacaoCompromissos, conferirAlocacoes, conferirDatasPagamentoFolha, dataFolha, diaFolha, mesFolha, porPaginaFolha, SaldoFolhaAlteradoError, somarValores, statusObrigacao, timeoutEscritaFolha, travarFinanceiroFolha, type EscopoFolha } from "./folha.regras.js";
import type { PagarFolha, PreviaFolha } from "./folha.schemas.js";
import { hashConfirmacao } from "./idempotencia.js";
import { criarTransacaoFinanceira, estornarTransacaoTx, PREFIXO_CANCELAMENTO_OPERACAO } from "./operacoes.js";
import { auditar, dinheiro, exigirPeriodoAberto, FinanceiroError, valoresCompromisso } from "./regras.js";
import { travarContasSaldo } from "./saldo-negativo.js";

const incluirLiquidacoes = { liquidacoes: { include: { transacao: { select: { status: true } } } } } as const;
const incluirPagamento = {
  folha: { select: { id: true, competencia: true } },
  debitos: {
    include: {
      transacao: {
        include: { movimentos: { ...movimentosContaVisiveis, include: { conta: { select: { id: true, nome: true } } } } },
      },
      liquidacoes: {
        include: { itemFolha: { select: { id: true, nome: true, vinculoId: true } } },
        orderBy: { compromisso: { seq: "asc" } },
      },
    },
    orderBy: [{ transacao: { data: "asc" } }, { transacao: { seq: "asc" } }],
  },
} as const satisfies Prisma.PagamentoFolhaSalarialInclude;

async function itensDaFolha(tx: Prisma.TransactionClient, folha: Pick<FolhaSalarial, "id" | "competencia">,
  ids: string[], compromissoId?: string,
) {
  const itens = await tx.itemFolhaSalarial.findMany({
    where: { folhaId: folha.id, retiradoEm: null, ...(compromissoId && { compromissoId }),
      ...(ids.length ? { id: { in: ids } } : { compromisso: { status: { in: ["PENDENTE", "PARCIAL"] } } }) },
    include: {
      liquidacoes: incluirLiquidacoes.liquidacoes,
      compromisso: { include: { liquidacoes: { ...incluirLiquidacoes.liquidacoes, where: { itemFolhaId: null } } } },
      vinculo: { select: { admissao: true, saida: true } },
    },
    orderBy: [{ nome: "asc" }, { id: "asc" }],
  });
  if (ids.length && itens.length !== ids.length) throw new FinanceiroError("NAO_ENCONTRADO", "Um dos itens não pertence ao compromisso selecionado nesta folha");
  const competencia = diaFolha(folha.competencia).slice(0, 7);
  const { inicio, fim } = mesFolha(competencia);
  const selecionados = itens.flatMap(item => {
    if (!item.compromisso) throw new Error("Item ativo sem compromisso");
    const { saldoExigivel } = valoresCompromisso({
      ...item.compromisso, valorOriginal: item.valorDevido, liquidacoes: [...item.liquidacoes, ...item.compromisso.liquidacoes],
    });
    if (!ids.length && saldoExigivel.lte(0)) return [];
    const { admissao, saida } = item.vinculo;
    if (admissao >= fim || (saida && saida < inicio)) {
      throw new FinanceiroError("CONFLITO", `O vínculo de ${item.nome} está fora da competência ${competencia}. Corrija as datas na ficha da pessoa ou retire o item da folha.`);
    }
    return [{ id: item.id, vinculoId: item.vinculoId, nome: item.nome, compromissoId: item.compromisso.id, saldoExigivel }];
  });
  if (new Set(selecionados.map(i => i.compromissoId)).size > 1) {
    throw new FinanceiroError("VALIDACAO", "Selecione itens de um único compromisso da folha");
  }
  return selecionados;
}

export async function previaPagamentoFolha(propriedadeId: number, folhaId: string, input: PreviaFolha) {
  return prisma.$transaction(async tx => {
    const folha = await exigirFolha(tx, folhaId, propriedadeId);
    const selecionados = new Map(input.itens.map(i => [i.itemId, i.valor]));
    const saldos = await itensDaFolha(tx, folha, [...selecionados.keys()], input.compromissoId);
    const itens = saldos.map(item => {
      const saldo = item.saldoExigivel;
      const valor = selecionados.get(item.id);
      if (saldo.lte(0) || (valor !== undefined && !saldo.eq(valor))) {
        throw new FinanceiroError("VALIDACAO", "A baixa precisa quitar o valor em aberto de cada item selecionado");
      }
      return { itemId: item.id, vinculoId: item.vinculoId, nome: item.nome, emAberto: saldo.toFixed(2), valor: saldo.toFixed(2) };
    });
    return { itens, compromissoId: saldos[0]?.compromissoId ?? input.compromissoId ?? null,
      total: somarValores(itens.map(i => dinheiro(i.valor))).toFixed(2) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

const incluirDebito = {
  movimentos: { ...movimentosContaVisiveis, include: { conta: { select: { id: true, nome: true } } } },
  liquidacoes: { where: { revogadoEm: null }, select: { valor: true } },
} as const satisfies Prisma.TransacaoFinanceiraInclude;

type DebitoExistente = Prisma.TransacaoFinanceiraGetPayload<{ include: typeof incluirDebito }>;

function disponivel(t: DebitoExistente) {
  return t.valorTotal.minus(somarValores(t.liquidacoes.map(l => l.valor)));
}

const ondeDebitoDisponivel = {
  tipo: "PAGAMENTO", status: "CONFIRMADA",
  OR: [{ semMovimentoConta: true }, { movimentos: { some: { direcao: "SAIDA" } } }],
  AND: [{ OR: [{ operacaoId: null }, { operacao: { tipo: { not: "PAGAMENTO_FOLHA_SALARIAL" } } }] }],
} satisfies Prisma.TransacaoFinanceiraWhereInput;

export async function consultarDebitosFolha(propriedadeId: number, inicio: string, fim: string) {
  const limite = 500;
  return prisma.$transaction(async tx => {
    const candidatos = await tx.$queryRaw<{ id: string }[]>`
      SELECT t.id FROM public."TransacaoFinanceira" t
      LEFT JOIN public."Operacao" o ON o.id = t."operacaoId"
      WHERE t."propriedadeId" = ${propriedadeId} AND t.data BETWEEN ${dataFolha(inicio)}::date AND ${dataFolha(fim)}::date
        AND t.tipo = 'PAGAMENTO' AND t.status = 'CONFIRMADA'
        AND o.tipo IS DISTINCT FROM 'PAGAMENTO_FOLHA_SALARIAL'
        AND (t."semMovimentoConta" OR EXISTS (
          SELECT 1 FROM public."MovimentoConta" m WHERE m."transacaoId" = t.id AND m.direcao = 'SAIDA'
        ))
        AND t."valorTotal" > COALESCE((
          SELECT SUM(l.valor) FROM public."Liquidacao" l WHERE l."transacaoId" = t.id AND l."revogadoEm" IS NULL
        ), 0)
      ORDER BY t.data DESC, t.seq DESC LIMIT ${limite + 1}`;
    const itens = await tx.transacaoFinanceira.findMany({
      where: { id: { in: candidatos.slice(0, limite).map(t => t.id) } },
      include: incluirDebito, orderBy: [{ data: "desc" }, { seq: "desc" }],
    });
    return { truncado: candidatos.length > limite, itens: itens.map(t => {
      const conta = t.movimentos[0]?.conta;
      return { id: t.id, seq: t.seq, data: diaFolha(t.data), valor: t.valorTotal.toFixed(2),
        disponivel: disponivel(t).toFixed(2), contaId: conta?.id ?? null, contaNome: conta?.nome ?? null,
        bancoReferencia: t.bancoReferencia, descricao: t.descricao, formaPagamento: t.formaPagamento };
    }) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

async function debitosParaConciliar(tx: Prisma.TransactionClient, propriedadeId: number, ids: string[]) {
  if (ids.length === 0) return new Map<string, DebitoExistente>();
  await tx.$queryRaw`
    SELECT id FROM public."TransacaoFinanceira" WHERE "propriedadeId" = ${propriedadeId}
      AND id IN (${Prisma.join(ids)}) ORDER BY id FOR NO KEY UPDATE`;
  const debitos = await tx.transacaoFinanceira.findMany({
    where: { ...ondeDebitoDisponivel, propriedadeId, id: { in: ids } }, include: incluirDebito,
  });
  if (debitos.length !== ids.length) throw new FinanceiroError("CONFLITO", "Um débito selecionado já não está disponível para conciliação");
  return new Map(debitos.map(d => [d.id, d]));
}

function resultadoPagamento(operacao: { id: string; numero: number; data: Date; valorTotal: Prisma.Decimal }, folhaId: string) {
  return { operacaoId: operacao.id, numero: operacao.numero, valor: operacao.valorTotal.toFixed(2), data: diaFolha(operacao.data), folhaId };
}

export async function pagarFolha(contexto: EscopoFolha, folhaId: string, input: PagarFolha) {
  const { propriedadeId, usuarioId } = contexto;
  const alocacoes = conferirAlocacoes(input);
  const intencao = hashConfirmacao({ ...contexto, folhaId, input });
  return transacaoValidada(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pagamento-folha:${input.chave}`}))`;
    await travarFinanceiroFolha(tx, propriedadeId);
    const folha = await exigirFolha(tx, folhaId, propriedadeId);
    const anterior = await tx.auditoriaFinanceira.findFirst({
      where: { entidade: "PagamentoFolhaSalarial", acao: "CONFIRMADO", estadoPosterior: { path: ["chave"], equals: input.chave } },
    });
    if (anterior) {
      if ((anterior.estadoPosterior as { intencao: string }).intencao !== intencao) {
        throw new FinanceiroError("CONFLITO", "Esta confirmação já foi usada com outros dados");
      }
      return resultadoPagamento(await tx.operacao.findUniqueOrThrow({ where: { id: anterior.entidadeId, propriedadeId } }), folhaId);
    }

    conferirDatasPagamentoFolha(input.debitos.map(d => d.data));
    if (input.itens.some(i => i.valor !== i.saldoEsperado)) {
      throw new FinanceiroError("VALIDACAO", "A baixa precisa quitar o valor em aberto de cada item selecionado");
    }
    const ids = input.itens.map(i => i.itemId);
    const bloqueados = await tx.$queryRaw<{ id: string }[]>`
      SELECT c.id FROM public."CompromissoFinanceiro" c
      JOIN public."ItemFolhaSalarial" i ON i."compromissoId" = c.id
      WHERE i."folhaId" = ${folhaId} AND i."retiradoEm" IS NULL AND i.id IN (${Prisma.join(ids)})
        ${input.compromissoId ? Prisma.sql`AND c.id = ${input.compromissoId}` : Prisma.empty}
      ORDER BY c.id FOR NO KEY UPDATE OF c`;
    if (bloqueados.length !== ids.length && !input.folhaInteira) throw new FinanceiroError("NAO_ENCONTRADO", "Um dos itens ativos não pertence a esta folha");
    const itens = new Map((await itensDaFolha(tx, folha, input.folhaInteira ? [] : ids, input.compromissoId)).map(item => [item.id, item]));
    const mesmaSelecao = !input.folhaInteira || itens.size === ids.length;
    const saldosIguais = input.itens.every(i => itens.get(i.itemId)?.saldoExigivel.eq(i.saldoEsperado));
    if (!mesmaSelecao || !saldosIguais) {
      throw new SaldoFolhaAlteradoError([...itens.values()].map(i => ({ itemId: i.id, emAberto: i.saldoExigivel.toFixed(2) })));
    }

    const configuracao = await lerConfiguracaoGastosTx(tx, propriedadeId);
    const reutilizados = await debitosParaConciliar(tx, propriedadeId, alocacoes.debitos.flatMap(d => d.transacaoId ? [d.transacaoId] : []));
    const plano = alocacoes.debitos.map(debito => {
      const existente = debito.transacaoId ? reutilizados.get(debito.transacaoId)! : null;
      if (!existente) return { debito, existente, vinculo: resolverVinculoFinanceiro(configuracao, debito) };
      const conta = existente.movimentos[0]?.conta;
      if (disponivel(existente).lt(debito.total) || diaFolha(existente.data) !== debito.data
        || (debito.contaId && debito.contaId !== conta?.id)
        || (debito.bancoReferencia && debito.bancoReferencia !== existente.bancoReferencia)
        || (debito.formaPagamento && debito.formaPagamento !== existente.formaPagamento)) {
        throw new FinanceiroError("CONFLITO", "Confira os dados e o valor disponível do débito a conciliar");
      }
      return { debito, existente, vinculo: null };
    });
    const datas = [...new Set(plano.map(p => p.debito.data))].sort();
    for (const data of datas) await exigirPeriodoAberto(tx, propriedadeId, dataFolha(data));
    await travarContasSaldo(tx, plano.flatMap(p => p.vinculo?.modo === "CONTAS" ? [p.vinculo.contaId] : []), propriedadeId);
    const categoria = await tx.categoria.findUnique({ where: { nome: "Salários" }, select: { id: true } });
    const operacao = await tx.operacao.create({ data: {
      categoriaId: categoria?.id, categoriaNome: "Salários",
      tipo: "PAGAMENTO_FOLHA_SALARIAL", status: "CONFIRMADA", data: dataFolha(datas[datas.length - 1]),
      valorTotal: alocacoes.total, propriedadeId, criadoPorId: usuarioId, descricao: "Pagamento de folha salarial",
    } });
    await tx.pagamentoFolhaSalarial.create({ data: { operacaoId: operacao.id, folhaId } });
    const ligacoes: Prisma.DebitoFolhaSalarialCreateManyInput[] = [];
    const liquidacoes: Prisma.LiquidacaoCreateManyInput[] = [];
    for (const { debito, existente, vinculo } of plano) {
      const transacao = vinculo ? await criarTransacaoFinanceira(tx, {
        propriedadeId, usuarioId, operacaoId: operacao.id, tipo: "PAGAMENTO", valor: debito.total, data: dataFolha(debito.data),
        descricao: operacao.descricao ?? undefined, formaPagamento: debito.formaPagamento, vinculo,
      }) : existente!;
      const ligacao = { id: crypto.randomUUID(), pagamentoId: operacao.id, transacaoId: transacao.id, valor: debito.total, conciliado: !!existente };
      ligacoes.push(ligacao);
      liquidacoes.push(...debito.alocacoes.map(a => ({
        compromissoId: itens.get(a.itemId)!.compromissoId, itemFolhaId: a.itemId, transacaoId: transacao.id,
        valor: dinheiro(a.valor), debitoFolhaId: ligacao.id,
      })));
    }
    await tx.debitoFolhaSalarial.createMany({ data: ligacoes });
    await tx.liquidacao.createMany({ data: liquidacoes });
    await atualizarSituacaoParcelasPagas(tx, [...new Set(liquidacoes.map(l => l.compromissoId))]);
    await auditar(tx, { entidade: "PagamentoFolhaSalarial", entidadeId: operacao.id, acao: "CONFIRMADO", usuarioId,
      depois: { folhaId, propriedadeId, valor: alocacoes.total, chave: input.chave, intencao, debitos: ligacoes } });
    return resultadoPagamento(operacao, folhaId);
  }, { timeout: timeoutEscritaFolha });
}

async function atualizarSituacaoParcelasPagas(tx: Prisma.TransactionClient, ids: string[]) {
  const parcelas = await tx.compromissoFinanceiro.findMany({
    where: { id: { in: ids }, status: { not: "CANCELADO" } }, include: incluirLiquidacoes,
  });
  await atualizarSituacaoCompromissos(tx, parcelas.map(c => ({
    id: c.id, status: statusObrigacao(c.valorOriginal, valoresCompromisso(c).valorLiquidado),
  })));
}

export async function apresentarPagamentoFolha(tx: Prisma.TransactionClient, operacaoId: string) {
  const p = await tx.pagamentoFolhaSalarial.findUnique({ where: { operacaoId }, include: incluirPagamento });
  if (!p) return null;
  const parcelas = new Set(p.debitos.flatMap(d => d.liquidacoes.map(l => l.compromissoId)));
  const ativo = (d: typeof p.debitos[number]) => !d.revogadoEm && d.transacao.status === "CONFIRMADA";
  return {
    compromissoId: parcelas.size === 1 ? [...parcelas][0] : null,
    folhaId: p.folha.id, competencia: diaFolha(p.folha.competencia).slice(0, 7),
    baixas: p.debitos.flatMap(debito => debito.liquidacoes.flatMap(liquidacao => {
      const item = liquidacao.itemFolha;
      return item ? [{ itemId: item.id, vinculoId: item.vinculoId, nome: item.nome, valor: liquidacao.valor.toFixed(2),
        transacaoId: debito.transacaoId, conciliado: debito.conciliado, ativo: ativo(debito) && !liquidacao.revogadoEm }] : [];
    })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.itemId.localeCompare(b.itemId)),
    debitos: p.debitos.map(d => ({
      transacaoId: d.transacaoId, seq: d.transacao.seq, data: diaFolha(d.transacao.data), valor: d.valor.toFixed(2),
      contaId: d.transacao.movimentos[0]?.conta.id ?? null, contaNome: d.transacao.movimentos[0]?.conta.nome ?? null,
      bancoReferencia: d.transacao.bancoReferencia, formaPagamento: d.transacao.formaPagamento, conciliado: d.conciliado, ativo: ativo(d),
    })),
  };
}

export async function consultarOperacoesFolha(propriedadeId: number, folhaId: string, pagina: number, compromissoId?: string) {
  return prisma.$transaction(async tx => {
    await exigirFolha(tx, folhaId, propriedadeId);
    const where = { folhaId, ...(compromissoId && { debitos: { some: { liquidacoes: { some: { compromissoId } } } } }) };
    const [pagamentos, total] = await Promise.all([
      tx.pagamentoFolhaSalarial.findMany({ where, orderBy: { operacao: { numero: "desc" } },
        skip: (pagina - 1) * porPaginaFolha, take: porPaginaFolha, include: {
          operacao: true, debitos: { ...(compromissoId && { where: { liquidacoes: { some: { compromissoId } } } }), select: { transacao: { select: { bancoReferencia: true, movimentos: {
            ...movimentosContaVisiveis, select: { conta: { select: { nome: true } } },
          } } } } },
        } }),
      tx.pagamentoFolhaSalarial.count({ where }),
    ]);
    return { itens: pagamentos.map(({ operacao, debitos }) => {
      const contas = [...new Set(debitos.flatMap(d => d.transacao.movimentos.map(m => m.conta.nome)))];
      const bancos = [...new Set(debitos.flatMap(d => d.transacao.bancoReferencia ? [d.transacao.bancoReferencia] : []))];
      return { id: operacao.id, numero: operacao.numero, data: diaFolha(operacao.data), valor: operacao.valorTotal.toFixed(2),
        status: operacao.status, contaNome: contas.join(", ") || null, bancoReferencia: bancos.join(", ") || null };
    }), pagina, porPagina: porPaginaFolha, total };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

/** Chamado com a trava do sítio e a operação executora bloqueadas. */
export async function estornarPagamentoFolhaTx(tx: Prisma.TransactionClient, operacao: Pick<Operacao, "id" | "numero">,
  motivo: string, contexto: { propriedadeId: number; usuarioId?: number | null }, dataEstorno: Date,
) {
  const pagamento = await tx.pagamentoFolhaSalarial.findUniqueOrThrow({ where: { operacaoId: operacao.id },
    include: { debitos: { include: { liquidacoes: true, transacao: { select: { data: true, status: true } } } } } });
  const agora = new Date();
  const compromissos = new Set<string>();
  const debitos = pagamento.debitos.filter(d => !d.revogadoEm && d.transacao.status === "CONFIRMADA")
    .sort((a, b) => a.transacaoId.localeCompare(b.transacaoId));
  await exigirPeriodoAberto(tx, contexto.propriedadeId, dataEstorno);
  const periodosConciliados = new Map(debitos.filter(d => d.conciliado)
    .map(d => [diaFolha(d.transacao.data).slice(0, 7), d.transacao.data]));
  for (const data of periodosConciliados.values()) await exigirPeriodoAberto(tx, contexto.propriedadeId, data);
  const movimentos = await tx.movimentoConta.findMany({
    where: { transacaoId: { in: debitos.filter(d => !d.conciliado).map(d => d.transacaoId) } }, select: { contaId: true },
  });
  await travarContasSaldo(tx, movimentos.map(m => m.contaId), contexto.propriedadeId);
  for (const debito of debitos) {
    if (debito.conciliado) {
      await tx.$queryRaw`SELECT id FROM public."TransacaoFinanceira" WHERE id = ${debito.transacaoId} FOR NO KEY UPDATE`;
      await tx.liquidacao.updateMany({ where: { debitoFolhaId: debito.id }, data: { revogadoEm: agora } });
      await tx.debitoFolhaSalarial.update({ where: { id: debito.id }, data: { revogadoEm: agora } });
      await auditar(tx, { entidade: "DebitoFolhaSalarial", entidadeId: debito.id, acao: "CONCILIACAO_DESFEITA", motivo, usuarioId: contexto.usuarioId,
        antes: debito, depois: { revogadoEm: agora } });
    } else {
      await estornarTransacaoTx(tx, debito.transacaoId, `${PREFIXO_CANCELAMENTO_OPERACAO}${operacao.numero}: ${motivo}`, contexto, dataEstorno, true);
    }
    for (const liquidacao of debito.liquidacoes) compromissos.add(liquidacao.compromissoId);
  }
  await atualizarSituacaoParcelasPagas(tx, [...compromissos]);
  const cancelada = await tx.operacao.update({ where: { id: operacao.id }, data: { status: "CANCELADA" } });
  await auditar(tx, { entidade: "Operacao", entidadeId: operacao.id, acao: "CANCELADA", motivo, usuarioId: contexto.usuarioId, antes: pagamento, depois: cancelada });
  return cancelada;
}

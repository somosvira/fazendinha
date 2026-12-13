import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { transacaoValidada } from "../../lib/transacao-validada.js";
import { hashConfirmacao } from "./idempotencia.js";
import { auditar, dinheiro, exigirPeriodoAberto, FinanceiroError, liquidacaoConfirmada, valoresCompromisso } from "./regras.js";
import { agruparOperacoesHistoricoFolha, dataFolha, diaFolha, mesFolha, porPaginaFolha, somarValores, statusObrigacao, timeoutEscritaFolha, tiposOperacaoFolha, travarFinanceiroFolha, valorDentroDaFaixa, type EscopoFolha } from "./folha.regras.js";
import type { ComplementarFolha, CorrigirItemFolha, PrepararFolha, RetirarItemFolha } from "./folha.schemas.js";

const liquidacoes = { include: { transacao: { select: { status: true } } } } as const;
const compromisso = { include: { liquidacoes } } as const;
const ordemItens = [{ nome: "asc" }, { id: "asc" }] satisfies Prisma.ItemFolhaSalarialOrderByWithRelationInput[];
const operacaoHistorico = { id: true, numero: true, data: true, status: true } as const;

export async function exigirFolha(tx: Pick<Prisma.TransactionClient, "folhaSalarial">, folhaId: string, propriedadeId: number) {
  const folha = await tx.folhaSalarial.findFirst({ where: { id: folhaId, propriedadeId } });
  if (!folha) throw new FinanceiroError("NAO_ENCONTRADO", "Folha não encontrada neste sítio");
  return folha;
}

function vigenciaNoMes(propriedadeId: number, inicio: Date, fim: Date) {
  return { propriedadeId, admissao: { lt: fim }, OR: [{ saida: null }, { saida: { gte: inicio } }] };
}

function respostaFolha(folha: { id: string; competencia: Date; operacaoId: string }) {
  return { id: folha.id, competencia: diaFolha(folha.competencia).slice(0, 7), operacaoId: folha.operacaoId };
}

const incluirHistoricoItem = {
  compromisso: {
    include: {
      liquidacoes: {
        include: {
          transacao: { select: { status: true, data: true, operacao: { select: operacaoHistorico } } },
          debitoFolha: { select: { pagamento: { select: { operacao: { select: operacaoHistorico } } } } },
        },
      },
    },
  },
} as const satisfies Prisma.ItemFolhaSalarialInclude;

type ItemHistorico = Prisma.ItemFolhaSalarialGetPayload<{ include: typeof incluirHistoricoItem }>;

function mostrarItem(item: ItemHistorico, operacaoFolhaId: string) {
  if (!item.compromisso) throw new Error("Item ativo sem compromisso");
  const c = valoresCompromisso(item.compromisso);
  const adotado = c.operacaoId !== operacaoFolhaId;
  const liquidacoesDoItem = c.liquidacoes.filter(l => l.itemFolhaId == null || l.itemFolhaId === item.id);
  const baixas = liquidacoesDoItem.flatMap(l => {
    const operacao = l.debitoFolha?.pagamento.operacao ?? l.transacao.operacao;
    return operacao ? [{
      id: operacao.id, numero: operacao.numero, data: l.transacao.data, valor: l.valor,
      ativa: operacao.status === "CONFIRMADA" && liquidacaoConfirmada(l),
    }] : [];
  });
  return {
    id: item.id, vinculoId: item.vinculoId, nome: item.nome, funcao: item.funcao, compromissoId: c.id,
    devido: c.valorOriginal.toFixed(2), pago: c.valorLiquidado.toFixed(2), emAberto: c.saldoExigivel.toFixed(2),
    vencimento: diaFolha(c.dataVencimento), situacao: c.status, adotado,
    podeRetirar: !liquidacoesDoItem.some(l => (!adotado || l.itemFolhaId === item.id) && liquidacaoConfirmada(l)),
    operacoes: agruparOperacoesHistoricoFolha(baixas),
  };
}

type EstadoRetirada = Pick<ReturnType<typeof mostrarItem>, "devido" | "pago" | "emAberto" | "vencimento" | "operacoes"> & { motivo: string };

function estadoRetirada(item: ItemHistorico) {
  return item.estadoRetirada as EstadoRetirada | null;
}

async function resumoFolha(tx: Prisma.TransactionClient, folhaId: string) {
  const [resumo] = await tx.$queryRaw<{ devido: Prisma.Decimal; pago: Prisma.Decimal; emAberto: Prisma.Decimal }[]>`
    WITH parcelas AS (
      SELECT c.status, c."valorOriginal" devido, COALESCE(SUM(l.valor) FILTER (WHERE t.status = 'CONFIRMADA' AND l."revogadoEm" IS NULL), 0) pago
      FROM public."ItemFolhaSalarial" i
      JOIN public."CompromissoFinanceiro" c ON c.id = i."compromissoId"
      LEFT JOIN public."Liquidacao" l ON l."compromissoId" = c.id
      LEFT JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId"
      WHERE i."folhaId" = ${folhaId} AND i."retiradoEm" IS NULL
      GROUP BY c.id
    )
    SELECT COALESCE(SUM(devido), 0) devido, COALESCE(SUM(pago), 0) pago,
      COALESCE(SUM(devido - pago) FILTER (WHERE status <> 'CANCELADO'), 0) "emAberto"
    FROM parcelas`;
  return { devido: resumo.devido.toFixed(2), pago: resumo.pago.toFixed(2), emAberto: resumo.emAberto.toFixed(2) };
}

export async function apresentarPreparacaoFolha(tx: Prisma.TransactionClient, operacaoId: string) {
  const folha = await tx.folhaSalarial.findUnique({ where: { operacaoId }, select: { id: true, competencia: true } });
  if (!folha) return null;
  return { competencia: diaFolha(folha.competencia).slice(0, 7), ...await resumoFolha(tx, folha.id) };
}

export async function consultarFolha(propriedadeId: number, competencia: string, pagina: number) {
  const { inicio, fim } = mesFolha(competencia);
  return prisma.$transaction(async tx => {
    const folha = await tx.folhaSalarial.findUnique({ where: { propriedadeId_competencia: { propriedadeId, competencia: inicio } } });
    const vinculos = await tx.vinculoFuncionario.findMany({
      where: { ...vigenciaNoMes(propriedadeId, inicio, fim), ...(folha ? { itensFolha: { none: { folhaId: folha.id, retiradoEm: null } } } : {}) },
      include: { funcionario: { select: { nome: true } }, remuneracoes: {
        where: { inicio: { lt: fim }, OR: [{ fim: null }, { fim: { gte: inicio } }] },
        orderBy: { inicio: "desc" }, take: 1,
      } }, orderBy: [{ funcionario: { nome: "asc" } }, { id: "asc" }],
    });
    const candidatos = vinculos.map(v => ({
      vinculoId: v.id, nome: v.funcionario.nome, funcao: v.funcao,
      remuneracaoBase: v.remuneracoes[0]?.valor.toFixed(2) ?? null, unidade: v.remuneracoes[0]?.unidade ?? null,
    }));
    if (!folha) return { folha: null, candidatos };
    const where = { folhaId: folha.id, retiradoEm: null };
    const [resumo, itens, total] = await Promise.all([
      resumoFolha(tx, folha.id),
      tx.itemFolhaSalarial.findMany({ where, include: incluirHistoricoItem, orderBy: ordemItens, skip: (pagina - 1) * porPaginaFolha, take: porPaginaFolha }),
      tx.itemFolhaSalarial.count({ where }),
    ]);
    return { folha: { ...respostaFolha(folha), resumo, itens: itens.map(item => mostrarItem(item, folha.operacaoId)), pagina, porPagina: porPaginaFolha, total }, candidatos };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function consultarHistoricoVinculo(propriedadeId: number, vinculoId: string, pagina: number) {
  return prisma.$transaction(async tx => {
    if (!await tx.vinculoFuncionario.findFirst({ where: { id: vinculoId, propriedadeId }, select: { id: true } })) {
      throw new FinanceiroError("NAO_ENCONTRADO", "Vínculo não encontrado neste sítio");
    }
    const where = { vinculoId, folha: { propriedadeId } };
    const [itens, total] = await Promise.all([
      tx.itemFolhaSalarial.findMany({
        where, include: { ...incluirHistoricoItem, folha: { select: { competencia: true, operacaoId: true } } },
        orderBy: [{ folha: { competencia: "desc" } }, { retiradoEm: { sort: "desc", nulls: "first" } }, { id: "asc" }],
        skip: (pagina - 1) * porPaginaFolha, take: porPaginaFolha,
      }),
      tx.itemFolhaSalarial.count({ where }),
    ]);
    return { itens: itens.map(i => {
      const estado = estadoRetirada(i) ?? mostrarItem(i, i.folha.operacaoId);
      const { devido, pago, emAberto, operacoes } = estado;
      return { competencia: diaFolha(i.folha.competencia).slice(0, 7), folhaItemId: i.id, devido, pago, emAberto, operacoes,
        retiradoEm: i.retiradoEm?.toISOString() ?? null, situacao: "situacao" in estado ? estado.situacao : "RETIRADO" as const };
    }), pagina, porPagina: porPaginaFolha, total };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function consultarObrigacoesFolha(propriedadeId: number, vinculoId: string) {
  const vinculo = await prisma.vinculoFuncionario.findFirst({
    where: { id: vinculoId, propriedadeId }, select: { funcionario: { select: { parceiroId: true } } },
  });
  if (!vinculo) throw new FinanceiroError("NAO_ENCONTRADO", "Vínculo não encontrado neste sítio");
  if (!vinculo.funcionario.parceiroId) return { itens: [] };
  const itens = await prisma.compromissoFinanceiro.findMany({
    where: {
      parceiroId: vinculo.funcionario.parceiroId, tipo: "PAGAR", status: { not: "CANCELADO" },
      itemFolha: { is: null }, operacao: { propriedadeId, status: "CONFIRMADA", tipo: { notIn: [...tiposOperacaoFolha] } },
    },
    include: { ...compromisso.include, operacao: { select: { descricao: true } } }, orderBy: [{ dataVencimento: "desc" }, { seq: "desc" }], take: 100,
  });
  return { itens: itens.map(item => {
    const c = valoresCompromisso(item);
    return { id: c.id, seq: c.seq, vencimento: diaFolha(c.dataVencimento), devido: c.valorOriginal.toFixed(2),
      pago: c.valorLiquidado.toFixed(2), emAberto: c.saldoExigivel.toFixed(2), descricao: item.operacao.descricao };
  }) };
}

async function conferirObrigacoes(tx: Prisma.TransactionClient, contexto: EscopoFolha, input: ComplementarFolha) {
  const ids = input.itens.flatMap(item => item.compromissoId ? [item.compromissoId] : []);
  if (!ids.length) return new Map<string, Prisma.CompromissoFinanceiroGetPayload<typeof compromisso>>();
  // A liquidação genérica já serializa pela origem. Adotar a obrigação usa a mesma trava.
  await tx.$queryRaw`
    SELECT o.id FROM public."Operacao" o WHERE o."propriedadeId" = ${contexto.propriedadeId} AND EXISTS (
      SELECT 1 FROM public."CompromissoFinanceiro" c WHERE c."operacaoId" = o.id AND c.id IN (${Prisma.join(ids)})
    ) ORDER BY o.id FOR NO KEY UPDATE`;
  const candidatas = await tx.compromissoFinanceiro.findMany({
    where: { id: { in: ids }, tipo: "PAGAR", status: { not: "CANCELADO" }, itemFolha: { is: null },
      operacao: { propriedadeId: contexto.propriedadeId, status: "CONFIRMADA", tipo: { notIn: [...tiposOperacaoFolha] } } },
    include: compromisso.include,
  });
  return new Map(candidatas.map(c => [c.id, c]));
}

export function prepararFolha(contexto: EscopoFolha, input: PrepararFolha) {
  return registrarItensFolha(contexto, input, { competencia: input.competencia });
}

export function complementarFolha(contexto: EscopoFolha, folhaId: string, input: ComplementarFolha) {
  return registrarItensFolha(contexto, input, { folhaId });
}

function registrarItensFolha(contexto: EscopoFolha, input: ComplementarFolha, destino: { competencia: string } | { folhaId: string }) {
  const { propriedadeId, usuarioId } = contexto;
  const intencao = hashConfirmacao({ ...input, itens: [...input.itens].sort((a, b) => a.vinculoId.localeCompare(b.vinculoId)), ...contexto, ...destino });
  return transacaoValidada(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`preparar-folha:${input.chave}`}))`;
    await travarFinanceiroFolha(tx, propriedadeId);
    const reenvio = await tx.auditoriaFinanceira.findFirst({
      where: { entidade: "FolhaSalarial", acao: { in: ["PREPARADA", "COMPLEMENTADA"] }, estadoPosterior: { path: ["chave"], equals: input.chave } },
    });
    if (reenvio) {
      if ((reenvio.estadoPosterior as { intencao: string }).intencao !== intencao) {
        throw new FinanceiroError("CONFLITO", "A confirmação já foi usada para uma preparação diferente");
      }
      return respostaFolha(await exigirFolha(tx, reenvio.entidadeId, propriedadeId));
    }
    const anterior = "folhaId" in destino ? await exigirFolha(tx, destino.folhaId, propriedadeId) : null;
    const competencia = "competencia" in destino ? destino.competencia : respostaFolha(anterior!).competencia;
    const { inicio, fim } = mesFolha(competencia);
    if (!anterior && await tx.folhaSalarial.findUnique({ where: { propriedadeId_competencia: { propriedadeId, competencia: inicio } } })) {
      throw new FinanceiroError("CONFLITO", "Já existe uma folha para este sítio e competência");
    }
    const vinculosAdicionados = input.itens.map(i => i.vinculoId);
    if (anterior && await tx.itemFolhaSalarial.count({ where: { folhaId: anterior.id, vinculoId: { in: vinculosAdicionados }, retiradoEm: null } })) {
      throw new FinanceiroError("CONFLITO", "Um dos vínculos já faz parte desta folha. Recarregue os vínculos disponíveis.");
    }
    await exigirPeriodoAberto(tx, propriedadeId, inicio);
    const vinculos = await tx.vinculoFuncionario.findMany({
      where: { ...vigenciaNoMes(propriedadeId, inicio, fim), id: { in: vinculosAdicionados } },
      include: { funcionario: { select: { nome: true, parceiroId: true } } },
    });
    const porId = new Map(vinculos.map(v => [v.id, v]));
    const anteriores = await conferirObrigacoes(tx, contexto, input);
    const itens = input.itens.map(i => {
      const vinculo = porId.get(i.vinculoId);
      if (!vinculo) throw new FinanceiroError("VALIDACAO", "Um dos vínculos não cobre esta competência neste sítio");
      const anterior = i.compromissoId ? anteriores.get(i.compromissoId) : null;
      if (i.compromissoId && (!anterior || !vinculo.funcionario.parceiroId || anterior.parceiroId !== vinculo.funcionario.parceiroId
        || !anterior.valorOriginal.eq(i.devido) || diaFolha(anterior.dataVencimento) !== i.vencimento)) {
        throw new FinanceiroError("CONFLITO", "Confira o funcionário, valor e vencimento da obrigação anterior");
      }
      return { ...i, vinculo };
    });
    const valorTotal = valorDentroDaFaixa(somarValores(itens.filter(i => !i.compromissoId).map(i => dinheiro(i.devido))));
    let folha = anterior;
    if (folha) {
      const operacao = await tx.operacao.findUniqueOrThrow({ where: { id: folha.operacaoId }, select: { valorTotal: true } });
      await tx.operacao.update({ where: { id: folha.operacaoId }, data: { valorTotal: valorDentroDaFaixa(operacao.valorTotal.plus(valorTotal)) } });
    } else {
      const categoria = await tx.categoria.findUnique({ where: { nome: "Salários" }, select: { id: true } });
      const operacao = await tx.operacao.create({ data: {
        categoriaId: categoria?.id, categoriaNome: "Salários",
        data: inicio, tipo: "FOLHA_SALARIAL", status: "CONFIRMADA", descricao: `Folha salarial de ${competencia}`,
        propriedadeId, valorTotal, criadoPorId: usuarioId,
      } });
      folha = await tx.folhaSalarial.create({ data: { propriedadeId, competencia: inicio, operacaoId: operacao.id } });
    }
    const obrigacoes: Prisma.CompromissoFinanceiroCreateManyInput[] = [];
    const itensDaFolha: Prisma.ItemFolhaSalarialCreateManyInput[] = [];
    for (const item of itens) {
      const compromissoId = item.compromissoId ?? crypto.randomUUID();
      if (!item.compromissoId) obrigacoes.push({
        id: compromissoId, operacaoId: folha.operacaoId, tipo: "PAGAR", valorOriginal: dinheiro(item.devido),
        dataVencimento: dataFolha(item.vencimento), parceiroId: item.vinculo.funcionario.parceiroId,
      });
      itensDaFolha.push({
        folhaId: folha.id, vinculoId: item.vinculoId, compromissoId, nome: item.vinculo.funcionario.nome, funcao: item.vinculo.funcao,
      });
    }
    if (obrigacoes.length) await tx.compromissoFinanceiro.createMany({ data: obrigacoes });
    await tx.itemFolhaSalarial.createMany({ data: itensDaFolha });
    await auditar(tx, { entidade: "FolhaSalarial", entidadeId: folha.id, acao: anterior ? "COMPLEMENTADA" : "PREPARADA", usuarioId,
      depois: { chave: input.chave, intencao, propriedadeId, competencia, operacaoId: folha.operacaoId, vinculos: vinculosAdicionados } });
    return respostaFolha(folha);
  }, { timeout: timeoutEscritaFolha });
}

export async function corrigirItemFolha(contexto: EscopoFolha, folhaId: string, itemId: string, input: CorrigirItemFolha) {
  return transacaoValidada(async tx => {
    await travarFinanceiroFolha(tx, contexto.propriedadeId);
    const folha = await exigirFolha(tx, folhaId, contexto.propriedadeId);
    const item = await tx.itemFolhaSalarial.findFirst({ where: { id: itemId, folhaId }, include: { compromisso } });
    if (!item?.compromisso) throw new FinanceiroError("NAO_ENCONTRADO", "Item ativo não encontrado nesta folha");
    const atual = valoresCompromisso(item.compromisso);
    if (atual.operacaoId !== folha.operacaoId) {
      throw new FinanceiroError("CONFLITO", "Retire a obrigação adotada da folha para corrigir pela operação que a originou");
    }
    conferirVersaoItem(input, atual.valorOriginal.toFixed(2), diaFolha(atual.dataVencimento));
    await exigirPeriodoAberto(tx, contexto.propriedadeId, folha.competencia);
    const devido = dinheiro(input.devido);
    if (devido.lt(atual.valorLiquidado)) throw new FinanceiroError("VALIDACAO", "O valor devido não pode ser menor que o já pago");
    const operacao = await tx.operacao.findUniqueOrThrow({ where: { id: folha.operacaoId }, select: { valorTotal: true } });
    const valorTotal = valorDentroDaFaixa(operacao.valorTotal.minus(atual.valorOriginal).plus(devido));
    const depois = await tx.compromissoFinanceiro.update({ where: { id: atual.id }, data: {
      valorOriginal: devido, dataVencimento: dataFolha(input.vencimento), status: statusObrigacao(devido, atual.valorLiquidado),
    } });
    await tx.operacao.update({ where: { id: folha.operacaoId }, data: { valorTotal } });
    await auditar(tx, { entidade: "ItemFolhaSalarial", entidadeId: item.id, acao: "CORRIGIDO", usuarioId: contexto.usuarioId, motivo: input.motivo,
      antes: { devido: atual.valorOriginal, vencimento: atual.dataVencimento }, depois });
    return { id: item.id, devido: devido.toFixed(2), vencimento: input.vencimento, situacao: depois.status };
  });
}

function conferirVersaoItem(input: RetirarItemFolha, devido: string, vencimento: string) {
  if (!dinheiro(devido).eq(input.devidoEsperado) || vencimento !== input.vencimentoEsperado) {
    throw new FinanceiroError("CONFLITO", "O valor devido ou o vencimento mudou. Recarregue a folha");
  }
}

export async function retirarItemFolha(contexto: EscopoFolha, folhaId: string, itemId: string, input: RetirarItemFolha) {
  const { propriedadeId, usuarioId } = contexto;
  return transacaoValidada(async tx => {
    await travarFinanceiroFolha(tx, propriedadeId);
    const folha = await exigirFolha(tx, folhaId, propriedadeId);
    // A liquidação genérica que altera um compromisso anterior bloqueia sua operação de origem.
    await tx.$queryRaw`
      SELECT o.id FROM public."Operacao" o
      JOIN public."CompromissoFinanceiro" c ON c."operacaoId" = o.id
      JOIN public."ItemFolhaSalarial" i ON i."compromissoId" = c.id
      WHERE i.id = ${itemId} AND i."folhaId" = ${folhaId} FOR NO KEY UPDATE OF o`;
    const item = await tx.itemFolhaSalarial.findFirst({ where: { id: itemId, folhaId }, include: incluirHistoricoItem });
    if (!item) throw new FinanceiroError("NAO_ENCONTRADO", "Item não encontrado nesta folha");
    const retirada = estadoRetirada(item);
    if (item.retiradoEm && retirada) {
      conferirVersaoItem(input, retirada.devido, retirada.vencimento);
      if (retirada.motivo !== input.motivo) throw new FinanceiroError("CONFLITO", "O item já foi retirado desta folha");
      return { id: item.id, retiradoEm: item.retiradoEm.toISOString() };
    }
    const atual = mostrarItem(item, folha.operacaoId);
    conferirVersaoItem(input, atual.devido, atual.vencimento);
    if (!atual.podeRetirar) throw new FinanceiroError("CONFLITO", "Estorne as baixas ativas da folha antes de retirar este item");
    await exigirPeriodoAberto(tx, propriedadeId, folha.competencia);

    if (!atual.adotado) {
      await tx.compromissoFinanceiro.update({ where: { id: atual.compromissoId }, data: { status: "CANCELADO" } });
      await tx.operacao.update({ where: { id: folha.operacaoId }, data: { valorTotal: { decrement: dinheiro(atual.devido) } } });
    }
    const retiradoEm = new Date();
    const { devido, pago, emAberto, vencimento, operacoes } = atual;
    const estado: EstadoRetirada = { devido, pago, emAberto, vencimento, operacoes, motivo: input.motivo };
    await tx.itemFolhaSalarial.update({ where: { id: item.id }, data: {
      compromissoId: null, compromissoRetiradoId: atual.compromissoId, retiradoEm, estadoRetirada: estado,
    } });
    await auditar(tx, { entidade: "ItemFolhaSalarial", entidadeId: item.id, acao: "RETIRADO", usuarioId, motivo: input.motivo,
      antes: atual, depois: { folhaId, compromissoRetiradoId: atual.compromissoId, retiradoEm } });
    return { id: item.id, retiradoEm: retiradoEm.toISOString() };
  }, { timeout: timeoutEscritaFolha });
}

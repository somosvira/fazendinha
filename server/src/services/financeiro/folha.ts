import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { transacaoValidada } from "../../lib/transacao-validada.js";
import { hashConfirmacao } from "./idempotencia.js";
import { auditar, dinheiro, exigirPeriodoAberto, FinanceiroError, liquidacaoConfirmada, valoresCompromisso } from "./regras.js";
import { agruparOperacoesHistoricoFolha, dataFolha, diaFolha, mesFolha, porPaginaFolha, somarValores, statusObrigacao, timeoutEscritaFolha, tiposOperacaoFolha, travarFinanceiroFolha, valorDentroDaFaixa, type EscopoFolha } from "./folha.regras.js";
import type { AlterarVencimentosFolha, ComplementarFolha, CorrigirItemFolha, PrepararFolha, RetirarItemFolha } from "./folha.schemas.js";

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

const liquidacoesHistorico = {
  include: {
    transacao: { select: { status: true, data: true, operacao: { select: operacaoHistorico } } },
    debitoFolha: { select: { pagamento: { select: { operacao: { select: operacaoHistorico } } } } },
  },
} as const;
const incluirHistoricoItem = {
  liquidacoes: liquidacoesHistorico,
  compromisso: { include: { liquidacoes: { ...liquidacoesHistorico, where: { itemFolhaId: null } } } },
} as const satisfies Prisma.ItemFolhaSalarialInclude;

type ItemHistorico = Prisma.ItemFolhaSalarialGetPayload<{ include: typeof incluirHistoricoItem }>;

const liquidacoesSituacao = {
  select: { valor: true, revogadoEm: true, transacao: { select: { status: true } } },
} as const;
type BaixaSituacao = Prisma.LiquidacaoGetPayload<typeof liquidacoesSituacao>;

function apurarItem(status: string, valorDevido: Prisma.Decimal, baixas: BaixaSituacao[]) {
  const { valorLiquidado, saldoExigivel } = valoresCompromisso({ status, valorOriginal: valorDevido, liquidacoes: baixas });
  const situacao = status === "CANCELADO" ? status : statusObrigacao(valorDevido, valorLiquidado);
  return { valorLiquidado, saldoExigivel, situacao };
}

function mostrarItem(item: ItemHistorico, operacaoFolhaId: string) {
  if (!item.compromisso) throw new Error("Item ativo sem compromisso");
  const { compromisso: c } = item;
  const adotado = c.operacaoId !== operacaoFolhaId;
  const liquidacoesDoItem = [...item.liquidacoes, ...c.liquidacoes];
  const { valorLiquidado, saldoExigivel, situacao } = apurarItem(c.status, item.valorDevido, liquidacoesDoItem);
  const podeCorrigir = situacao === "PENDENTE" && !adotado;
  const podeAlterarVencimento = podeCorrigir && (!c.folhaAgrupadaId || item.liquidacoes.length === 0);
  const baixas = liquidacoesDoItem.flatMap(l => {
    const operacao = l.debitoFolha?.pagamento.operacao ?? l.transacao.operacao;
    return operacao ? [{
      id: operacao.id, numero: operacao.numero, data: l.transacao.data, valor: l.valor,
      ativa: operacao.status === "CONFIRMADA" && liquidacaoConfirmada(l),
    }] : [];
  });
  return {
    id: item.id, vinculoId: item.vinculoId, nome: item.nome, funcao: item.funcao, compromissoId: c.id,
    devido: item.valorDevido.toFixed(2), pago: valorLiquidado.toFixed(2), emAberto: saldoExigivel.toFixed(2),
    vencimento: diaFolha(c.dataVencimento), situacao, adotado, podeCorrigir, podeAlterarVencimento,
    podeRetirar: !liquidacoesDoItem.some(l => (!adotado || l.itemFolhaId === item.id) && liquidacaoConfirmada(l)),
    operacoes: agruparOperacoesHistoricoFolha(baixas),
  };
}

type EstadoRetirada = Pick<ReturnType<typeof mostrarItem>, "devido" | "pago" | "emAberto" | "vencimento" | "operacoes"> & { motivo: string };

function estadoRetirada(item: ItemHistorico) {
  return item.estadoRetirada as EstadoRetirada | null;
}

export async function consultarParcelasFolhaTx(tx: Prisma.TransactionClient, folhaId: string, compromissoId?: string) {
  const parcelas = await tx.$queryRaw<{
    id: string; vencimento: Date; situacao: Prisma.CompromissoFinanceiroGetPayload<object>["status"];
    devido: Prisma.Decimal; pago: Prisma.Decimal; emAberto: Prisma.Decimal; pessoas: number; pendentes: number;
  }[]>`
    WITH itens AS (
      SELECT c.id, c."dataVencimento" vencimento, c.status, i."valorDevido" devido,
        COALESCE((
          SELECT SUM(l.valor) FROM public."Liquidacao" l
          JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId" AND t.status = 'CONFIRMADA'
          WHERE l."compromissoId" = c.id AND l."revogadoEm" IS NULL
            AND (l."itemFolhaId" = i.id OR l."itemFolhaId" IS NULL)
        ), 0) pago
      FROM public."ItemFolhaSalarial" i
      JOIN public."CompromissoFinanceiro" c ON c.id = i."compromissoId"
      WHERE i."folhaId" = ${folhaId} AND i."retiradoEm" IS NULL
        ${compromissoId ? Prisma.sql`AND c.id = ${compromissoId}` : Prisma.empty}
    )
    SELECT id, vencimento, status situacao, SUM(devido) devido, SUM(pago) pago,
      COALESCE(SUM(devido - pago) FILTER (WHERE status <> 'CANCELADO'), 0) "emAberto",
      COUNT(*)::integer pessoas,
      COUNT(*) FILTER (WHERE status <> 'CANCELADO' AND devido > pago)::integer pendentes
    FROM itens GROUP BY id, vencimento, status ORDER BY vencimento, id`;
  return parcelas.map(p => ({
    id: p.id, vencimento: diaFolha(p.vencimento), situacao: p.situacao,
    resumo: { devido: p.devido.toFixed(2), pago: p.pago.toFixed(2), emAberto: p.emAberto.toFixed(2), pessoas: p.pessoas, pendentes: p.pendentes },
  }));
}

function resumirParcelas(parcelas: Awaited<ReturnType<typeof consultarParcelasFolhaTx>>) {
  return {
    devido: somarValores(parcelas.map(p => dinheiro(p.resumo.devido))).toFixed(2),
    pago: somarValores(parcelas.map(p => dinheiro(p.resumo.pago))).toFixed(2),
    emAberto: somarValores(parcelas.map(p => dinheiro(p.resumo.emAberto))).toFixed(2),
  };
}

export async function consultarParcelaFolha(propriedadeId: number, folhaId: string, compromissoId: string) {
  return prisma.$transaction(async tx => {
    const folha = await exigirFolha(tx, folhaId, propriedadeId);
    const [parcela] = await consultarParcelasFolhaTx(tx, folhaId, compromissoId);
    if (!parcela) throw new FinanceiroError("NAO_ENCONTRADO", "Compromisso não encontrado nesta folha");
    const itens = await tx.itemFolhaSalarial.findMany({
      where: { folhaId, compromissoId, retiradoEm: null }, include: incluirHistoricoItem, orderBy: ordemItens,
    });
    return { ...parcela, itens: itens.map(i => mostrarItem(i, folha.operacaoId)) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function apresentarPreparacaoFolha(tx: Prisma.TransactionClient, operacaoId: string) {
  const folha = await tx.folhaSalarial.findUnique({ where: { operacaoId }, select: { id: true, competencia: true } });
  if (!folha) return null;
  return { competencia: diaFolha(folha.competencia).slice(0, 7), ...resumirParcelas(await consultarParcelasFolhaTx(tx, folha.id)) };
}

const motivoConferencia = {
  VALOR_NAO_CONFIRMADO: "Confirme o valor líquido deste mês.",
  VIGENCIA_PARCIAL: "Confira o valor proporcional ao período trabalhado.",
  VINCULO_ENCERRADO: "Confira a data de saída e o valor devido.",
  PERIODO_FECHADO: "O período financeiro está fechado.",
  OBRIGACAO_EXISTENTE: "Confira o compromisso de salário existente antes de criar outro.",
};

export async function consultarFolha(propriedadeId: number, competencia: string, pagina: number, incluirItens: "pagina" | "nenhum" = "pagina") {
  const { inicio, fim } = mesFolha(competencia);
  return prisma.$transaction(async tx => {
    const folha = await tx.folhaSalarial.findUnique({ where: { propriedadeId_competencia: { propriedadeId, competencia: inicio } } });
    const vinculos = await tx.vinculoFuncionario.findMany({
      where: { ...vigenciaNoMes(propriedadeId, inicio, fim), ...(folha ? { itensFolha: { none: { folhaId: folha.id, retiradoEm: null } } } : {}) },
      include: {
        pendenciasRecorrenciaFolha: {
          where: { competencia: inicio, vinculo: { propriedade: { configuracaoRecorrenciaFolha: { habilitada: true } } } },
          select: { motivo: true },
        },
        funcionario: { select: { nome: true } }, remuneracoes: {
        where: { inicio: { lt: fim }, OR: [{ fim: null }, { fim: { gte: inicio } }] },
        orderBy: { inicio: "desc" }, take: 1,
      } }, orderBy: [{ funcionario: { nome: "asc" } }, { id: "asc" }],
    });
    const candidatos = vinculos.map(v => ({
      vinculoId: v.id, nome: v.funcionario.nome, funcao: v.funcao,
      pendenciaRecorrencia: v.pendenciasRecorrenciaFolha[0] ? motivoConferencia[v.pendenciasRecorrenciaFolha[0].motivo] : null,
      remuneracaoBase: v.remuneracoes[0]?.valor.toFixed(2) ?? null, unidade: v.remuneracoes[0]?.unidade ?? null,
    }));
    if (!folha) return { folha: null, candidatos };
    const parcelas = await consultarParcelasFolhaTx(tx, folha.id);
    const resumo = { ...respostaFolha(folha), resumo: resumirParcelas(parcelas), parcelas };
    // A tela carrega a equipe pelo vencimento selecionado, em outra consulta.
    if (incluirItens === "nenhum") return { folha: resumo, candidatos };
    const where = { folhaId: folha.id, retiradoEm: null };
    const [itens, total] = await Promise.all([
      tx.itemFolhaSalarial.findMany({ where, include: incluirHistoricoItem, orderBy: ordemItens, skip: (pagina - 1) * porPaginaFolha, take: porPaginaFolha }),
      tx.itemFolhaSalarial.count({ where }),
    ]);
    return { folha: { ...resumo, itens: itens.map(item => mostrarItem(item, folha.operacaoId)), pagina, porPagina: porPaginaFolha, total }, candidatos };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

/** Sem acesso aos valores, basta calcular a situação dos itens da página.
 * Uma baixa adotada pode estar no compromisso, sem vínculo com o item. */
export async function consultarSituacoesFolha(propriedadeId: number, competencia: string, pagina: number) {
  const { inicio } = mesFolha(competencia);
  return prisma.$transaction(async tx => {
    const folha = await tx.folhaSalarial.findUnique({
      where: { propriedadeId_competencia: { propriedadeId, competencia: inicio } }, select: { id: true },
    });
    if (!folha) return { folha: null, candidatos: [], situacoes: null };

    const where = { folhaId: folha.id, retiradoEm: null };
    const [itens, total] = await Promise.all([
      tx.itemFolhaSalarial.findMany({
        where, orderBy: ordemItens, skip: (pagina - 1) * porPaginaFolha, take: porPaginaFolha,
        select: {
          id: true, nome: true, funcao: true, valorDevido: true, liquidacoes: liquidacoesSituacao,
          compromisso: { select: {
            status: true, dataVencimento: true,
            liquidacoes: { ...liquidacoesSituacao, where: { itemFolhaId: null } },
          } },
        },
      }),
      tx.itemFolhaSalarial.count({ where }),
    ]);
    return { folha: null, candidatos: [], situacoes: {
      pagina, porPagina: porPaginaFolha, total,
      itens: itens.map(({ id, nome, funcao, valorDevido, compromisso, liquidacoes }) => {
        if (!compromisso) throw new Error("Item ativo sem compromisso");
        const { situacao } = apurarItem(compromisso.status, valorDevido, [...liquidacoes, ...compromisso.liquidacoes]);
        return { id, nome, funcao, vencimento: diaFolha(compromisso.dataVencimento), situacao };
      }),
    } };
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
      itensFolha: { none: {} }, operacao: { propriedadeId, status: "CONFIRMADA", tipo: { notIn: [...tiposOperacaoFolha] } },
    },
    include: { ...compromisso.include, operacao: { select: { descricao: true } } }, orderBy: [{ dataVencimento: "desc" }, { seq: "desc" }], take: 100,
  });
  return { itens: itens.map(item => {
    const c = valoresCompromisso(item);
    return { id: c.id, seq: c.seq, vencimento: diaFolha(c.dataVencimento), devido: c.valorOriginal.toFixed(2),
      pago: c.valorLiquidado.toFixed(2), emAberto: c.saldoExigivel.toFixed(2), descricao: item.operacao.descricao };
  }) };
}

async function conferirObrigacoes(tx: Prisma.TransactionClient, contexto: Pick<EscopoFolha, "propriedadeId">, input: ComplementarFolha) {
  const ids = input.itens.flatMap(item => item.compromissoId ? [item.compromissoId] : []);
  if (!ids.length) return new Map<string, Prisma.CompromissoFinanceiroGetPayload<typeof compromisso>>();
  // A liquidação genérica já serializa pela origem. Adotar a obrigação usa a mesma trava.
  await tx.$queryRaw`
    SELECT o.id FROM public."Operacao" o WHERE o."propriedadeId" = ${contexto.propriedadeId} AND EXISTS (
      SELECT 1 FROM public."CompromissoFinanceiro" c WHERE c."operacaoId" = o.id AND c.id IN (${Prisma.join(ids)})
    ) ORDER BY o.id FOR NO KEY UPDATE`;
  const candidatas = await tx.compromissoFinanceiro.findMany({
    where: { id: { in: ids }, tipo: "PAGAR", status: { not: "CANCELADO" }, itensFolha: { none: {} },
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
  return transacaoValidada(tx => registrarItensFolhaTx(tx, contexto, input, destino), { timeout: timeoutEscritaFolha });
}

export async function registrarItensFolhaTx(tx: Prisma.TransactionClient, contexto: { propriedadeId: number; usuarioId: number | null },
  input: ComplementarFolha, destino: { competencia: string } | { folhaId: string }, origem?: "RECORRENCIA",
) {
  const { propriedadeId, usuarioId } = contexto;
  const intencao = hashConfirmacao({ ...input, itens: [...input.itens].sort((a, b) => a.vinculoId.localeCompare(b.vinculoId)), ...contexto, ...destino, ...(origem && { origem }) });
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
  const parcelas = new Map<string, string>();
  for (const vencimento of new Set(itens.filter(i => !i.compromissoId).map(i => i.vencimento))) {
    const parcela = await obterParcelaFolha(tx, folha, vencimento);
    parcelas.set(vencimento, parcela.id);
  }
  await tx.itemFolhaSalarial.createMany({ data: itens.map(item => ({
    folhaId: folha.id, vinculoId: item.vinculoId, compromissoId: item.compromissoId ?? parcelas.get(item.vencimento)!,
    valorDevido: dinheiro(item.devido), parceiroId: item.vinculo.funcionario.parceiroId, nome: item.vinculo.funcionario.nome, funcao: item.vinculo.funcao,
  })) });
  await sincronizarParcelasFolha(tx, [...parcelas.values()]);
  await auditar(tx, { entidade: "FolhaSalarial", entidadeId: folha.id, acao: anterior ? "COMPLEMENTADA" : "PREPARADA", usuarioId,
    depois: { chave: input.chave, intencao, propriedadeId, competencia, operacaoId: folha.operacaoId, vinculos: vinculosAdicionados, origem } });
  return respostaFolha(folha);
}

async function obterParcelaFolha(tx: Prisma.TransactionClient, folha: { id: string; operacaoId: string }, vencimento: string) {
  const dataVencimento = dataFolha(vencimento);
  const anterior = await tx.compromissoFinanceiro.findUnique({
    where: { folhaAgrupadaId_dataVencimento: { folhaAgrupadaId: folha.id, dataVencimento } },
  });
  return anterior ?? tx.compromissoFinanceiro.create({ data: {
    folhaAgrupadaId: folha.id, operacaoId: folha.operacaoId, tipo: "PAGAR",
    dataVencimento, valorOriginal: dinheiro(0), status: "CANCELADO",
  } });
}

async function sincronizarParcelasFolha(tx: Prisma.TransactionClient, ids: string[]) {
  if (!ids.length) return;
  const parcelas = await tx.compromissoFinanceiro.findMany({
    where: { id: { in: ids } }, include: { ...compromisso.include, itensFolha: { select: { valorDevido: true } } },
  });
  for (const parcela of parcelas) {
    const total = valorDentroDaFaixa(somarValores(parcela.itensFolha.map(i => i.valorDevido)));
    const pago = valoresCompromisso(parcela).valorLiquidado;
    await tx.compromissoFinanceiro.update({ where: { id: parcela.id }, data: total.isZero()
      ? { status: "CANCELADO" }
      : { valorOriginal: total, status: statusObrigacao(total, pago) } });
  }
}

async function corrigirItemFolhaTx(tx: Prisma.TransactionClient, contexto: EscopoFolha,
  folha: { id: string; operacaoId: string; competencia: Date }, itemId: string, input: CorrigirItemFolha,
) {
  const item = await tx.itemFolhaSalarial.findFirst({ where: { id: itemId, folhaId: folha.id }, include: incluirHistoricoItem });
  if (!item?.compromisso) throw new FinanceiroError("NAO_ENCONTRADO", "Item ativo não encontrado nesta folha");
  const atual = mostrarItem(item, folha.operacaoId);
  if (atual.adotado) {
    throw new FinanceiroError("CONFLITO", "Retire a obrigação adotada da folha para corrigir pela operação que a originou");
  }
  conferirVersaoItem(input, atual.devido, atual.vencimento);
  if (!atual.podeCorrigir) throw new FinanceiroError("CONFLITO", "Estorne as baixas ativas antes de corrigir este item");

  const devido = dinheiro(input.devido);
  const mudaVencimento = atual.vencimento !== input.vencimento;
  const agrupado = item.compromisso.folhaAgrupadaId === folha.id;
  let compromissoId = item.compromisso.id;
  if (agrupado && mudaVencimento) {
    if (!atual.podeAlterarVencimento) throw new FinanceiroError("CONFLITO", "Este item tem histórico de baixa. Retire o item e inclua novamente com o novo vencimento.");
    compromissoId = (await obterParcelaFolha(tx, folha, input.vencimento)).id;
  }
  if (!agrupado) await tx.compromissoFinanceiro.update({ where: { id: compromissoId }, data: {
    valorOriginal: devido, dataVencimento: dataFolha(input.vencimento), status: "PENDENTE",
  } });
  await tx.itemFolhaSalarial.update({ where: { id: item.id }, data: { compromissoId, valorDevido: devido } });
  if (agrupado) await sincronizarParcelasFolha(tx, [...new Set([item.compromisso.id, compromissoId])]);
  if (!item.valorDevido.eq(devido)) {
    const operacao = await tx.operacao.findUniqueOrThrow({ where: { id: folha.operacaoId }, select: { valorTotal: true } });
    const valorTotal = valorDentroDaFaixa(operacao.valorTotal.minus(item.valorDevido).plus(devido));
    await tx.operacao.update({ where: { id: folha.operacaoId }, data: { valorTotal } });
  }
  await auditar(tx, { entidade: "ItemFolhaSalarial", entidadeId: item.id, acao: "CORRIGIDO", usuarioId: contexto.usuarioId, motivo: input.motivo,
    antes: { devido: atual.devido, vencimento: atual.vencimento, compromissoId: atual.compromissoId },
    depois: { devido, vencimento: input.vencimento, compromissoId } });
  return { id: item.id, devido: devido.toFixed(2), vencimento: input.vencimento, situacao: "PENDENTE" as const };
}

export async function corrigirItemFolha(contexto: EscopoFolha, folhaId: string, itemId: string, input: CorrigirItemFolha) {
  return transacaoValidada(async tx => {
    await travarFinanceiroFolha(tx, contexto.propriedadeId);
    const folha = await exigirFolha(tx, folhaId, contexto.propriedadeId);
    await exigirPeriodoAberto(tx, contexto.propriedadeId, folha.competencia);
    return corrigirItemFolhaTx(tx, contexto, folha, itemId, input);
  }, { timeout: timeoutEscritaFolha });
}

export async function alterarVencimentosFolha(contexto: EscopoFolha, folhaId: string, input: AlterarVencimentosFolha) {
  return transacaoValidada(async tx => {
    await travarFinanceiroFolha(tx, contexto.propriedadeId);
    const folha = await exigirFolha(tx, folhaId, contexto.propriedadeId);
    await exigirPeriodoAberto(tx, contexto.propriedadeId, folha.competencia);
    const itens = [];
    for (const item of input.itens) {
      itens.push(await corrigirItemFolhaTx(tx, contexto, folha, item.itemId, {
        ...item, devido: item.devidoEsperado, vencimento: input.vencimento, motivo: input.motivo,
      }));
    }
    return { itens };
  }, { timeout: timeoutEscritaFolha });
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

    const agrupado = item.compromisso?.folhaAgrupadaId === folha.id;
    if (!atual.adotado) {
      if (!agrupado) await tx.compromissoFinanceiro.update({ where: { id: atual.compromissoId }, data: { status: "CANCELADO" } });
      await tx.operacao.update({ where: { id: folha.operacaoId }, data: { valorTotal: { decrement: dinheiro(atual.devido) } } });
    }
    const retiradoEm = new Date();
    const { devido, pago, emAberto, vencimento, operacoes } = atual;
    const estado: EstadoRetirada = { devido, pago, emAberto, vencimento, operacoes, motivo: input.motivo };
    await tx.itemFolhaSalarial.update({ where: { id: item.id }, data: {
      compromissoId: null, compromissoRetiradoId: atual.compromissoId, retiradoEm, estadoRetirada: estado,
    } });
    if (agrupado) await sincronizarParcelasFolha(tx, [atual.compromissoId]);
    await auditar(tx, { entidade: "ItemFolhaSalarial", entidadeId: item.id, acao: "RETIRADO", usuarioId, motivo: input.motivo,
      antes: atual, depois: { folhaId, compromissoRetiradoId: atual.compromissoId, retiradoEm } });
    return { id: item.id, retiradoEm: retiradoEm.toISOString() };
  }, { timeout: timeoutEscritaFolha });
}

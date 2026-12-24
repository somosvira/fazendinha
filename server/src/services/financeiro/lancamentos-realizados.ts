import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { POR_PAGINA_BALANCO, sqlPaginaBalanco, type OpcoesPaginaBalanco, type ResumoPaginaBalanco } from "./balanco-consulta.js";
import { movimentoRealizado } from "./dashboard.calc.js";
import { incluirClassificacao } from "./classificacao.js";
import { chaveNomeBanco, listarModosFinanceiros, operacoesBancarias, podeExporVinculoBancario } from "./configuracao-gastos.js";
import { transacaoSemDadosSalariais } from "./folha.regras.js";
import { FinanceiroError, valoresCompromisso } from "./regras.js";

const documentos = { select: { tipo: true, numero: true } } as const;
const parceiro = { select: { nome: true } } as const;

const alocacoesFolha = { where: { revogadoEm: null }, select: {
  valor: true, pagamento: { select: { operacao: { select: { id: true, numero: true, categoriaId: true, categoriaNome: true } } } },
} } as const;
const origemDoLancamento = {
  propriedade: { select: { modoFinanceiro: true } },
  movimentos: {
    select: {
      id: true, seq: true, contaId: true, direcao: true, valor: true,
      conta: { select: { nome: true, propriedadeId: true, propriedade: { select: { modoFinanceiro: true } } } },
    },
    orderBy: { seq: "asc" },
  },
  debitosFolha: alocacoesFolha,
  reversaoDe: { select: { tipo: true, debitosFolha: alocacoesFolha } },
} as const;

const classificacaoFolha = {
  where: { revogadoEm: null },
  select: {
    pagamento: { select: { operacao: { select: {
      id: true, status: true, descricao: true, categoriaId: true, categoriaNome: true,
    } } } },
    liquidacoes: {
      where: { revogadoEm: null },
      select: { valor: true, compromisso: { select: { parceiroId: true } }, itemFolha: { select: { nome: true, parceiroId: true } } },
      orderBy: { compromisso: { seq: "asc" } },
    },
  },
  orderBy: { pagamento: { operacao: { numero: "asc" } } },
} as const;

const incluirOrigem = {
  ...origemDoLancamento,
  debitosFolha: classificacaoFolha,
  reversaoDe: { select: { tipo: true, debitosFolha: classificacaoFolha } },
  operacao: { include: { ...incluirClassificacao, documentos, parceiro } },
  parceiro, documentos,
} as const satisfies Prisma.TransacaoFinanceiraInclude;

type TransacaoCompleta = Prisma.TransacaoFinanceiraGetPayload<{ include: typeof incluirOrigem }>;
// As consultas do balanço e do período carregam alocações de folha diferentes.
// Para definir a direção do estorno basta o tipo da transação original.
type TransacaoParaRealizado = Pick<TransacaoCompleta,
  "id" | "seq" | "tipo" | "valorTotal" | "semMovimentoConta" | "propriedade" | "movimentos"
> & { reversaoDe: Pick<TransacaoCompleta, "tipo"> | null };
type Movimento = TransacaoParaRealizado["movimentos"][number];

export function projetarLancamentos<T extends TransacaoParaRealizado>(transacao: T, autorizado = false) {
  const linha = (direcao: Movimento["direcao"], valor: Prisma.Decimal, movimento?: Movimento) => {
    const vinculo = movimento && podeExporVinculoBancario(autorizado, transacao.propriedade.modoFinanceiro, movimento.conta?.propriedade.modoFinanceiro)
      ? movimento : null;
    return { id: movimento?.id ?? transacao.id, seq: movimento?.seq ?? transacao.seq, direcao, valor, transacao, transacaoId: transacao.id,
      contaId: vinculo?.contaId ?? null, movimentoId: vinculo?.id ?? null, conta: vinculo ? { nome: vinculo.conta.nome, propriedadeId: vinculo.conta.propriedadeId } : null };
  };

  if (!transacao.semMovimentoConta) {
    return transacao.movimentos.map(m => linha(m.direcao, m.valor, m));
  }
  const tipo = transacao.reversaoDe?.tipo ?? transacao.tipo;
  if (tipo !== "PAGAMENTO" && tipo !== "RECEBIMENTO") return [];
  const entrada = transacao.tipo === "REVERSAO" ? tipo === "PAGAMENTO" : tipo === "RECEBIMENTO";
  return [linha(entrada ? "ENTRADA" : "SAIDA", transacao.valorTotal)];
}

export async function consultarLancamentosRealizados(
  tx: Pick<Prisma.TransactionClient, "transacaoFinanceira">, propriedadeId: number | null, inicio: Date, fim: Date, autorizado = false, verSalarios = true,
) {
  const transacoes = await tx.transacaoFinanceira.findMany({
    where: { ...(propriedadeId !== null ? { propriedadeId } : {}), data: { gte: inicio, lte: fim }, ...(!verSalarios ? transacaoSemDadosSalariais : {}) },
    include: incluirOrigem,
    orderBy: [{ data: "desc" }, { seq: "asc" }],
  });
  return transacoes.flatMap(transacao => projetarLancamentos(transacao, autorizado));
}

export async function listarRealizadosDoPeriodo(propriedadeId: number | null, inicio: Date, fim: Date, autorizado = false, verSalarios = true) {
  const transacoes = await prisma.transacaoFinanceira.findMany({
    where: { ...(propriedadeId != null ? { propriedadeId } : {}), data: { gte: inicio, lte: fim }, ...(!verSalarios ? transacaoSemDadosSalariais : {}) },
    include: { ...origemDoLancamento, parceiro, operacao: { select: { id: true, numero: true, descricao: true, parceiro } } },
    orderBy: [{ data: "desc" }, { seq: "desc" }],
  });
  const linhas = transacoes.flatMap(transacao => projetarLancamentos(transacao, autorizado));
  return linhas.flatMap(({ transacao, ...linha }) => {
    const realizado = movimentoRealizado({ transacao, ...linha });
    if (!realizado) return [];
    const { id, seq, data, tipo, status, descricao, bancoReferencia, parceiro, operacao, reversaoDe, propriedadeId } = transacao;
    return [{
      ...linha, propriedadeId, id: linha.movimentoId ?? id, seq: linha.movimentoId ? linha.seq : seq,
      campo: realizado.campo, valorRealizado: realizado.valor,
      transacao: { id, seq, data, tipo, status, descricao: descricao ?? operacao?.descricao ?? null, bancoReferencia,
        parceiro: parceiro ?? operacao?.parceiro ?? null, reversaoDe, semMovimentoConta: transacao.semMovimentoConta,
        operacao: operacao ? { id: operacao.id, numero: operacao.numero } : null,
        operacoesFolha: (reversaoDe?.debitosFolha ?? transacao.debitosFolha ?? []).map(d => ({ id: d.pagamento.operacao.id, numero: d.pagamento.operacao.numero, valor: d.valor })),
      },
    }];
  });
}

const tiposBalanco = ["PAGAMENTO", "RECEBIMENTO"] as const;
const temRegistroRealizado = {
  OR: [{ semMovimentoConta: true }, { movimentos: { some: {} } }],
} satisfies Prisma.TransacaoFinanceiraWhereInput;

const operacaoBalanco = {
  select: {
    id: true, numero: true, descricao: true, tipo: true, valorTotal: true, status: true, parceiro, propriedadeId: true,
  },
} as const;

const origemBalanco = {
  id: true, tipo: true, descricao: true, bancoReferencia: true, propriedadeId: true, parceiro,
  operacao: operacaoBalanco, debitosFolha: alocacoesFolha,
  liquidacoes: {
    select: {
      valor: true, debitoFolhaId: true, revogadoEm: true,
      compromisso: {
        select: {
          id: true, operacaoId: true, numeroParcela: true, totalParcelas: true, parcelaImediata: true, valorOriginal: true,
        },
      },
    },
    orderBy: [{ compromisso: { numeroParcela: "asc" } }, { compromisso: { seq: "asc" } }],
  },
} as const satisfies Prisma.TransacaoFinanceiraSelect;

const selecaoBalanco = {
  ...origemBalanco, seq: true, data: true, status: true, valorTotal: true,
  reversaoDe: { select: origemBalanco },
} as const satisfies Prisma.TransacaoFinanceiraSelect;

const ordemBalanco = [{ data: "desc" }, { seq: "desc" }] satisfies Prisma.TransacaoFinanceiraOrderByWithRelationInput[];

type TransacaoBalanco = Prisma.TransacaoFinanceiraGetPayload<{ select: typeof selecaoBalanco }>;

async function exigirEscopoBalanco(tx: Prisma.TransactionClient, propriedadeId: number | null) {
  const modos = Object.values(await listarModosFinanceiros(propriedadeId, tx));
  // Num sítio, ele precisa usar Gastos; em Todos os sítios basta um — as consultas já se limitam aos sítios em Gastos.
  if (propriedadeId != null ? modos[0] !== "GASTOS" : !modos.includes("GASTOS")) {
    throw new FinanceiroError("CONFLITO", "O Balanço está disponível para sítios que usam o modo Gastos.");
  }
}

async function filtroBalanco(tx: Prisma.TransactionClient, propriedadeId: number | null, verSalarios: boolean): Promise<Prisma.TransacaoFinanceiraWhereInput> {
  await exigirEscopoBalanco(tx, propriedadeId);
  return {
    ...(propriedadeId != null ? { propriedadeId } : {}),
    propriedade: { ativo: true, modoFinanceiro: "GASTOS" },
    // Um legado vinculado a conta sem movimento não chegou a movimentar caixa.
    AND: [temRegistroRealizado, ...(!verSalarios ? [transacaoSemDadosSalariais] : [])],
    OR: [
      { tipo: { in: [...tiposBalanco] } },
      { tipo: "REVERSAO", reversaoDe: { tipo: { in: [...tiposBalanco] }, ...temRegistroRealizado } },
    ],
  };
}

function projetarBalanco(transacao: TransacaoBalanco) {
  const origem = transacao.reversaoDe ?? transacao;
  const { tipo } = transacao;
  if (origem.propriedadeId !== transacao.propriedadeId || (origem.tipo !== "PAGAMENTO" && origem.tipo !== "RECEBIMENTO")) return null;
  if (tipo !== "PAGAMENTO" && tipo !== "RECEBIMENTO" && tipo !== "REVERSAO") return null;
  if (origem.operacao && operacoesBancarias.has(origem.operacao.tipo)) return null;

  const entrada = (origem.tipo === "RECEBIMENTO") !== (tipo === "REVERSAO");
  const realizado = movimentoRealizado({ transacao, direcao: entrada ? "ENTRADA" : "SAIDA", valor: transacao.valorTotal });
  if (!realizado) return null;

  const operacao = origem.operacao?.propriedadeId === transacao.propriedadeId ? origem.operacao : null;
  const parcelas = origem.liquidacoes.flatMap(({ compromisso, valor, debitoFolhaId, revogadoEm }) => {
    if (revogadoEm || (!debitoFolhaId && compromisso.operacaoId !== operacao?.id)) return [];
    const { id, numeroParcela, totalParcelas, parcelaImediata, valorOriginal } = compromisso;
    return [{ id, numeroParcela, totalParcelas, parcelaImediata, valorOriginal, valorLiquidado: valor }];
  });
  const { id, seq, data, status, propriedadeId } = transacao;
  return {
    id, seq, data, status, propriedadeId, tipo,
    campo: realizado.campo, valorRealizado: realizado.valor,
    descricao: transacao.descricao ?? origem.descricao ?? operacao?.descricao ?? null,
    bancoReferencia: origem.bancoReferencia, parceiro: origem.parceiro ?? operacao?.parceiro ?? null,
    reversaoDeId: transacao.reversaoDe?.id ?? null, parcelas,
    operacoesFolha: (origem.debitosFolha ?? []).map(d => ({ id: d.pagamento.operacao.id, numero: d.pagamento.operacao.numero, valor: d.valor })),
    operacao: operacao ? { id: operacao.id, numero: operacao.numero, descricao: operacao.descricao, tipo: operacao.tipo, valorTotal: operacao.valorTotal } : null,
  };
}

export async function listarLancamentosBalanco(propriedadeId: number | null, inicio: Date, fim: Date, verSalarios = true) {
  return prisma.$transaction(async tx => {
    const where = await filtroBalanco(tx, propriedadeId, verSalarios);
    const transacoes = await tx.transacaoFinanceira.findMany({
      where: { ...where, data: { gte: inicio, lte: fim } }, select: selecaoBalanco, orderBy: ordemBalanco,
    });
    return transacoes.map(projetarBalanco).filter(linha => linha !== null);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function consultarPaginaBalanco(
  propriedadeId: number | null, inicio: Date, fim: Date, opcoes: OpcoesPaginaBalanco, verSalarios = true,
) {
  return prisma.$transaction(async tx => {
    await exigirEscopoBalanco(tx, propriedadeId);
    const [{ ids, ...resumo }] = await tx.$queryRaw<ResumoPaginaBalanco[]>(sqlPaginaBalanco(propriedadeId, inicio, fim, opcoes, verSalarios));
    const selecionadas = ids.length ? await tx.transacaoFinanceira.findMany({
      where: { id: { in: ids } }, select: selecaoBalanco,
    }) : [];
    const porId = new Map(selecionadas.map(transacao => [transacao.id, transacao]));
    const itens = ids.flatMap(id => {
      const transacao = porId.get(id);
      const item = transacao && projetarBalanco(transacao);
      return item ? [item] : [];
    });
    const bancos = new Map<string, string>();
    for (const banco of resumo.bancos) {
      const chave = chaveNomeBanco(banco);
      const anterior = bancos.get(chave);
      if (!anterior || banco.localeCompare(anterior, "pt-BR") < 0) bancos.set(chave, banco);
    }
    return { ...resumo, bancos: [...bancos.values()], itens, porPagina: POR_PAGINA_BALANCO };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function obterDetalheLancamentoBalanco(propriedadeId: number | null, id: string, verSalarios = true) {
  return prisma.$transaction(async tx => {
    const where = await filtroBalanco(tx, propriedadeId, verSalarios);
    const transacao = await tx.transacaoFinanceira.findFirst({ where: { ...where, id }, select: selecaoBalanco });
    const lancamento = transacao && projetarBalanco(transacao);
    if (!lancamento) throw new FinanceiroError("NAO_ENCONTRADO", "Lançamento não encontrado.");

    const operacaoId = lancamento.operacao?.id;
    const originalId = lancamento.reversaoDeId ?? lancamento.id;
    const relacionamentos = operacaoId
      ? [{ operacaoId }, { reversaoDe: { operacaoId } }]
      : [{ id: originalId }, { reversaoDeId: originalId }];
    const transacoes = await tx.transacaoFinanceira.findMany({
      where: { AND: [where, { propriedadeId: lancamento.propriedadeId, OR: relacionamentos }] },
      select: selecaoBalanco, orderBy: ordemBalanco,
    });
    const historico = transacoes.flatMap(item => {
      const linha = projetarBalanco(item);
      return linha && linha.operacao?.id === operacaoId ? [linha] : [];
    });
    const operacao = (transacao.reversaoDe ?? transacao).operacao;
    if (!operacao || !lancamento.operacao) return { lancamento, historico, operacao: null };

    const compromissos = await tx.compromissoFinanceiro.findMany({
      where: { operacaoId: operacao.id },
      select: {
        status: true, valorOriginal: true,
        liquidacoes: { select: { valor: true, revogadoEm: true, transacao: { select: { status: true } } } },
      },
    });
    const valorRealizado = historico.reduce((total, linha) => total.plus(linha.valorRealizado), new Prisma.Decimal(0));
    const saldoPendente = compromissos.reduce((total, compromisso) => total.plus(valoresCompromisso(compromisso).saldoExigivel), new Prisma.Decimal(0));
    return {
      lancamento, historico,
      operacao: { ...lancamento.operacao, status: operacao.status, valorRealizado, saldoPendente },
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

import { transacaoSemDadosSalariais } from "./folha.regras.js";
import instituicoes from "./dados/instituicoes.json" with { type: "json" };
import { travarContasSaldo } from "./saldo-negativo.js";
import { variacoesPorConta } from "./saldo-conta.js";
import { Prisma, type TransacaoFinanceira } from "@prisma/client";
import { prisma } from "../../db.js";
import type { z } from "zod";
import { auditar, FinanceiroError, traduzirConflitoUnico } from "./regras.js";
import { identidadeBancaria, identidadeBancariaDaAlteracao } from "./contas-semelhantes.calc.js";
import { auditarConfirmacaoContaSemelhanteTx, conferirContasSemelhantesTx, travarCadastroContasTx } from "./contas-semelhantes.js";
import type { contaSchema, patchContaSchema } from "./schemas.js";
import { exigirModoContas, lerConfiguracaoGastosTx, movimentosContaVisiveis, propriedadeComContas } from "./configuracao-gastos.js";

const CONFLITOS = { nome: "Já existe uma conta com este nome nesta propriedade" };

function comResumo<T extends { saldoAbertura: Prisma.Decimal }>(conta: T, variacao?: Prisma.Decimal) {
  return { ...conta, saldoAtual: new Prisma.Decimal(conta.saldoAbertura).plus(variacao ?? 0), temMovimentos: variacao != null };
}

type UltimaOperacao = Pick<TransacaoFinanceira, "id" | "data" | "descricao" | "tipo" | "propriedadeId"> & { contaId: string };

async function ultimasPorConta(tx: Prisma.TransactionClient, contaIds: string[], verSalarios: boolean) {
  const ultimas = new Map<string, Omit<UltimaOperacao, "contaId" | "id">>();
  if (!contaIds.length) return ultimas;
  // A última transação bancária é definida antes da restrição salarial. Quando
  // protegida, a conta fica sem descrição em vez de exibir uma operação anterior.
  const linhas = await tx.$queryRaw<UltimaOperacao[]>(Prisma.sql`
    SELECT DISTINCT ON (m."contaId") m."contaId", t.id, t.data, t.descricao, t.tipo::text AS tipo, t."propriedadeId"
    FROM public."MovimentoConta" m
    JOIN public."TransacaoFinanceira" t ON t.id = m."transacaoId"
    JOIN public."Propriedade" p ON p.id = t."propriedadeId"
    WHERE m."contaId" IN (${Prisma.join(contaIds)}) AND p."modoFinanceiro" = 'CONTAS'
    ORDER BY m."contaId", t.data DESC, m.seq DESC
  `);
  const ids = [...new Set(linhas.map(t => t.id))];
  const permitidas = !verSalarios && ids.length ? new Set((await tx.transacaoFinanceira.findMany({
    where: { id: { in: ids }, ...transacaoSemDadosSalariais }, select: { id: true },
  })).map(t => t.id)) : null;
  for (const { contaId, id, ...operacao } of linhas) {
    if (!permitidas || permitidas.has(id)) ultimas.set(contaId, operacao);
  }
  return ultimas;
}

export async function listarContas(propriedadeId?: number | null, incluirInativas = false, verSalarios = true, incluirUltimaOperacao = true) {
  return prisma.$transaction(async tx => {
    const contas = await tx.contaFinanceira.findMany({
      where: { propriedade: propriedadeComContas, ...(propriedadeId ? { propriedadeId } : {}), ...(!incluirInativas ? { ativo: true } : {}) },
      orderBy: [{ ativo: "desc" }, { ordem: "asc" }, { nome: "asc" }],
    });
    const ids = contas.map(c => c.id);
    const variacoes = await variacoesPorConta(tx, ids);
    const ultimas = incluirUltimaOperacao ? await ultimasPorConta(tx, ids, verSalarios) : null;
    return contas.map(conta => ({
      ...comResumo(conta, variacoes.get(conta.id)),
      ...(ultimas && { ultimaOperacao: ultimas.get(conta.id) ?? null }),
    }));
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function resumoSaldos(propriedadeId?: number | null, verSalarios = true, incluirUltimaOperacao = true) {
  const contas = await listarContas(propriedadeId, false, verSalarios, incluirUltimaOperacao);
  const consideradas = contas.filter((conta) => conta.incluirNoSaldoGeral);
  return {
    saldoGeral: consideradas.reduce((total, conta) => total.plus(conta.saldoAtual), new Prisma.Decimal(0)),
    contas,
  };
}

function validarInstituicao(conta: { tipo: string; instituicao?: string | null }) {
  if (["BANCO", "APLICACAO"].includes(conta.tipo) && !conta.instituicao?.trim()) {
    throw new FinanceiroError("VALIDACAO", "Informe a instituição financeira", "instituicao");
  }
}

/** Resolve somente vínculos explicitamente enviados; texto legado nunca é associado por aproximação. */
function resolverInstituicao<T extends { tipo?: string; instituicao?: string | null; instituicaoIspb?: string | null }>(input: T, tipoEfetivo = input.tipo): T {
  if (tipoEfetivo === "CAIXA" && (input.tipo !== undefined || input.instituicaoIspb !== undefined)) return { ...input, instituicaoIspb: null };
  if (input.instituicaoIspb) {
    const instituicao = instituicoes.find((item) => item.ispb === input.instituicaoIspb);
    if (!instituicao) throw new FinanceiroError("VALIDACAO", "Instituição não encontrada no catálogo", "instituicaoIspb");
    return { ...input, instituicao: instituicao.nome };
  }
  // Uma alteração manual do nome remove o vínculo anterior.
  if (input.instituicao !== undefined && input.instituicaoIspb === undefined) return { ...input, instituicaoIspb: null };
  return input;
}

function validarDadosBancarios(conta: { tipo: string; agencia?: string | null; numeroConta?: string | null; titular?: string | null }) {
  if (conta.tipo !== "BANCO") return;
  if (!conta.agencia?.trim()) throw new FinanceiroError("VALIDACAO", "Informe a agência", "agencia");
  if (!conta.numeroConta?.trim()) throw new FinanceiroError("VALIDACAO", "Informe o número da conta", "numeroConta");
  if (!conta.titular?.trim()) throw new FinanceiroError("VALIDACAO", "Informe o titular", "titular");
  if (/\d/.test(conta.titular)) throw new FinanceiroError("VALIDACAO", "O titular não pode conter números", "titular");
}

export async function criarConta(input: z.infer<typeof contaSchema> & { propriedadeId: number; usuarioId?: number | null }) {
  input = resolverInstituicao(input);
  validarInstituicao(input);
  validarDadosBancarios(input);
  try {
    return await prisma.$transaction(async (tx) => {
      const { usuarioId, confirmacaoContaSemelhante, ...dados } = input;
      exigirModoContas(await lerConfiguracaoGastosTx(tx, dados.propriedadeId));
      await travarCadastroContasTx(tx, dados.propriedadeId);
      const correspondencias = await conferirContasSemelhantesTx(tx, identidadeBancaria(dados), {
        propriedadeId: dados.propriedadeId, usuarioId, token: confirmacaoContaSemelhante,
      });
      const conta = await tx.contaFinanceira.create({ data: dados });
      await auditar(tx, { entidade: "ContaFinanceira", entidadeId: conta.id, acao: "CRIADA", usuarioId, depois: conta });
      await auditarConfirmacaoContaSemelhanteTx(tx, conta, usuarioId, correspondencias);
      return comResumo(conta);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (e) { traduzirConflitoUnico(e, CONFLITOS); }
}

export async function atualizarConta(
  id: string,
  propriedadeId: number,
  input: z.infer<typeof patchContaSchema>,
  usuarioId?: number | null,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      exigirModoContas(await lerConfiguracaoGastosTx(tx, propriedadeId));
      // O cadastro sempre trava o sítio antes da conta.
      await travarCadastroContasTx(tx, propriedadeId);
      await travarContasSaldo(tx, [id], propriedadeId);
      const anterior = await tx.contaFinanceira.findFirst({ where: { id, propriedadeId } });
      if (!anterior) throw new FinanceiroError("NAO_ENCONTRADO", "Conta financeira não encontrada");
      input = resolverInstituicao(input, input.tipo ?? anterior.tipo);
      // Um cadastro antigo incompleto ainda pode ser desativado ou renomeado.
      if (input.tipo !== undefined || input.instituicao !== undefined || input.instituicaoIspb !== undefined) validarInstituicao({ ...anterior, ...input });
      /* Saldo/data de abertura só mudam enquanto a conta não tem movimentos —
       * depois disso o saldo atual derivado do razão perderia a referência. */
      const mexeSaldo = input.saldoAbertura !== undefined && !new Prisma.Decimal(input.saldoAbertura).equals(anterior.saldoAbertura);
      const mexeData = input.dataSaldoAbertura !== undefined && input.dataSaldoAbertura.getTime() !== anterior.dataSaldoAbertura.getTime();
      if (mexeSaldo || mexeData) {
        const movimentos = await tx.movimentoConta.count({ where: { contaId: id } });
        if (movimentos > 0) throw new FinanceiroError("VALIDACAO", "Saldo e data de abertura não podem ser alterados em conta que já possui movimentos", mexeSaldo ? "saldoAbertura" : "dataSaldoAbertura");
      }
      const { confirmacaoContaSemelhante, ...dados } = input;
      const alteracoes = Object.fromEntries(Object.entries(dados).filter(([, valor]) => valor !== undefined));
      const efetiva = { ...anterior, ...alteracoes };
      const correspondencias = await conferirContasSemelhantesTx(tx, identidadeBancariaDaAlteracao(anterior, efetiva), {
        propriedadeId, contaId: id, usuarioId, token: confirmacaoContaSemelhante,
      });
      const conta = await tx.contaFinanceira.update({ where: { id }, data: dados });
      await auditar(tx, { entidade: "ContaFinanceira", entidadeId: id, acao: "ATUALIZADA", usuarioId, antes: anterior, depois: conta });
      await auditarConfirmacaoContaSemelhanteTx(tx, conta, usuarioId, correspondencias);
      const variacoes = await variacoesPorConta(tx, [id]);
      return comResumo(conta, variacoes.get(id));
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (e) { traduzirConflitoUnico(e, CONFLITOS); }
}

const operacoesFolhaNoExtrato = {
  where: { revogadoEm: null },
  select: { valor: true, pagamento: { select: { operacao: { select: { id: true, numero: true } } } } },
} as const;

type OperacaoFolhaExtrato = { valor: Prisma.Decimal; pagamento: { operacao: { id: string; numero: number } } };

function mapearVinculosFolhaExtrato<T extends { transacao: { debitosFolha?: OperacaoFolhaExtrato[]; reversaoDe?: { debitosFolha?: OperacaoFolhaExtrato[] } | null } }>(movimento: T) {
  const { debitosFolha, reversaoDe, ...transacao } = movimento.transacao;
  const { debitosFolha: debitosOriginais, ...original } = reversaoDe ?? {};
  return {
    ...movimento,
    transacao: {
      ...transacao,
      ...(reversaoDe !== undefined ? { reversaoDe: reversaoDe ? original : null } : {}),
      operacoesFolha: (debitosOriginais ?? debitosFolha ?? []).map(d => ({ ...d.pagamento.operacao, valor: d.valor })),
    },
  };
}

export async function listarExtrato(contaId: string, propriedadeId: number | null, inicio?: Date, fim?: Date, verSalarios = true) {
  const contaVisivel = { id: contaId, propriedade: propriedadeComContas, ...(propriedadeId != null ? { propriedadeId } : {}) };
  const conta = await prisma.contaFinanceira.findFirst({ where: contaVisivel });
  if (!conta) throw new FinanceiroError("NAO_ENCONTRADO", "Conta financeira não encontrada");
  const movimentos = await prisma.movimentoConta.findMany({
    where: {
      contaId, conta: contaVisivel,
      transacao: { ...movimentosContaVisiveis.where.transacao, ...(!verSalarios ? transacaoSemDadosSalariais : {}), ...(inicio || fim ? { data: { ...(inicio ? { gte: inicio } : {}), ...(fim ? { lte: fim } : {}) } } : {}) },
    },
    include: { transacao: { include: { parceiro: true, operacao: true, debitosFolha: operacoesFolhaNoExtrato,
      reversaoDe: { select: { id: true, tipo: true, descricao: true, operacaoId: true, debitosFolha: operacoesFolhaNoExtrato } } } } },
    orderBy: [{ transacao: { data: "desc" } }, { seq: "desc" }],
  });
  return movimentos.map(mapearVinculosFolhaExtrato);
}

export async function listarExtratoGeral(propriedadeId: number | null, verSalarios = true) {
  const movimentos = await prisma.movimentoConta.findMany({
    where: { ...movimentosContaVisiveis.where, ...(!verSalarios ? { transacao: { ...movimentosContaVisiveis.where.transacao, ...transacaoSemDadosSalariais } } : {}), conta: { propriedade: propriedadeComContas, ...(propriedadeId != null ? { propriedadeId } : {}) } },
    include: { conta: { select: { id: true, nome: true, instituicao: true, propriedadeId: true } }, transacao: { include: { parceiro: true, operacao: true, debitosFolha: operacoesFolhaNoExtrato,
      reversaoDe: { select: { id: true, tipo: true, descricao: true, operacaoId: true, debitosFolha: operacoesFolhaNoExtrato } } } } },
    orderBy: [{ transacao: { data: "desc" } }, { seq: "desc" }],
  });
  return movimentos.map(mapearVinculosFolhaExtrato);
}

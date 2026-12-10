import { tiposOperacaoFolha, transacaoSemDadosSalariais } from "./folha.regras.js";
import instituicoes from "./dados/instituicoes.json" with { type: "json" };
import { travarContasSaldo } from "./saldo-negativo.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import type { z } from "zod";
import { auditar, FinanceiroError, traduzirConflitoUnico } from "./regras.js";
import { identidadeBancaria, identidadeBancariaDaAlteracao } from "./contas-semelhantes.calc.js";
import { auditarConfirmacaoContaSemelhanteTx, conferirContasSemelhantesTx, travarCadastroContasTx } from "./contas-semelhantes.js";
import type { contaSchema, patchContaSchema } from "./schemas.js";
import { exigirModoContas, lerConfiguracaoGastosTx, movimentosContaVisiveis, propriedadeComContas } from "./configuracao-gastos.js";

const CONFLITOS = { nome: "Já existe uma conta com este nome nesta propriedade" };

type MovimentoSaldo = { direcao: "ENTRADA" | "SAIDA"; valor: Prisma.Decimal };

function comResumo<T extends { saldoAbertura: Prisma.Decimal }>(conta: T, movimentos: MovimentoSaldo[]) {
  const saldoAtual = movimentos.reduce(
    (total, movimento) => total.plus(movimento.direcao === "ENTRADA" ? movimento.valor : movimento.valor.negated()),
    new Prisma.Decimal(conta.saldoAbertura),
  );
  return { ...conta, saldoAtual, temMovimentos: movimentos.length > 0 };
}

export async function listarContas(propriedadeId?: number | null, incluirInativas = false, verSalarios = true) {
  const referencias = verSalarios ? {} : {
    debitosFolha: { select: { id: true }, take: 1 },
    operacao: { select: { tipo: true, compromissos: { where: { itemFolha: { isNot: null } }, take: 1, select: { id: true } } } },
  } as const;
  const contas = await prisma.contaFinanceira.findMany({
    where: { propriedade: propriedadeComContas, ...(propriedadeId ? { propriedadeId } : {}), ...(!incluirInativas ? { ativo: true } : {}) },
    include: {
      movimentos: {
        select: { direcao: true, valor: true, transacao: { select: { ...referencias, data: true, descricao: true, tipo: true, propriedadeId: true, propriedade: { select: { modoFinanceiro: true } } } } },
        orderBy: [{ transacao: { data: "desc" } }, { seq: "desc" }],
      },
    },
    orderBy: [{ ativo: "desc" }, { ordem: "asc" }, { nome: "asc" }],
  });
  return contas.map(({ movimentos, ...conta }) => {
    // O saldo da conta autorizada segue o razão inteiro. Somente o vínculo descritivo depende dos dois sítios.
    const ultima = movimentos.find(m => m.transacao?.propriedade.modoFinanceiro === "CONTAS")?.transacao;
    const salario = !verSalarios && ultima && (
      ultima.debitosFolha?.length || tiposOperacaoFolha.some(tipo => tipo === ultima.operacao?.tipo) || ultima.operacao?.compromissos.length
    );
    const ultimaOperacao = ultima && !salario ? { descricao: ultima.descricao, data: ultima.data, tipo: ultima.tipo, propriedadeId: ultima.propriedadeId } : null;
    return { ...comResumo(conta, movimentos), ultimaOperacao };
  });
}

export async function resumoSaldos(propriedadeId?: number | null, verSalarios = true) {
  const contas = await listarContas(propriedadeId, false, verSalarios);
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
      return comResumo(conta, []);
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
      const movimentos = await tx.movimentoConta.findMany({
        where: { contaId: id },
        select: { direcao: true, valor: true },
      });
      return comResumo(conta, movimentos);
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

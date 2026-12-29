import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({
  variacoes: vi.fn(), ultimas: vi.fn(), permitidas: vi.fn(), movimentosFindMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), create: vi.fn(), count: vi.fn(), auditoria: vi.fn(), transaction: vi.fn(),
  contasFindMany: vi.fn(), propriedade: vi.fn(), configuracao: vi.fn(), executarSql: vi.fn(),
}));

vi.mock("../../db.js", () => {
  const tx = {
    $executeRaw: mocks.executarSql, $queryRaw: mocks.ultimas,
    transacaoFinanceira: { findMany: mocks.permitidas },
    contaFinanceira: { findFirst: mocks.findFirst, findMany: mocks.contasFindMany, update: mocks.update, create: mocks.create },
    movimentoConta: { count: mocks.count, groupBy: mocks.variacoes },
    auditoriaFinanceira: { create: mocks.auditoria },
    propriedade: { findUniqueOrThrow: mocks.propriedade, findUnique: mocks.configuracao },
  };
  mocks.transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
  return { prisma: { contaFinanceira: { findFirst: mocks.findFirst }, movimentoConta: { findMany: mocks.movimentosFindMany }, $transaction: mocks.transaction } };
});

import { atualizarConta, criarConta, listarContas, listarExtrato, listarExtratoGeral, resumoSaldos } from "./contas.js";
import { ContasSemelhantesError } from "./contas-semelhantes.js";
import { FinanceiroError } from "./regras.js";
import { transacaoSemDadosSalariais } from "./folha.regras.js";

const anterior = { id: uid(1), propriedadeId: 1, nome: "Caixa", tipo: "CAIXA", saldoAbertura: new Prisma.Decimal(50), dataSaldoAbertura: new Date("2026-01-01T00:00:00Z"), ativo: true };
const p2002 = (target: string[]) => new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "6", meta: { target } });
const bancaria = {
  ...anterior, id: uid(4), nome: "Custeio", tipo: "BANCO" as const, instituicao: "Banco Horizonte", agencia: "0001",
  numeroConta: "12345", digito: "0" as string | null, titular: "João Silva",
};
const novaBancaria = {
  nome: "Operacional", tipo: "BANCO" as const, instituicao: "Banco Horizonte", agencia: "0001", numeroConta: "12345", digito: "0",
  titular: "João Silva", propriedadeId: 1, saldoAbertura: 25, dataSaldoAbertura: anterior.dataSaldoAbertura, incluirNoSaldoGeral: true, usuarioId: 7,
};

async function obterAviso(tentativa: Promise<unknown>) {
  const erro = await tentativa.catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ContasSemelhantesError);
  return (erro as ContasSemelhantesError).contasSemelhantes;
}

function sinal() {
  let concluir!: () => void;
  const promessa = new Promise<void>((resolver) => { concluir = resolver; });
  return { promessa, concluir };
}

describe("contas financeiras", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue(anterior);
    mocks.update.mockImplementation(async ({ data }) => ({ ...anterior, ...data }));
    mocks.create.mockResolvedValue({ ...anterior, id: uid(3), saldoAbertura: new Prisma.Decimal(25) });
    mocks.movimentosFindMany.mockResolvedValue([]);
    mocks.variacoes.mockResolvedValue([]);
    mocks.ultimas.mockResolvedValue([]);
    mocks.executarSql.mockResolvedValue(0);
    mocks.contasFindMany.mockResolvedValue([]);
    mocks.propriedade.mockResolvedValue({ nome: "Fazenda Horizonte" });
    mocks.configuracao.mockResolvedValue({ modoFinanceiro: "CONTAS", bancosReferencia: [] });
  });

  it("consulta extrato no consolidado e recusa conta fora da propriedade selecionada", async () => {
    await listarExtrato(uid(1), null);
    expect(mocks.findFirst).toHaveBeenLastCalledWith({ where: { id: uid(1), propriedade: { modoFinanceiro: "CONTAS" } } });
    mocks.movimentosFindMany.mockClear();
    mocks.findFirst.mockResolvedValue(null);
    await expect(listarExtrato(uid(1), 2)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(mocks.findFirst).toHaveBeenLastCalledWith({ where: { id: uid(1), propriedadeId: 2, propriedade: { modoFinanceiro: "CONTAS" } } });
    expect(mocks.movimentosFindMany).not.toHaveBeenCalled();
  });

  it("extrato geral filtra pela propriedade da conta e ordena por data e movimento", async () => {
    await listarExtratoGeral(2);
    expect(mocks.movimentosFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { transacao: { propriedade: { modoFinanceiro: "CONTAS" } }, conta: { propriedadeId: 2, propriedade: { modoFinanceiro: "CONTAS" } } }, orderBy: [{ transacao: { data: "desc" } }, { seq: "desc" }] }));
    await listarExtratoGeral(null);
    expect(mocks.movimentosFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { transacao: { propriedade: { modoFinanceiro: "CONTAS" } }, conta: { propriedade: { modoFinanceiro: "CONTAS" } } } }));
  });

  it("inclui a transação revertida (com id, tipo, descrição e operação) nos extratos individual e geral", async () => {
    const transacao = { include: expect.objectContaining({ parceiro: true, operacao: true, reversaoDe: {
      select: expect.objectContaining({ id: true, tipo: true, descricao: true, operacaoId: true }),
    } }) };
    await listarExtrato(uid(1), null);
    expect(mocks.movimentosFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ include: { transacao } }));
    await listarExtratoGeral(null);
    expect(mocks.movimentosFindMany).toHaveBeenLastCalledWith(expect.objectContaining({
      include: { conta: { select: { id: true, nome: true, instituicao: true, propriedadeId: true } }, transacao },
    }));
  });

  it("PATCH só de ativo não toca em nenhum outro campo", async () => {
    const conta = await atualizarConta(uid(1), 1, { ativo: false });
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: uid(1) }, data: { ativo: false } });
    expect(mocks.count).not.toHaveBeenCalled();
    expect(conta).toMatchObject({ ativo: false, saldoAtual: new Prisma.Decimal(50), temMovimentos: false });
  });

  it("recusa alterar saldo de abertura quando a conta tem movimentos", async () => {
    mocks.count.mockResolvedValue(3);
    await expect(atualizarConta(uid(1), 1, { saldoAbertura: 99 })).rejects.toMatchObject({ code: "VALIDACAO", campo: "saldoAbertura" });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("permite alterar data de abertura quando não há movimentos", async () => {
    mocks.count.mockResolvedValue(0);
    await atualizarConta(uid(1), 1, { dataSaldoAbertura: new Date("2026-02-01T00:00:00Z") });
    expect(mocks.update).toHaveBeenCalled();
  });

  it("não consulta movimentos quando o saldo enviado é igual ao atual", async () => {
    await atualizarConta(uid(1), 1, { saldoAbertura: 50, nome: "Caixa 2" });
    expect(mocks.count).not.toHaveBeenCalled();
  });

  it("não encontra conta de outra propriedade", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(atualizarConta(uid(1), 2, { nome: "X" })).rejects.toBeInstanceOf(FinanceiroError);
  });

  it("traduz nome duplicado na propriedade em CONFLITO com campo", async () => {
    mocks.create.mockRejectedValue(p2002(["propriedadeId", "nome"]));
    await expect(criarConta({ nome: "Caixa", tipo: "CAIXA", saldoAbertura: 0, dataSaldoAbertura: new Date(), incluirNoSaldoGeral: true, propriedadeId: 1 }))
      .rejects.toMatchObject({ code: "CONFLITO", campo: "nome" });
  });

  it("criação devolve saldo e indicador de movimentos consistentes", async () => {
    const conta = await criarConta({ nome: "Reserva", tipo: "CAIXA", saldoAbertura: 25, dataSaldoAbertura: new Date(), incluirNoSaldoGeral: true, propriedadeId: 1 });
    expect(conta).toMatchObject({ id: uid(3), saldoAtual: new Prisma.Decimal(25), temMovimentos: false });
  });

  it("exige dados bancários mínimos e recusa número no titular", async () => {
    const base = { nome: "Banco", tipo: "BANCO" as const, instituicao: "Sicoob", saldoAbertura: 0, dataSaldoAbertura: new Date(), incluirNoSaldoGeral: true, propriedadeId: 1 };
    await expect(criarConta(base)).rejects.toMatchObject({ campo: "agencia" });
    await expect(criarConta({ ...base, agencia: "1", numeroConta: "2", titular: "João 2" })).rejects.toMatchObject({ campo: "titular" });
    await criarConta({ ...base, agencia: "1", numeroConta: "2", titular: "João Silva" });
    expect(mocks.create).toHaveBeenCalled();
  });

  it("resolve ISPB explicitamente e rejeita chave desconhecida", async () => {
    const base = { nome: "Aplicação", tipo: "APLICACAO" as const, saldoAbertura: 0, dataSaldoAbertura: new Date(), incluirNoSaldoGeral: true, propriedadeId: 1 };
    await criarConta({ ...base, instituicaoIspb: "00000000", instituicao: "nome adulterado" });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ instituicaoIspb: "00000000", instituicao: "Banco do Brasil S.A." }) }));
    await expect(criarConta({ ...base, instituicaoIspb: "99999999" })).rejects.toMatchObject({ campo: "instituicaoIspb" });
  });

  it("remove o vínculo ao editar nome manualmente e preserva em patch independente", async () => {
    mocks.findFirst.mockResolvedValue({ ...anterior, tipo: "APLICACAO", instituicao: "Banco do Brasil S.A.", instituicaoIspb: "00000000" });
    await atualizarConta(uid(1), 1, { instituicao: "Instituição local" });
    expect(mocks.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { instituicao: "Instituição local", instituicaoIspb: null } }));
    await atualizarConta(uid(1), 1, { ativo: false });
    expect(mocks.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { ativo: false } }));
  });

  it("resume o razão por conta, distingue estorno integral de conta sem histórico e usa uma única leitura consistente", async () => {
    mocks.contasFindMany.mockResolvedValue([anterior, { ...anterior, id: uid(2) }, { ...anterior, id: uid(3) }]);
    mocks.variacoes.mockResolvedValue([
      { contaId: uid(1), direcao: "ENTRADA", _sum: { valor: new Prisma.Decimal("100.12") } },
      { contaId: uid(3), direcao: "SAIDA", _sum: { valor: new Prisma.Decimal("33.68") } },
      { contaId: uid(1), direcao: "SAIDA", _sum: { valor: new Prisma.Decimal("30.10") } },
      { contaId: uid(3), direcao: "ENTRADA", _sum: { valor: new Prisma.Decimal("33.68") } },
    ]);
    const ultima = { descricao: "Estorno", tipo: "REVERSAO", data: anterior.dataSaldoAbertura, propriedadeId: 1 };
    mocks.ultimas.mockResolvedValue([{ id: uid(8), contaId: uid(3), ...ultima }]);
    const [com, sem, estornada] = await listarContas(1, true);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
    expect(mocks.contasFindMany).toHaveBeenCalledWith({
      where: { propriedadeId: 1, propriedade: { modoFinanceiro: "CONTAS" } },
      orderBy: [{ ativo: "desc" }, { ordem: "asc" }, { nome: "asc" }],
    });
    expect(mocks.variacoes).toHaveBeenCalledWith({
      by: ["contaId", "direcao"], where: { contaId: { in: [uid(1), uid(2), uid(3)] } }, _sum: { valor: true },
    });
    const consulta: Prisma.Sql = mocks.ultimas.mock.calls[0][0];
    expect(consulta.sql).toContain('DISTINCT ON (m."contaId")');
    expect(consulta.sql).toContain('ORDER BY m."contaId", t.data DESC, m.seq DESC');
    expect(consulta.values).toEqual([uid(1), uid(2), uid(3)]);
    expect(com.saldoAtual.toString()).toBe("120.02");
    expect(com.temMovimentos).toBe(true);
    expect(com.ultimaOperacao).toBeNull();
    expect(sem.saldoAtual.toNumber()).toBe(50);
    expect(sem.temMovimentos).toBe(false);
    expect(estornada.saldoAtual.toNumber()).toBe(50);
    expect(estornada.temMovimentos).toBe(true);
    expect(estornada.ultimaOperacao).toEqual(ultima);
    expect(mocks.permitidas).not.toHaveBeenCalled();
  });

  it("mantém as contas ativas para liquidação sem ler a última transação na visão geral", async () => {
    mocks.contasFindMany.mockResolvedValue([
      { ...anterior, incluirNoSaldoGeral: true },
      { ...anterior, id: uid(2), propriedadeId: 2, incluirNoSaldoGeral: false },
    ]);
    mocks.variacoes.mockResolvedValue([{ contaId: uid(1), direcao: "SAIDA", _sum: { valor: new Prisma.Decimal(45) } }]);
    const r = await resumoSaldos(null, false, false);
    expect(mocks.contasFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { propriedade: { modoFinanceiro: "CONTAS" }, ativo: true },
    }));
    expect(r.saldoGeral.toString()).toBe("5");
    expect(r.contas.map(c => c.id)).toEqual([uid(1), uid(2)]);
    expect(r.contas[0]).not.toHaveProperty("ultimaOperacao");
    expect(mocks.ultimas).not.toHaveBeenCalled();
    expect(mocks.permitidas).not.toHaveBeenCalled();
  });

  it("restringe a descrição salarial sem ocultar o efeito no saldo nem expor uma operação anterior", async () => {
    mocks.contasFindMany.mockResolvedValue([anterior, { ...anterior, id: uid(2) }]);
    mocks.variacoes.mockResolvedValue([{ contaId: uid(1), direcao: "SAIDA", _sum: { valor: new Prisma.Decimal(45) } }]);
    mocks.ultimas.mockResolvedValue([
      { contaId: uid(1), id: uid(8), descricao: "Folha" },
      { contaId: uid(2), id: uid(9), descricao: "Venda" },
    ]);
    mocks.permitidas.mockResolvedValue([{ id: uid(9) }]);
    const [privada, aberta] = await listarContas(null, false, false);
    expect(mocks.permitidas).toHaveBeenCalledWith({
      where: { id: { in: [uid(8), uid(9)] }, ...transacaoSemDadosSalariais }, select: { id: true },
    });
    expect(privada.ultimaOperacao).toBeNull();
    expect(privada.saldoAtual.toNumber()).toBe(5);
    expect(aberta.ultimaOperacao?.descricao).toBe("Venda");
  });

  it("dispensa todas as consultas do razão quando nenhuma conta atende ao escopo", async () => {
    await expect(listarContas(1)).resolves.toEqual([]);
    expect(mocks.variacoes).not.toHaveBeenCalled();
    expect(mocks.ultimas).not.toHaveBeenCalled();
  });

  it("bloqueia criação e alteração da conta no sítio em modo Gastos", async () => {
    mocks.configuracao.mockResolvedValue({ modoFinanceiro: "GASTOS", bancosReferencia: ["Banco Horizonte"] });
    await expect(criarConta(novaBancaria)).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(atualizarConta(uid(1), 1, { ativo: false })).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.contasFindMany).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("mostra candidata inativa no escopo da escrita e audita a confirmação sem persistir o token", async () => {
    mocks.contasFindMany.mockResolvedValue([{ ...bancaria, ativo: false, digito: null }]);
    const aviso = await obterAviso(criarConta(novaBancaria));
    expect(aviso).toEqual({
      token: expect.stringMatching(/^[a-f0-9]{64}$/), propriedadeNome: "Fazenda Horizonte",
      contas: [{ id: bancaria.id, nome: "Custeio", ativo: false, digito: null, instituicao: "Banco Horizonte", agencia: "0001", numeroConta: "12345", correspondencia: "DIGITO_AUSENTE" }],
    });
    expect(mocks.contasFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ propriedadeId: 1, tipo: "BANCO" }) }));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.auditoria).not.toHaveBeenCalled();
    await criarConta({ ...novaBancaria, confirmacaoContaSemelhante: aviso.token });
    const { usuarioId, ...dados } = novaBancaria;
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.create).toHaveBeenCalledWith({ data: { ...dados, instituicaoIspb: null } });
    expect(mocks.auditoria).toHaveBeenCalledTimes(2);
    expect(mocks.auditoria).toHaveBeenLastCalledWith({ data: expect.objectContaining({
      entidade: "ContaFinanceira", entidadeId: uid(3), acao: "CONFIRMADA_CONTA_SEMELHANTE", usuarioId,
      estadoPosterior: { propriedadeId: 1, correspondencias: [{ id: bancaria.id, correspondencia: "DIGITO_AUSENTE" }] },
    }) });
  });

  it("reapresenta o aviso se a autoria, o sítio, a identidade ou as candidatas mudarem", async () => {
    mocks.contasFindMany.mockResolvedValue([bancaria]);
    const { token } = await obterAviso(criarConta(novaBancaria));
    const enviar = (mudancas: Partial<typeof novaBancaria>) => criarConta({ ...novaBancaria, ...mudancas, confirmacaoContaSemelhante: token });
    for (const mudancas of [{ usuarioId: 8 }, { propriedadeId: 2 }, { digito: "" }]) {
      expect((await obterAviso(enviar(mudancas))).token).not.toBe(token);
    }
    expect((await obterAviso(criarConta({ ...novaBancaria, usuarioId: null, confirmacaoContaSemelhante: token }))).token).not.toBe(token);
    mocks.contasFindMany.mockResolvedValue([{ ...bancaria, ativo: false }, { ...bancaria, id: uid(5), nome: "Nova candidata" }]);
    const reavaliado = await obterAviso(enviar({}));
    expect(reavaliado.token).not.toBe(token);
    expect(reavaliado.contas.map(({ id, ativo }) => [id, ativo])).toEqual([[bancaria.id, false], [uid(5), true]]);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("recusa confirmação desatualizada quando a lista esvazia ou a identidade deixa de se aplicar", async () => {
    mocks.contasFindMany.mockResolvedValueOnce([bancaria]).mockResolvedValue([]);
    const { token: confirmacaoContaSemelhante } = await obterAviso(criarConta(novaBancaria));
    const confirmado = { ...novaBancaria, confirmacaoContaSemelhante };
    for (const dados of [confirmado, { ...confirmado, tipo: "CAIXA" as const }]) {
      await expect(criarConta(dados)).rejects.toMatchObject({
        code: "CONFIRMACAO_CONTA_DESATUALIZADA", message: "A conferência mudou. Revise os dados e tente novamente.",
      });
    }
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.auditoria).not.toHaveBeenCalled();
  });

  it("usa identidade efetiva no PATCH, exclui a própria conta e vincula a confirmação à reativação da conta editada", async () => {
    const alvo = { ...bancaria, id: uid(5), ativo: false };
    mocks.findFirst.mockResolvedValue(alvo);
    mocks.update.mockImplementation(async ({ data }) => ({ ...alvo, ...data }));
    mocks.contasFindMany.mockResolvedValue([bancaria]);
    await atualizarConta(alvo.id, 1, { nome: "Custeio antigo", agencia: "0.001" }, 7);
    expect(mocks.contasFindMany).not.toHaveBeenCalled();
    mocks.update.mockClear();

    const avisoCriacao = await obterAviso(criarConta(novaBancaria));
    const aviso = await obterAviso(atualizarConta(alvo.id, 1, { ativo: true, confirmacaoContaSemelhante: avisoCriacao.token }, 7));
    expect(aviso.token).not.toBe(avisoCriacao.token);
    expect(mocks.contasFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ propriedadeId: 1, id: { not: alvo.id } }) }));
    expect(mocks.update).not.toHaveBeenCalled();
    await atualizarConta(alvo.id, 1, { ativo: true, confirmacaoContaSemelhante: aviso.token }, 7);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: alvo.id }, data: { ativo: true } });
    expect(mocks.executarSql.mock.calls.at(-2)?.[1]).toBe("fin-cadastro-contas:1");
    expect(mocks.executarSql.mock.calls.at(-1)?.[0].join("")).toContain('UPDATE "ContaFinanceira"');
  });

  it("confere uma correção parcial apenas para a conta do sítio efetivo", async () => {
    const alvo = { ...bancaria, id: uid(5), digito: "9" };
    mocks.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(alvo);
    mocks.contasFindMany.mockResolvedValue([bancaria]);
    await expect(atualizarConta(alvo.id, 2, { digito: "0" }, 7)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(mocks.contasFindMany).not.toHaveBeenCalled();
    expect((await obterAviso(atualizarConta(alvo.id, 1, { digito: "0" }, 7))).contas[0].id).toBe(bancaria.id);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("espera a gravação concorrente antes de consultar as candidatas no mesmo sítio", async () => {
    const primeiraNaGravacao = sinal();
    const podeGravar = sinal();
    const chegouNaTrava = sinal();
    const podeConsultar = sinal();
    const candidatas: (typeof bancaria)[] = [];
    let travasCadastro = 0;
    mocks.executarSql.mockImplementation(async (_sql: TemplateStringsArray, chave: string) => {
      if (chave === "fin-cadastro-contas:1" && ++travasCadastro === 2) {
        chegouNaTrava.concluir();
        await podeConsultar.promessa;
      }
      return 0;
    });
    mocks.contasFindMany.mockImplementation(async () => candidatas);
    mocks.create.mockImplementationOnce(async () => {
      primeiraNaGravacao.concluir();
      await podeGravar.promessa;
      candidatas.push(bancaria);
      return bancaria;
    });
    const primeira = criarConta(novaBancaria);
    const segunda = obterAviso(criarConta({ ...novaBancaria, nome: "Segunda conta" }));
    await Promise.all([primeiraNaGravacao.promessa, chegouNaTrava.promessa]);
    expect(mocks.contasFindMany).toHaveBeenCalledTimes(1);
    podeGravar.concluir();
    await primeira;
    podeConsultar.concluir();
    expect((await segunda).contas[0].id).toBe(bancaria.id);
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.auditoria).toHaveBeenCalledOnce();
    expect(mocks.executarSql.mock.calls.map(([, chave]) => chave).filter(chave => chave === "fin-cadastro-contas:1")).toHaveLength(2);
    for (const [, opcoes] of mocks.transaction.mock.calls) expect(opcoes).toEqual({ isolationLevel: "ReadCommitted" });
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import type { PrismaClient } from "@prisma/client";
import { SEM_VINCULO } from "../../src/lib/ids.js";
import { uid } from "../../src/lib/uid.fixture.js";

// O runner é exclusivo do CI externo e usa um banco efêmero por execução.
const qaDatabase = process.env.FINANCE_QA_DATABASE;
const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (process.env.CI !== "true" || !qaDatabase || !/^qa249_test_[a-f0-9]{16}$/.test(qaDatabase) || url.pathname !== `/${qaDatabase}` || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
  throw new Error("Use pnpm --filter rionovo-server test:financeiro:integration");
}
// Injeção de um Prisma REAL apontado para o banco temporário; não simula métodos/queries.
vi.mock("../../src/db.js", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { criarAdaptadorPg } = await import("../../src/lib/adaptador-pg.js");
  return { prisma: new PrismaClient({ adapter: criarAdaptadorPg(process.env.DATABASE_URL!) }) };
});
let db: PrismaClient;
let ops: typeof import("../../src/services/financeiro/operacoes.js");
let drafts: typeof import("../../src/services/financeiro/rascunhos.js");
let accounts: typeof import("../../src/services/financeiro/contas.js");
let stock: typeof import("../../src/services/estoque/estoque.js");
let schema: typeof import("../../src/services/financeiro/schemas.js");
let pid: number, accountId: string, partnerId: string, productId: string, userId: number, centroConsumoId: string;
let serial = 0;
const data = new Date("2026-09-01T12:00:00Z");
const evidence: unknown[] = [];

beforeAll(async () => {
  db = (await import("../../src/db.js")).prisma;
  ops = await import("../../src/services/financeiro/operacoes.js");
  drafts = await import("../../src/services/financeiro/rascunhos.js");
  accounts = await import("../../src/services/financeiro/contas.js");
  stock = await import("../../src/services/estoque/estoque.js");
  schema = await import("../../src/services/financeiro/schemas.js");
  const rows = await db.$queryRaw<{ name: string }[]>`SELECT current_database()::text AS name`;
  expect(rows[0].name).toBe(qaDatabase);
});
beforeEach(async () => {
  serial++;
  pid = (await db.propriedade.create({ data: { nome: `QA propriedade ${serial}` } })).id;
  accountId = (await db.contaFinanceira.create({ data: { nome: "Banco QA", tipo: "BANCO", propriedadeId: pid, saldoAbertura: 1000, dataSaldoAbertura: data } })).id;
  partnerId = (await db.parceiro.create({ data: { nome: `Parceiro ${serial}`, papeis: { create: [{ papel: "FORNECEDOR" }, { papel: "CLIENTE" }] } } })).id;
  // Todo produto tem categoria; se ele entra no estoque quem decide é o tipo da operação.
  productId = (await db.produto.create({ data: { nome: `Produto ${serial}`, unidade: "KG", categoria: { create: { nome: `Insumos QA ${serial}` } } } })).id;
  // Consumo direto não vai para o estoque: o custo precisa de um centro.
  centroConsumoId = (await db.centroCusto.create({ data: { nome: `Consumo direto ${serial}` } })).id;
  userId = (await db.usuario.create({ data: { nome: "QA", email: `qa${serial}@example.test`, papel: "gestor", abas: [], flags: [] } })).id;
});
afterAll(async () => {
  writeFileSync(join(process.env.FINANCE_QA_REPORT_DIR!, "estados.json"), JSON.stringify(evidence, null, 2));
  await db?.$disconnect();
});
function input(condicao = "A_PRAZO", tipo = "COMPRA_ESTOQUE") {
  return { ...schema.operacaoSchema.parse({
    tipo, data, descricao: "Compra QA 10 kg", parceiroId: partnerId,
    ...(["INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"].includes(tipo) ? { documentacaoValor: { referencia: "FIXTURE_QA_VALOR", evidencia: "Valor fictício declarado e comprovado pelo caso de teste" } } : {}),
    ...(tipo === "COMPRA_CONSUMO_DIRETO" ? { centroCustoId: centroConsumoId } : {}),
    itens: tipo === "SERVICO" ? [] : [{ produtoId: productId, descricao: "Produto QA", quantidade: 10, unidade: "kg", valorUnitario: 10, estocavel: true }],
    valorTotal: 100,
    financeiro: condicao === "SEM_EFEITO_FINANCEIRO" ? { condicao } : condicao === "A_VISTA" ? { condicao, contaId: accountId } : condicao === "PARCIAL" ? { condicao, contaId: accountId, valorPago: 40, parcelas: [{ valor: 60, dataVencimento: "2026-10-01" }] } : { condicao, parcelas: [{ valor: 100, dataVencimento: "2026-10-01" }] },
  }), propriedadeId: pid, usuarioId: userId };
}
async function snapshot(label: string) {
  const state = {
    saldoConta: Number((await accounts.listarContas(pid, true))[0].saldoAtual),
    saldoEstoque: (await stock.listarSaldos({ propriedadeId: pid })).find(p => p.produtoId === productId)?.saldo ?? 0,
    operacoes: await db.operacao.findMany({ where: { propriedadeId: pid }, include: { itens: true, compromissos: { include: { liquidacoes: true } }, transacoes: { include: { movimentos: true } }, movimentosEstoque: true, documentos: true }, orderBy: { id: "asc" } }),
    rascunhos: await db.rascunhoOperacao.findMany({ where: { propriedadeId: pid }, include: { documentos: true } }),
    auditoria: await db.auditoriaFinanceira.findMany({ where: { usuarioId: userId } }),
  };
  evidence.push({ caso: serial, label, state });
  return state;
}
async function pay(id: string, valor: number) { return ops.liquidarCompromisso(id, { data, valor, contaId: accountId, usuarioId: userId }); }

// Falha REAL do PostgreSQL, depois de operação, itens, estoque e dinheiro terem
// sido inseridos. Não substitui Prisma, serviços ou $transaction por mocks.
async function failAudit(action: () => Promise<unknown>) {
  await db.$executeRawUnsafe(`CREATE FUNCTION qa249_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'QA249_FALHA_INDUZIDA'; END $$`);
  await db.$executeRawUnsafe(`CREATE TRIGGER qa249_fail BEFORE INSERT ON "AuditoriaFinanceira" FOR EACH ROW EXECUTE FUNCTION qa249_fail()`);
  try { await expect(action()).rejects.toThrow("QA249_FALHA_INDUZIDA"); }
  finally {
    await db.$executeRawUnsafe(`DROP TRIGGER qa249_fail ON "AuditoriaFinanceira"`);
    await db.$executeRawUnsafe(`DROP FUNCTION qa249_fail()`);
  }
}

describe("#249 — regras reais Financeiro/Estoque", () => {
  it("mantém o gasto, as três parcelas e o estoque quando os pagamentos dispensam conta", async () => {
    const { alterarConfiguracaoGastos, obterConfiguracaoGastos } = await import("../../src/services/financeiro/configuracao-gastos.js");
    const { obterDashboard } = await import("../../src/services/financeiro/dashboard.js");
    const { analisarCategorias } = await import("../../src/services/financeiro/analise-categorias.js");
    await alterarConfiguracaoGastos(pid, { versaoEsperada: (await obterConfiguracaoGastos(pid)).versao, modo: "GASTOS", bancos: ["Sicoob"] }, userId);
    const base = input();
    const compra = await ops.criarOperacao({
      ...base, valorTotal: 3000, itens: [{ ...base.itens[0], valorUnitario: 300, valorTotal: 3000 }],
      financeiro: { condicao: "PARCIAL", valorPago: 1000, parcelas: [
        { valor: 1000, dataVencimento: new Date("2026-10-01") },
        { valor: 1000, dataVencimento: new Date("2026-11-01") },
      ] },
    });
    const parcelas = [...compra.compromissos].sort((a, b) => a.numeroParcela! - b.numeroParcela!);
    expect(parcelas.map(p => [p.numeroParcela, p.totalParcelas, p.status, Number(p.valorOriginal)])).toEqual([
      [1, 3, "LIQUIDADO", 1000], [2, 3, "PENDENTE", 1000], [3, 3, "PENDENTE", 1000],
    ]);
    expect(compra.transacoes).toHaveLength(1);
    expect(compra.transacoes[0]).toMatchObject({ semMovimentoConta: true, bancoReferencia: null, movimentos: [] });
    const resumo = async () => {
      const d = await obterDashboard(pid, new Date("2026-09-01"), new Date("2026-11-30"));
      expect(Number(d.gastosContratados)).toBe(3000);
      return [Number(d.realizado.saidas), Number(d.compromissos.aPagar), d.saldoGeral, d.base.transacoes.semMovimentos];
    };
    expect(await resumo()).toEqual([1000, 2000, null, 0]);
    const baixa = { propriedadeId: pid, usuarioId: userId, data: new Date("2026-10-01"), valor: 1000, bancoReferencia: "Sicoob", chave: uid(901) };
    const segunda = await ops.liquidarCompromisso(parcelas[1].id, baixa);
    expect((await ops.liquidarCompromisso(parcelas[1].id, baixa)).id).toBe(segunda.id);
    expect(segunda.bancoReferencia).toBe("Sicoob");
    expect(await resumo()).toEqual([2000, 1000, null, 0]);
    await ops.liquidarCompromisso(parcelas[2].id, { propriedadeId: pid, usuarioId: userId, data: new Date("2026-11-01"), valor: 1000 });
    expect(await resumo()).toEqual([3000, 0, null, 0]);
    const periodo = { inicio: "2026-09-01", fim: "2026-11-30" };
    expect((await analisarCategorias({ ...periodo, base: "compras" }, pid)).total).toBe("3000.00");
    expect((await analisarCategorias({ ...periodo, base: "pagamentos" }, pid)).total).toBe("3000.00");
    await alterarConfiguracaoGastos(pid, { versaoEsperada: (await obterConfiguracaoGastos(pid)).versao, modo: "CONTAS" }, userId);
    const inversa = await ops.estornarTransacao(segunda.id, "Pagamento corrigido", { propriedadeId: pid, usuarioId: userId });
    expect(inversa).toMatchObject({ semMovimentoConta: true, reversaoDeId: segunda.id, movimentos: [] });
    expect(await db.compromissoFinanceiro.findUniqueOrThrow({ where: { id: parcelas[1].id } })).toMatchObject({ status: "PENDENTE" });
    expect(await db.movimentoConta.count({ where: { transacao: { propriedadeId: pid } } })).toBe(0);
    expect(await db.movimentoEstoque.count({ where: { operacaoId: compra.id } })).toBe(1);
  });
  it("serializa edições divergentes da mesma configuração e audita uma única gravação", async () => {
    const { alterarConfiguracaoGastos, obterConfiguracaoGastos } = await import("../../src/services/financeiro/configuracao-gastos.js");
    const { versao } = await obterConfiguracaoGastos(pid);
    const proposta = { versaoEsperada: versao, modo: "GASTOS" as const, bancos: ["Sicoob"] };
    const resultados = await Promise.allSettled([
      alterarConfiguracaoGastos(pid, proposta, userId),
      alterarConfiguracaoGastos(pid, { ...proposta, bancos: ["Sicredi"] }, userId),
    ]);
    expect(resultados.filter(item => item.status === "fulfilled")).toHaveLength(1);
    expect(resultados.find(item => item.status === "rejected")).toMatchObject({ reason: { code: "CONFLITO" } });
    const salva = await obterConfiguracaoGastos(pid);
    await expect(alterarConfiguracaoGastos(pid, { ...proposta, bancos: salva.bancos }, userId)).resolves.toEqual(salva);
    await expect(alterarConfiguracaoGastos(pid, { versaoEsperada: versao, modo: "CONTAS" }, userId)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(await db.auditoriaFinanceira.count({ where: { entidade: "Propriedade", entidadeId: String(pid), acao: "CONFIGURACAO_FINANCEIRA_ATUALIZADA" } })).toBe(1);
  });
  it("preserva o saldo integral de uma conta autorizada e oculta o vínculo de outro sítio em Gastos", async () => {
    const { gerarRelatorioGerencial } = await import("../../src/services/relatorio-gerencial.js");
    const outro = await db.propriedade.create({ data: { nome: "Sítio do pagamento histórico", modoFinanceiro: "CONTAS" } });
    const transacao = await db.transacaoFinanceira.create({ data: {
      tipo: "PAGAMENTO", propriedadeId: outro.id, data, valorTotal: 100, descricao: "Frete de outro sítio",
      movimentos: { create: { contaId: accountId, direcao: "SAIDA", valor: 100 } },
    } });
    expect((await accounts.listarExtrato(accountId, pid)).map(m => m.transacaoId)).toContain(transacao.id);
    await db.propriedade.update({ where: { id: outro.id }, data: { modoFinanceiro: "GASTOS" } });
    expect(await accounts.listarExtrato(accountId, pid)).toEqual([]);
    expect((await accounts.listarExtratoGeral(null)).some(m => m.transacaoId === transacao.id)).toBe(false);
    const [conta] = await accounts.listarContas(pid);
    expect(conta.ultimaOperacao).toBeNull();
    expect(conta.saldoAtual.toNumber()).toBe(900);
    const gerencial = await gerarRelatorioGerencial({ inicio: "2026-09-01", fim: "2026-09-30", regime: "realizado" }, pid);
    expect(gerencial.resumo.saldoContasFinal).toBe(900);
    expect(gerencial.resumo.saidas).toBe(0);
  });

  it("pagina o Balanço no PostgreSQL mantendo totais, série e filtros do período", async () => {
    const { consultarPaginaBalanco } = await import("../../src/services/financeiro/lancamentos-realizados.js");
    await db.propriedade.update({ where: { id: pid }, data: { modoFinanceiro: "GASTOS", bancosReferencia: ["Sicoob"] } });
    const inicio = new Date("2026-09-01T00:00:00Z");
    const fim = new Date("2026-09-30T23:59:59.999Z");
    const pagamentos = Array.from({ length: 17 }, (_, i) => ({
      tipo: "PAGAMENTO" as const, propriedadeId: pid, data: inicio, semMovimentoConta: true,
      descricao: "Compra de ração", bancoReferencia: i % 2 ? "SICOOB" : "Sicoob", valorTotal: i + 1,
    }));
    await db.transacaoFinanceira.createMany({ data: [
      ...pagamentos,
      { tipo: "RECEBIMENTO", propriedadeId: pid, data: fim, semMovimentoConta: true, descricao: "Venda de leite", valorTotal: "200.35" },
    ] });

    const filtros = { busca: "racao", banco: "banco:Sicoob", ordem: "valor" as const, direcao: "desc" as const };
    const primeira = await consultarPaginaBalanco(pid, inicio, fim, { ...filtros, pagina: 1 });
    const segunda = await consultarPaginaBalanco(pid, inicio, fim, { ...filtros, pagina: 2 });
    expect(primeira).toMatchObject({ total: 17, totalPeriodo: 18, porPagina: 15, pagina: 1 });
    expect(primeira.bancos.map(chave => chave.toLowerCase()).sort()).toEqual(["banco:sicoob", "sem-banco"]);
    expect(new Set(primeira.itens.map(item => item.bancoReferencia))).toEqual(new Set(["Sicoob", "SICOOB"]));
    expect(primeira.itens).toHaveLength(15);
    expect(segunda.itens.map(linha => Number(linha.valorRealizado))).toEqual([16, 17]);
    expect(Number(primeira.totais.saidas)).toBe(153);
    expect(Number(primeira.totais.entradas)).toBe(0);
    expect(segunda.totais).toEqual(primeira.totais);
    expect(segunda.serie).toEqual(primeira.serie);
    expect(segunda.serie.reduce((soma, ponto) => soma + Number(ponto.saidas), 0)).toBe(153);
    expect(new Set([...primeira.itens, ...segunda.itens].map(item => item.id)).size).toBe(17);

    const foco = await consultarPaginaBalanco(pid, inicio, fim, { ...filtros, pagina: 1, linha: segunda.itens[1].id });
    expect(foco.pagina).toBe(2);
    expect(foco.itens.map(item => item.id)).toEqual(segunda.itens.map(item => item.id));
    const ultimaLinhaDaPrimeira = primeira.itens[14].id;
    await db.transacaoFinanceira.create({ data: { ...pagamentos[0], valorTotal: "0.50" } });
    const deslocada = await consultarPaginaBalanco(pid, inicio, fim, { ...filtros, pagina: 1, linha: ultimaLinhaDaPrimeira });
    expect(deslocada.pagina).toBe(2);
    expect(deslocada.itens[0].id).toBe(ultimaLinhaDaPrimeira);
    const somenteLeite = await consultarPaginaBalanco(pid, inicio, fim, { pagina: 2, banco: "sem-banco", tipo: "RECEBIMENTO" });
    expect(somenteLeite).toMatchObject({ pagina: 1, total: 1 });
    expect(Number(somenteLeite.totais.entradas)).toBe(200.35);
    expect(Number(somenteLeite.totais.saidas)).toBe(0);
  });
  it("compra de animal paga no ato mantém a ficha do rebanho e o pagamento sem conta", async () => {
    const { alterarConfiguracaoGastos, obterConfiguracaoGastos } = await import("../../src/services/financeiro/configuracao-gastos.js");
    await alterarConfiguracaoGastos(pid, { versaoEsperada: (await obterConfiguracaoGastos(pid)).versao, modo: "GASTOS", bancos: [] }, userId);
    const categoria = await db.categoria.create({ data: { nome: `Novilhas QA ${serial}` } });
    const entrada = schema.operacaoSchema.parse({
      tipo: "COMPRA_ANIMAIS", precoAnimais: "KG", data, descricao: "Compra de novilha", parceiroId: partnerId, centroCustoId: centroConsumoId,
      itens: [{ descricao: "Novilha", quantidade: 300, unidade: "kg", valorTotal: 3000, categoriaId: categoria.id,
        animal: { brinco: `QA-GASTOS-${serial}`, sexo: "F", dataNascimento: "2024-03-01", aptidao: "CORTE", pesoEntradaKg: 300 } }],
      financeiro: { condicao: "A_VISTA" },
    });
    const compra = await ops.criarOperacao({ ...entrada, propriedadeId: pid, usuarioId: userId });
    const ficha = await ops.obterOperacao(compra.id, pid);
    expect(ficha.itens[0].animal?.brinco).toBe(`QA-GASTOS-${serial}`);
    expect(ficha.movimentosEstoque).toHaveLength(0);
    expect(ficha.transacoes).toHaveLength(1);
    expect(ficha.transacoes[0]).toMatchObject({ semMovimentoConta: true, bancoReferencia: null, movimentos: [] });
    expect(ficha.compromissos).toHaveLength(1);
    expect(ficha.compromissos[0]).toMatchObject({ status: "LIQUIDADO", parcelaImediata: true });
    expect(Number(ficha.compromissos[0].valorOriginal)).toBe(3000);
  });
  it("reenvios simultâneos de um pagamento avulso geram um único gasto e conservam lançamentos intencionais distintos", async () => {
    const { alterarConfiguracaoGastos, obterConfiguracaoGastos } = await import("../../src/services/financeiro/configuracao-gastos.js");
    await alterarConfiguracaoGastos(pid, { versaoEsperada: (await obterConfiguracaoGastos(pid)).versao, modo: "GASTOS", bancos: [] }, userId);
    const avulso = { tipo: "PAGAMENTO" as const, propriedadeId: pid, usuarioId: userId, data, valor: 200, descricao: "Frete avulso", chave: uid(910) };
    const [primeiro, repetido] = await Promise.all([ops.criarTransacaoAvulsa(avulso), ops.criarTransacaoAvulsa(avulso)]);
    expect(repetido.id).toBe(primeiro.id);
    await expect(ops.criarTransacaoAvulsa({ ...avulso, valor: 250 })).rejects.toThrow("Chave de reenvio");
    expect((await ops.criarTransacaoAvulsa({ ...avulso, chave: uid(911) })).id).not.toBe(primeiro.id);
    expect(await db.transacaoFinanceira.count({ where: { propriedadeId: pid, semMovimentoConta: true } })).toBe(2);
    expect(await ops.listarTransacoesAvulsasGastos(pid, { pagina: 2, busca: "FRETE" })).toMatchObject({ itens: [], total: 2 });
    const detalhe = await ops.listarTransacoesAvulsasGastos(pid, { pagina: 1, transacao: primeiro.id });
    expect(detalhe).toMatchObject({ itens: [{ id: primeiro.id }], total: 1 });
  });
  it("compra à vista cria entrada, pagamento e vínculos coerentes", async () => {
    await snapshot("antes");
    const op = await ops.criarOperacao(input("A_VISTA"));
    const state = await snapshot("confirmada");
    expect(state.saldoConta).toBe(900); expect(state.saldoEstoque).toBe(10);
    expect(op.compromissos).toHaveLength(0);
    expect(op.movimentosEstoque).toHaveLength(1);
    expect(op.movimentosEstoque[0]).toMatchObject({ operacaoId: op.id, itemOperacaoId: op.itens[0].id, propriedadeId: pid, origem: "COMPRA" });
    expect(Number(op.movimentosEstoque[0].quantidade)).toBe(10);
    expect(Number(op.movimentosEstoque[0].custoUnitario)).toBe(10);
    expect(Number(op.movimentosEstoque[0].valorTotal)).toBe(100);
    expect(op.itens[0].unidade).toBe("kg");
  });
  it("compra a prazo e duas liquidações não duplicam estoque", async () => {
    await snapshot("antes"); const op = await ops.criarOperacao(input());
    expect((await snapshot("a prazo")).saldoConta).toBe(1000);
    await pay(op.compromissos[0].id, 40);
    expect((await snapshot("liquidação parcial")).saldoConta).toBe(960);
    await pay(op.compromissos[0].id, 60);
    const state = await snapshot("quitada");
    expect(state.saldoConta).toBe(900); expect(state.saldoEstoque).toBe(10);
    expect(state.operacoes[0].movimentosEstoque).toHaveLength(1);
    expect(state.operacoes[0].compromissos[0]).toMatchObject({ status: "LIQUIDADO" });
    expect(state.operacoes[0].compromissos[0].liquidacoes).toHaveLength(2);
  });
  it("pagamento parcial imediato cria compromisso apenas pelo restante", async () => {
    await snapshot("antes"); const op = await ops.criarOperacao(input("PARCIAL"));
    const state = await snapshot("parcial");
    expect(state.saldoConta).toBe(960); expect(state.saldoEstoque).toBe(10);
    expect(Number(op.compromissos[0].valorOriginal)).toBe(60);
  });
  it.each(["SERVICO", "COMPRA_CONSUMO_DIRETO"])("%s não altera estoque", async tipo => {
    await snapshot("antes"); await ops.criarOperacao(input("A_VISTA", tipo));
    const state = await snapshot("confirmada");
    expect(state.saldoConta).toBe(900); expect(state.saldoEstoque).toBe(0);
    expect(state.operacoes[0].movimentosEstoque).toHaveLength(0);
  });
  it.each(["INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"])("%s documentado não cria efeito financeiro", async tipo => {
    await snapshot("antes"); await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", tipo));
    const state = await snapshot("confirmada");
    expect(state.saldoConta).toBe(1000); expect(state.saldoEstoque).toBe(10);
    expect(state.operacoes[0].transacoes).toHaveLength(0); expect(state.operacoes[0].compromissos).toHaveLength(0);
  });
  it("AJUSTE_ESTOQUE pelo Financeiro não pode substituir a conferência e reprecificar o saldo", async () => {
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    const antes = await snapshot("saldo documentado antes do ajuste alternativo");
    await expect(ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "AJUSTE_ESTOQUE")))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "tipo" });
    expect(await snapshot("ajuste alternativo recusado")).toEqual(antes);
  });
  it("rascunho não produz efeitos e confirmação promove documentos", async () => {
    const before = await snapshot("antes");
    const draft = await drafts.salvarRascunho({ propriedadeId: pid, usuarioId: userId, dados: { operacao: JSON.parse(JSON.stringify(input("A_VISTA"))) } });
    await db.documentoFinanceiro.create({ data: { nome: "Nota QA", tipo: "NOTA_FISCAL", rascunhoId: draft.id } });
    const saved = await snapshot("rascunho");
    expect(saved.operacoes).toEqual(before.operacoes); expect(saved.saldoConta).toBe(1000); expect(saved.saldoEstoque).toBe(0);
    const op = await drafts.confirmarRascunho(pid, userId, draft.versao);
    const final = await snapshot("confirmada");
    expect(final.rascunhos).toHaveLength(0); expect(final.saldoEstoque).toBe(10); expect(final.saldoConta).toBe(900);
    expect(op.documentos).toHaveLength(1);
  });
  it("falha após efeitos físicos/financeiros faz rollback completo", async () => {
    const before = await snapshot("antes");
    await failAudit(() => ops.criarOperacao(input("PARCIAL")));
    expect(await snapshot("após falha")).toEqual(before);
  });
  it("falha ao confirmar preserva rascunho e documento para nova tentativa", async () => {
    const draft = await drafts.salvarRascunho({ propriedadeId: pid, usuarioId: userId, dados: { operacao: JSON.parse(JSON.stringify(input("PARCIAL"))) } });
    await db.documentoFinanceiro.create({ data: { nome: "Nota QA", tipo: "NOTA_FISCAL", rascunhoId: draft.id } });
    const before = await snapshot("rascunho antes");
    await failAudit(() => drafts.confirmarRascunho(pid, userId, draft.versao));
    expect(await snapshot("rascunho após falha")).toEqual(before);
    await drafts.confirmarRascunho(pid, userId, draft.versao);
    expect((await snapshot("nova tentativa")).operacoes).toHaveLength(1);
  });
  it("liquidação acima do restante não deixa pagamento parcial persistido", async () => {
    const op = await ops.criarOperacao(input()); await pay(op.compromissos[0].id, 40);
    const before = await snapshot("parcial");
    await expect(pay(op.compromissos[0].id, 61)).rejects.toThrow("excede");
    expect(await snapshot("rejeitada")).toEqual(before);
  });
  it.each(["A_VISTA", "A_PRAZO", "PARCIAL"])("cancelamento %s neutraliza estoque e dinheiro sem apagar histórico", async condicao => {
    await snapshot("antes"); const op = await ops.criarOperacao(input(condicao)); await snapshot("confirmada");
    await ops.estornarOperacao(op.id, "Cancelamento QA", { propriedadeId: pid, usuarioId: userId });
    const state = await snapshot("cancelada");
    expect.soft(state.saldoConta).toBe(1000); expect.soft(state.saldoEstoque).toBe(0);
    expect(state.operacoes[0].status).toBe("CANCELADA");
    expect(state.operacoes[0].movimentosEstoque).toHaveLength(2);
    expect(state.operacoes[0].movimentosEstoque.some(m => m.reversaoDeId === op.movimentosEstoque[0].id)).toBe(true);
    expect(state.operacoes[0].compromissos.every(c => c.status === "CANCELADO")).toBe(true);
  });
  it("estorno repetido é recusado sem gerar novos efeitos", async () => {
    const op = await ops.criarOperacao(input("A_VISTA")); await ops.estornarOperacao(op.id, "Primeiro estorno", { propriedadeId: pid, usuarioId: userId });
    const before = await snapshot("primeiro estorno");
    await expect(ops.estornarOperacao(op.id, "Segundo estorno", { propriedadeId: pid, usuarioId: userId })).rejects.toThrow("já foi cancelada");
    expect(await snapshot("repetição recusada")).toEqual(before);
  });
  it("estorno de liquidação reabre compromisso e preserva vínculo histórico", async () => {
    const op = await ops.criarOperacao(input()); const tx = await pay(op.compromissos[0].id, 100);
    const before = await snapshot("liquidada");
    await ops.estornarTransacao(tx.id, "Estorno QA", { propriedadeId: pid, usuarioId: userId });
    const after = await snapshot("liquidação estornada");
    expect(after.saldoConta).toBe(1000); expect(after.saldoEstoque).toBe(10);
    expect(after.operacoes[0].compromissos[0].status).toBe("PENDENTE");
    expect(after.operacoes[0].compromissos[0].liquidacoes).toEqual(before.operacoes[0].compromissos[0].liquidacoes);
  });
  it.each(["VENDA", "DEVOLUCAO"])("%s retira estoque e registra recebimento", async tipo => {
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    await snapshot("estoque inicial");
    await ops.criarOperacao(input("A_VISTA", tipo));
    const state = await snapshot("saída confirmada");
    expect(state.saldoEstoque).toBe(0); expect(state.saldoConta).toBe(1100);
  });
  it.each(["inativa", "outra propriedade", "período fechado", "parceiro inativo"])("rejeita %s sem efeitos parciais", async motivo => {
    if (motivo === "inativa") await db.contaFinanceira.update({ where: { id: accountId }, data: { ativo: false } });
    if (motivo === "outra propriedade") {
      const outra = await db.propriedade.create({ data: { nome: `Outra ${serial}` } });
      accountId = (await db.contaFinanceira.create({ data: { nome: "Conta outra", tipo: "BANCO", propriedadeId: outra.id, dataSaldoAbertura: data } })).id;
    }
    if (motivo === "período fechado") await db.periodoFinanceiro.create({ data: { propriedadeId: pid, ano: 2026, mes: 9, status: "FECHADO" } });
    if (motivo === "parceiro inativo") await db.parceiro.update({ where: { id: partnerId }, data: { ativo: false } });
    const before = await snapshot("antes");
    await expect(ops.criarOperacao(input("A_VISTA"))).rejects.toThrow();
    expect(await snapshot("recusada")).toEqual(before);
  });
  it("falha durante cancelamento conserva todos os efeitos originais", async () => {
    const op = await ops.criarOperacao(input("A_VISTA"));
    const before = await snapshot("confirmada");
    await failAudit(() => ops.estornarOperacao(op.id, "Cancelamento com falha", { propriedadeId: pid, usuarioId: userId }));
    expect(await snapshot("falha no cancelamento")).toEqual(before);
  });

  it("liquidações concorrentes não podem pagar mais que o compromisso", async () => {
    const op = await ops.criarOperacao(input()); await snapshot("compromisso de 100");
    const barrier = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await barrier.connect();
    let running: Promise<PromiseSettledResult<unknown>[]> | undefined;
    let bloqueioAtivo = false;
    try {
      await barrier.query("BEGIN");
      bloqueioAtivo = true;
      await barrier.query('SELECT "id" FROM "Operacao" WHERE "id" = $1 FOR NO KEY UPDATE', [op.id]);
      const backendId = (await barrier.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
      running = Promise.allSettled([pay(op.compromissos[0].id, 60), pay(op.compromissos[0].id, 60)]);
      // A fila de tuple locks pode bloquear a segunda sessão pela primeira,
      // não diretamente pela barreira. Percorremos toda a cadeia de bloqueios.
      let waiting = 0;
      for (let attempt = 0; attempt < 300 && waiting < 2; attempt++) {
        await barrier.query("SELECT pg_stat_clear_snapshot()");
        const result = await barrier.query(`
          WITH RECURSIVE bloqueados(pid) AS (
            SELECT $1::integer
            UNION
            SELECT atividade.pid FROM pg_stat_activity atividade
            JOIN bloqueados bloqueador ON bloqueador.pid = ANY(pg_blocking_pids(atividade.pid))
            WHERE atividade.datname = current_database()
          )
          SELECT count(*)::int AS count FROM bloqueados
          JOIN pg_stat_activity atividade USING (pid)
          WHERE atividade.wait_event_type = 'Lock'
            AND atividade.query LIKE '%FROM "Operacao"%FOR NO KEY UPDATE%'
        `, [backendId]);
        waiting = result.rows[0].count;
        if (waiting < 2) await new Promise(resolve => setTimeout(resolve, 25));
      }
      expect(waiting, "duas liquidações devem disputar a trava da operação").toBe(2);
      const antes = await barrier.query(`SELECT
        (SELECT count(*)::int FROM "TransacaoFinanceira" WHERE "operacaoId" = $1) AS transacoes,
        (SELECT count(*)::int FROM "Liquidacao" WHERE "compromissoId" = $2) AS liquidacoes`, [op.id, op.compromissos[0].id]);
      expect(antes.rows[0]).toEqual({ transacoes: 0, liquidacoes: 0 });
      await barrier.query("COMMIT");
      bloqueioAtivo = false;
      const outcomes = await running;
      const state = await snapshot("após concorrência");
      evidence.push({ caso: serial, outcomes: outcomes.map(o => o.status) });
      const paid = state.operacoes[0].compromissos[0].liquidacoes.reduce((total, l) => total + Number(l.valor), 0);
      expect.soft(paid).toBe(60);
      expect.soft(state.operacoes[0].compromissos[0].liquidacoes).toHaveLength(1);
      expect.soft(state.operacoes[0].transacoes).toHaveLength(1);
      expect.soft(state.saldoConta).toBe(940);
      expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(1);
      const rejeitados = outcomes.filter((o): o is PromiseRejectedResult => o.status === "rejected");
      expect(rejeitados).toHaveLength(1);
      expect(rejeitados[0].reason).toMatchObject({ code: "VALIDACAO", message: expect.stringContaining("excede o saldo restante") });
    } finally {
      if (bloqueioAtivo) await barrier.query("ROLLBACK");
      await running;
      await barrier.end();
    }
  }, 20_000);

  it("contagem encontrada reduz, aumenta e zera o estoque sem dinheiro", async () => {
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    await snapshot("antes da contagem");
    for (const [saldoEsperado, quantidadeContada] of [[10, 8], [8, 12], [12, 0]]) {
      const r = await stock.ajustarContagem({ propriedadeId: pid, produtoId: productId, saldoEsperado, quantidadeContada, observacao: "Contagem física conferida", usuarioId: userId });
      expect(r.diferenca).toBe(quantidadeContada - saldoEsperado);
      const state = await snapshot(`contagem ${quantidadeContada}`);
      expect(state.saldoEstoque).toBe(quantidadeContada);
      expect(state.saldoConta).toBe(1000);
      const op = state.operacoes.find(o => o.id === r.operacaoId)!;
      expect(op.tipo).toBe("AJUSTE_ESTOQUE");
      expect(op.transacoes).toHaveLength(0); expect(op.compromissos).toHaveLength(0);
      expect(op.movimentosEstoque[0]).toMatchObject({ itemOperacaoId: op.itens[0].id, propriedadeId: pid, criadoPorId: userId });
    }
    expect(await db.auditoriaFinanceira.count({ where: { usuarioId: userId, acao: "AJUSTE_CONTAGEM" } })).toBe(3);
  });
  it("contagem com saldo antigo ou sem diferença não grava efeitos", async () => {
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    const before = await snapshot("antes");
    await expect(stock.ajustarContagem({ propriedadeId: pid, produtoId: productId, saldoEsperado: 0, quantidadeContada: 8, observacao: "Contagem conferida", usuarioId: userId })).rejects.toThrow("estoque mudou");
    await expect(stock.ajustarContagem({ propriedadeId: pid, produtoId: productId, saldoEsperado: 10, quantidadeContada: 10, observacao: "Contagem conferida", usuarioId: userId })).rejects.toThrow("Nenhum ajuste");
    expect(await snapshot("recusadas")).toEqual(before);
  });
  it("falha de auditoria reverte ajuste de contagem inteiro", async () => {
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    const before = await snapshot("antes");
    await failAudit(() => stock.ajustarContagem({ propriedadeId: pid, produtoId: productId, saldoEsperado: 10, quantidadeContada: 8, observacao: "Contagem conferida", usuarioId: userId }));
    expect(await snapshot("rollback contagem")).toEqual(before);
  });
  it("contagem usa somente movimentos da propriedade escolhida", async () => {
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    const outra = await db.propriedade.create({ data: { nome: `Contagem outra ${serial}` } });
    // O valor do sítio original não serve de abertura implícita para outro sítio.
    await expect(stock.ajustarContagem({ propriedadeId: outra.id, produtoId: productId, saldoEsperado: 0, quantidadeContada: 2, observacao: "Contagem outra propriedade", usuarioId: userId }))
      .rejects.toMatchObject({ code: "SEM_LASTRO" });
    expect(await db.movimentoEstoque.count({ where: { produtoId: productId, propriedadeId: outra.id } })).toBe(0);
    await ops.criarOperacao({ ...input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"), propriedadeId: outra.id, valorTotal: 10,
      itens: [{ produtoId: productId, descricao: "Abertura comprovada no outro sítio", quantidade: 1, unidade: "kg", valorUnitario: 10, estocavel: true }] });
    await stock.ajustarContagem({ propriedadeId: outra.id, produtoId: productId, saldoEsperado: 1, quantidadeContada: 2, observacao: "Contagem outra propriedade", usuarioId: userId });
    expect((await snapshot("principal preservada")).saldoEstoque).toBe(10);
    expect((await stock.listarSaldos({ propriedadeId: outra.id })).find(p => p.produtoId === productId)).toMatchObject({ saldo: 2, valor: 20 });
  });

});

describe("categorias por item e relatórios", () => {
  it("compra mista conserva snapshot, rateia parcelas e filtra por data, fazenda e centro", async () => {
    const { analisarCategorias } = await import("../../src/services/financeiro/analise-categorias.js");
    const { obterDashboard } = await import("../../src/services/financeiro/dashboard.js");
    const { gerarRelatorioGerencial } = await import("../../src/services/relatorio-gerencial.js");
    const silagem = await db.categoria.create({ data: { nome: `Silagem ${serial}` } });
    const vacina = await db.categoria.create({ data: { nome: `Vacinas ${serial}` } });
    const centro = await db.centroCusto.create({ data: { nome: `Pecuária ${serial}` } });
    await db.produto.update({ where: { id: productId }, data: { categoriaId: silagem.id, centrosCusto: { create: [{ centroCustoId: centro.id }] } } });
    const outro = await db.produto.create({ data: { nome: `Vacina ${serial}`, unidade: "UN", categoriaId: vacina.id } });
    const op = await ops.criarOperacao({ ...input(), valorTotal: 1000, centroCustoId: centro.id,
      itens: [{ produtoId: productId, descricao: "Silagem", quantidade: 1, unidade: "kg", valorUnitario: 800, estocavel: true }, { produtoId: outro.id, descricao: "Vacina", quantidade: 1, unidade: "un", valorUnitario: 200, estocavel: true }],
      financeiro: { condicao: "A_PRAZO", parcelas: [{ valor: 500, dataVencimento: new Date("2026-10-01") }, { valor: 500, dataVencimento: new Date("2026-11-01") }] },
    });
    expect(op.itens.map((i) => i.categoriaId)).toEqual([silagem.id, vacina.id]);
    // Silagem herda o único centro do produto; a vacina (produto sem centro) herda o da operação.
    expect(op.itens.map((i) => [i.centroCustoId, i.centroCustoNome])).toEqual([[centro.id, centro.nome], [null, null]]);
    expect(op.movimentosEstoque.map((m) => m.centroCustoId)).toEqual([centro.id, centro.id]);
    await db.produto.update({ where: { id: productId }, data: { categoriaId: vacina.id } });
    await db.categoria.update({ where: { id: silagem.id }, data: { nome: `Renomeada ${serial}`, ativo: false } });
    const filtro = { inicio: "2026-09-01", fim: "2026-11-30", base: "compras" as const, categoriaId: silagem.id };
    expect(await analisarCategorias(filtro, pid)).toMatchObject({ total: "800.00", categorias: [{ categoria: silagem.nome, valor: "800.00" }] });
    expect((await analisarCategorias({ ...filtro, centroCustoId: centro.id }, pid)).total).toBe("800.00");
    expect((await analisarCategorias({ ...filtro, centroCustoId: SEM_VINCULO }, pid)).total).toBe("0.00");
    expect((await analisarCategorias(filtro, pid + 9999)).total).toBe("0.00");
    expect((await analisarCategorias({ ...filtro, inicio: "2026-10-01" }, pid)).total).toBe("0.00");
    const pagamento = await pay(op.compromissos[0].id, 500);
    expect((await analisarCategorias({ ...filtro, base: "pagamentos" }, pid)).total).toBe("400.00");
    expect((await analisarCategorias({ ...filtro, base: "pendente" }, pid)).total).toBe("400.00");
    expect((await analisarCategorias({ ...filtro, base: "pendente", fim: "2026-10-31" }, pid)).total).toBe("0.00");
    const dashboard = await obterDashboard(pid, new Date(filtro.inicio), new Date(filtro.fim));
    expect(dashboard.despesasPorCategoria.map((c) => [c.categoria, Number(c.valor)])).toContainEqual([silagem.nome, 400]);
    const relatorio = await gerarRelatorioGerencial({ inicio: filtro.inicio, fim: filtro.fim, regime: "ambos" }, pid);
    expect(relatorio.categorias?.itens).toEqual(expect.arrayContaining([expect.objectContaining({ categoria: silagem.nome, total: 400 })]));
    const estorno = await ops.estornarTransacao(pagamento.id, "Estorno de teste", { propriedadeId: pid, usuarioId: userId });
    // Posiciona o estorno em outro mês para verificar a competência de caixa.
    await db.transacaoFinanceira.update({ where: { id: estorno.id }, data: { data: new Date("2026-10-02") } });
    expect((await analisarCategorias({ ...filtro, base: "pagamentos" }, pid)).total).toBe("0.00");
    expect((await analisarCategorias({ ...filtro, base: "pagamentos", inicio: "2026-10-01" }, pid)).total).toBe("-400.00");
    expect((await analisarCategorias({ ...filtro, base: "pendente" }, pid)).total).toBe("800.00");
    const relatorioEstornado = await gerarRelatorioGerencial({ inicio: filtro.inicio, fim: filtro.fim, regime: "ambos" }, pid);
    expect(relatorioEstornado.resumo.saidas).toBe(0);
    expect(relatorioEstornado.operacoes.find((o) => o.tipo === "estorno")).toMatchObject({ quantidade: 1, valor: 500 });
    // Silagem (400) e vacina (100) não se separam mais por classificação: contam como uma despesa.
    expect(relatorioEstornado.operacoes.find((o) => o.tipo === "despesa")).toMatchObject({ quantidade: 1, valor: 500 });
    await ops.estornarOperacao(op.id, "Cancelar teste misto", { propriedadeId: pid, usuarioId: userId });
    expect((await analisarCategorias(filtro, pid)).total).toBe("0.00");
    expect((await analisarCategorias({ ...filtro, base: "pendente" }, pid)).total).toBe("0.00");
  });

  it("nota mista por centro: cada item vai ao seu centro e o não estocável sem centro herda o da operação", async () => {
    const { analisarCategorias } = await import("../../src/services/financeiro/analise-categorias.js");
    const { gerarRelatorioGerencial } = await import("../../src/services/relatorio-gerencial.js");
    const { comporItens } = await import("../../src/services/financeiro/relatorios.calc.js");
    const [x, y, sede] = await Promise.all(["X", "Y", "Sede"].map((nome) => db.centroCusto.create({ data: { nome: `${nome} ${serial}` } })));
    const op = await ops.criarOperacao({ ...input("A_VISTA", "COMPRA_CONSUMO_DIRETO"), valorTotal: 1000, centroCustoId: sede.id,
      itens: [
        { descricao: "A", quantidade: 1, unidade: "un", valorUnitario: 500, estocavel: false, centroCustoId: x.id },
        { descricao: "B", quantidade: 1, unidade: "un", valorUnitario: 300, estocavel: false, centroCustoId: y.id },
        { descricao: "C", quantidade: 1, unidade: "un", valorUnitario: 200, estocavel: false },
      ],
    });
    expect(op.itens.map((i) => [i.descricao, i.centroCustoId, i.centroCustoNome])).toEqual([["A", x.id, x.nome], ["B", y.id, y.nome], ["C", null, null]]);
    const operacoes = await db.operacao.findMany({ where: { propriedadeId: pid }, include: { itens: true, centroCusto: { select: { nome: true } }, parceiro: { select: { nome: true } } } });
    const semFiltro = { tipos: [] as never[], status: [] as never[], centroCustoIds: [], categoriaIds: [] };
    const composicao = comporItens(operacoes, semFiltro);
    expect(composicao.despesas.porCentro.map((c) => [c.nome, c.total])).toEqual([[x.nome, "500.00"], [y.nome, "300.00"], [sede.nome, "200.00"]]);
    expect(comporItens(operacoes, { ...semFiltro, centroCustoIds: [y.id] }).linhas.map((l) => l.item)).toEqual(["B"]);
    expect(comporItens(operacoes, { ...semFiltro, centroCustoIds: [SEM_VINCULO] }).linhas).toEqual([]);
    const filtro = { inicio: "2026-09-01", fim: "2026-09-30", base: "compras" as const };
    expect((await analisarCategorias({ ...filtro, centroCustoId: y.id }, pid))).toMatchObject({ total: "300.00", linhas: [{ centroCusto: y.nome }] });
    expect((await analisarCategorias({ ...filtro, centroCustoId: sede.id }, pid))).toMatchObject({ total: "200.00", linhas: [{ centroCusto: sede.nome }] });
    expect((await analisarCategorias({ ...filtro, centroCustoId: SEM_VINCULO }, pid)).total).toBe("0.00");
    expect((await analisarCategorias({ ...filtro, base: "pagamentos", centroCustoId: x.id }, pid)).total).toBe("500.00");
    const gerencial = await gerarRelatorioGerencial({ inicio: filtro.inicio, fim: filtro.fim, regime: "realizado" }, pid, { ...semFiltro, centroCustoIds: [y.id] });
    expect(gerencial.categorias?.centros).toEqual([{ centro: y.nome, total: 300, pct: 100 }]);
    expect((await gerarRelatorioGerencial({ inicio: filtro.inicio, fim: filtro.fim, regime: "realizado" }, pid, { ...semFiltro, centroCustoIds: [SEM_VINCULO] })).categorias?.centros).toEqual([]);

    // Caso positivo de centroCustoId: SEM_VINCULO — item estocável cujo produto tem 2 centros
    // fica sem centro efetivo (nem operação nem item definem um), então cai em SEM_VINCULO.
    const insumos = await db.categoria.create({ data: { nome: `Insumos sem centro ${serial}` } });
    const produtoDoisCentros = await db.produto.create({ data: { nome: `Sem centro efetivo ${serial}`, unidade: "UN", categoriaId: insumos.id, centrosCusto: { create: [{ centroCustoId: x.id }, { centroCustoId: y.id }] } } });
    const semCentro = await ops.criarOperacao({ ...input("A_VISTA", "COMPRA_ESTOQUE"), valorTotal: 150, centroCustoId: undefined,
      itens: [{ produtoId: produtoDoisCentros.id, descricao: "Sem centro", quantidade: 1, unidade: "un", valorUnitario: 150, estocavel: true }],
    });
    expect(semCentro.itens[0]).toMatchObject({ centroCustoId: null, centroCustoNome: null });
    const semCentroFiltro = await analisarCategorias({ ...filtro, centroCustoId: SEM_VINCULO }, pid);
    expect(semCentroFiltro.total).toBe("150.00");
    expect(semCentroFiltro.linhas).toEqual([{ operacaoId: semCentro.id, descricao: semCentro.descricao, data: filtro.inicio, categoriaId: insumos.id, categoria: insumos.nome, centroCusto: "Sem centro de custo", valor: "150.00" }]);
    const gerencialZero = await gerarRelatorioGerencial({ inicio: filtro.inicio, fim: filtro.fim, regime: "realizado" }, pid, { ...semFiltro, centroCustoIds: [SEM_VINCULO] });
    expect(gerencialZero.categorias?.centros).toEqual([{ centro: "(Sem centro de custo)", total: 150, pct: 100 }]);
    expect((await analisarCategorias({ ...filtro, centroCustoId: x.id }, pid)).total).toBe("500.00");
  });

  it("item não estocável sem centro em operação sem centro é recusado; centro inativo também", async () => {
    const before = await snapshot("antes");
    const base = { ...input("A_VISTA", "COMPRA_CONSUMO_DIRETO"), centroCustoId: undefined };
    await expect(ops.criarOperacao({ ...base, itens: [{ descricao: "Frete", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: false }] }))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    const inativo = await db.centroCusto.create({ data: { nome: `Inativo ${serial}`, ativo: false } });
    await expect(ops.criarOperacao({ ...base, itens: [{ descricao: "Frete", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: false, centroCustoId: inativo.id }] }))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    await expect(ops.criarOperacao({ ...base, centroCustoId: inativo.id, itens: [{ descricao: "Frete", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: false }] }))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "centroCustoId" });
    // Compra para consumo direto nunca movimenta estoque: mesmo com produto (e o
    // cliente marcando estocável), o item precisa de centro — o tipo decide.
    await expect(ops.criarOperacao({ ...base, itens: [{ produtoId: productId, descricao: "Produto QA", quantidade: 1, unidade: "kg", valorUnitario: 100, estocavel: true }] }))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    // Em compra para estoque o item com produto é estocável (mesmo que o cliente
    // mande false) e pode ficar sem centro.
    const ok = await ops.criarOperacao({ ...input("A_VISTA", "COMPRA_ESTOQUE"), centroCustoId: undefined, itens: [{ produtoId: productId, descricao: "Produto QA", quantidade: 1, unidade: "kg", valorUnitario: 100, estocavel: false }] });
    expect(ok.itens[0]).toMatchObject({ estocavel: true, centroCustoId: null, centroCustoNome: null });
    expect(ok.movimentosEstoque).toHaveLength(1);
    expect((await snapshot("depois")).operacoes).toHaveLength(before.operacoes.length + 1);
  });

  it("produto com 1 centro transmite ao item; com 2 centros o item fica sem centro; null explícito ignora o produto", async () => {
    const [a, b] = await Promise.all(["A", "B"].map((nome) => db.centroCusto.create({ data: { nome: `Centro ${nome} ${serial}` } })));
    const categoriaId = (await db.produto.findUniqueOrThrow({ where: { id: productId } })).categoriaId;
    const umCentro = await db.produto.create({ data: { nome: `Um centro ${serial}`, unidade: "UN", categoriaId, centrosCusto: { create: [{ centroCustoId: a.id }] } } });
    const doisCentros = await db.produto.create({ data: { nome: `Dois centros ${serial}`, unidade: "UN", categoriaId, centrosCusto: { create: [{ centroCustoId: a.id }, { centroCustoId: b.id }] } } });
    const op = await ops.criarOperacao({ ...input("A_VISTA"), valorTotal: 400, centroCustoId: b.id, itens: [
      { produtoId: umCentro.id, descricao: "Um", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: true },
      { produtoId: doisCentros.id, descricao: "Dois", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: true },
      { produtoId: umCentro.id, descricao: "Um, herda da operação", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: true, centroCustoId: null },
      { produtoId: doisCentros.id, descricao: "Dois, explícito", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: true, centroCustoId: b.id },
    ] });
    const itensPorOrdem = [...op.itens].sort((a, b) => a.ordem - b.ordem);
    expect(itensPorOrdem.map((i) => [i.centroCustoId, i.centroCustoNome])).toEqual([[a.id, a.nome], [null, null], [null, null], [b.id, b.nome]]);
    // A relação retornada não promete ordem; confira o centro do movimento
    // vinculado a cada item, sem depender da ordem física das linhas no banco.
    expect(op.movimentosEstoque).toHaveLength(4);
    expect(itensPorOrdem.map(item => op.movimentosEstoque.find(m => m.itemOperacaoId === item.id)?.centroCustoId))
      .toEqual([a.id, b.id, b.id, b.id]);
  });

  it("serviço sem itens registra categoria e aceita item avulso sem categoria", async () => {
    const categoria = await db.categoria.create({ data: { nome: `Serviços ${serial}` } });
    const op = await ops.criarOperacao({ ...input("A_VISTA", "SERVICO"), parceiroId: undefined, categoriaId: categoria.id });
    expect(op).toMatchObject({ categoriaNome: categoria.nome });
    // Item avulso não estocável precisa de um centro efetivo — aqui o da operação.
    const centro = await db.centroCusto.create({ data: { nome: `Sede ${serial}` } });
    const avulso = await ops.criarOperacao({ ...input("A_VISTA", "COMPRA_CONSUMO_DIRETO"), centroCustoId: centro.id, itens: [{ descricao: "Material sem cadastro", quantidade: 1, unidade: "un", valorUnitario: 100, estocavel: false }] });
    expect(avulso.itens[0]).toMatchObject({ categoriaId: null, categoriaNome: null, centroCustoId: null, centroCustoNome: null });
  });
});


describe("correções da revisão", () => {
  it("inclui pagamentos avulsos e suas reversões sem misturar receitas, datas ou fazendas", async () => {
    const { analisarCategorias } = await import("../../src/services/financeiro/analise-categorias.js");
    const filtro = { inicio: "2026-09-01", fim: "2026-11-30", base: "pagamentos" as const };
    const pagamento = await ops.criarTransacaoAvulsa({ tipo: "PAGAMENTO", propriedadeId: pid, contaId: accountId, data, valor: 100, descricao: "Frete avulso" });
    await ops.criarTransacaoAvulsa({ tipo: "RECEBIMENTO", propriedadeId: pid, contaId: accountId, data, valor: 75, descricao: "Recebimento avulso" });
    expect(await analisarCategorias(filtro, pid, true)).toMatchObject({ total: "100.00", linhas: [{ operacaoId: null, contaId: accountId, movimentoId: pagamento.movimentos[0].id, categoria: "Sem categoria", valor: "100.00" }] });
    expect(await analisarCategorias(filtro, pid)).toMatchObject({ total: "100.00", linhas: [{ contaId: null, movimentoId: null, propriedadeIdConta: null }] });
    expect((await analisarCategorias({ ...filtro, categoriaId: SEM_VINCULO, centroCustoId: SEM_VINCULO }, pid)).total).toBe("100.00");
    expect((await analisarCategorias({ ...filtro, categoriaId: uid(999999) }, pid)).total).toBe("0.00");
    expect((await analisarCategorias({ ...filtro, centroCustoId: uid(999999) }, pid)).total).toBe("0.00");
    expect((await analisarCategorias({ ...filtro, base: "compras" }, pid)).total).toBe("0.00");
    expect((await analisarCategorias(filtro, pid + 99999)).total).toBe("0.00");
    const estorno = await ops.estornarTransacao(pagamento.id, "Reverter frete avulso", { propriedadeId: pid, usuarioId: userId });
    await db.transacaoFinanceira.update({ where: { id: estorno.id }, data: { data: new Date("2026-10-02") } });
    expect((await analisarCategorias(filtro, pid)).total).toBe("0.00");
    expect((await analisarCategorias({ ...filtro, fim: "2026-09-30" }, pid)).total).toBe("100.00");
    expect((await analisarCategorias({ ...filtro, inicio: "2026-10-01" }, pid)).total).toBe("-100.00");
  });

  it("rejeita ajuste sem fazenda no consolidado e preserva os estoques", async () => {
    const outra = await db.propriedade.create({ data: { nome: `Segunda fazenda da revisão ${serial}` } });
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    await ops.criarOperacao({ ...input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"), propriedadeId: outra.id, itens: [{ produtoId: productId, descricao: "Produto", quantidade: 20, unidade: "kg", valorUnitario: 10, estocavel: true }], valorTotal: 200 });
    await expect(stock.ajustarContagem({ produtoId: productId, quantidadeContada: 25, saldoEsperado: 30, observacao: "Contagem consolidada" })).rejects.toThrow("Selecione uma fazenda");
    expect((await stock.listarSaldos({ propriedadeId: pid })).find((p) => p.produtoId === productId)?.saldo).toBe(10);
    expect((await stock.listarSaldos({ propriedadeId: outra.id })).find((p) => p.produtoId === productId)?.saldo).toBe(20);
    await stock.ajustarContagem({ propriedadeId: outra.id, produtoId: productId, quantidadeContada: 25, saldoEsperado: 20, observacao: "Contagem na segunda fazenda" });
    expect((await stock.listarSaldos({ propriedadeId: pid })).find((p) => p.produtoId === productId)?.saldo).toBe(10);
    expect((await stock.listarSaldos({ propriedadeId: outra.id })).find((p) => p.produtoId === productId)?.saldo).toBe(25);
  });
  it("estoque mostra no sítio só o saldo dele; produto sem movimento aparece como sem entrada; movimento sem propriedade conta como da principal", async () => {
    const { propriedadePrincipalId } = await import("../../src/services/propriedade.js");
    const principal = await propriedadePrincipalId();
    const outra = await db.propriedade.create({ data: { nome: `Sítio do estoque ${serial}` } });
    const categoriaId = (await db.produto.findUniqueOrThrow({ where: { id: productId } })).categoriaId;
    const novo = (nome: string) => db.produto.create({ data: { nome: `${nome} ${serial}`, unidade: "KG", categoriaId } });
    const [semMovimento, soNaOutra, legado] = await Promise.all([novo("Sem movimento"), novo("Só na outra"), novo("Legado sem sítio")]);
    await ops.criarOperacao({ ...input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"), propriedadeId: outra.id, valorTotal: 50,
      itens: [{ produtoId: soNaOutra.id, descricao: "Só na outra", quantidade: 5, unidade: "kg", valorUnitario: 10, estocavel: false }] }); // o tipo decide
    await db.movimentoEstoque.create({ data: { produtoId: legado.id, tipo: "ENTRADA", origem: "INVENTARIO_INICIAL", data, quantidade: 3, custoUnitario: 1, valorTotal: 3, propriedadeId: null } });
    // A lista geral traz todo produto ativo (para iniciar o saldo), mas cada sítio só enxerga o próprio movimento.
    const linha = async (propriedadeId: number | null, produtoId: string) => {
      const l = (await stock.listarSaldos({ propriedadeId })).find((x) => x.produtoId === produtoId);
      return l && { saldo: l.saldo, temMovimentacao: l.temMovimentacao };
    };

    expect(await linha(pid, semMovimento.id)).toEqual({ saldo: 0, temMovimentacao: false });
    expect(await linha(pid, soNaOutra.id)).toEqual({ saldo: 0, temMovimentacao: false });
    expect(await linha(outra.id, soNaOutra.id)).toEqual({ saldo: 5, temMovimentacao: true });
    expect(await linha(outra.id, legado.id)).toEqual({ saldo: 0, temMovimentacao: false });
    expect(await linha(principal, legado.id)).toEqual({ saldo: 3, temMovimentacao: true });
    expect(await linha(null, soNaOutra.id)).toEqual({ saldo: 5, temMovimentacao: true });
    expect(await linha(null, legado.id)).toEqual({ saldo: 3, temMovimentacao: true });
    expect(await linha(null, semMovimento.id)).toEqual({ saldo: 0, temMovimentacao: false });

    expect(await stock.produtoTemEstoque(db, soNaOutra.id, outra.id)).toBe(true);
    expect(await stock.produtoTemEstoque(db, soNaOutra.id, pid)).toBe(false);
    expect(await stock.produtoTemEstoque(db, legado.id, principal)).toBe(true);
    expect(await stock.produtoTemEstoque(db, semMovimento.id, null)).toBe(false);
    expect(await stock.produtoTemEstoque(db, soNaOutra.id, null)).toBe(true);
  });
  it("venda de produto sem entrada no sítio não movimenta estoque e cai na regra de item não estocável", async () => {
    // O produto só teve entrada em OUTRO sítio: no sítio da venda ele nunca foi estocado.
    const outra = await db.propriedade.create({ data: { nome: `Sítio com estoque ${serial}` } });
    await ops.criarOperacao({ ...input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"), propriedadeId: outra.id });
    const venda = (extra: Record<string, unknown> = {}) => ({ ...schema.operacaoSchema.parse({
      tipo: "VENDA", data, descricao: "Venda de produto nunca estocado", parceiroId: partnerId,
      itens: [{ produtoId: productId, descricao: "Produto QA", quantidade: 3, unidade: "kg", valorUnitario: 20, estocavel: true }],
      financeiro: { condicao: "A_VISTA", contaId: accountId }, ...extra,
    }), propriedadeId: pid, usuarioId: userId });
    const before = await snapshot("antes da venda sem estoque");
    await expect(ops.criarOperacao(venda())).rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    expect(await snapshot("venda sem centro recusada")).toEqual(before);

    const op = await ops.criarOperacao(venda({ centroCustoId: centroConsumoId }));
    expect(op.movimentosEstoque).toHaveLength(0);
    expect(op.itens[0]).toMatchObject({ produtoId: productId, estocavel: false });
    const state = await snapshot("venda sem estoque confirmada");
    expect(state.saldoConta).toBe(1060);
    expect((await stock.listarSaldos({ propriedadeId: pid })).find((l) => l.produtoId === productId)).toMatchObject({ saldo: 0, temMovimentacao: false });
    expect((await stock.listarSaldos({ propriedadeId: outra.id })).find((l) => l.produtoId === productId)?.saldo).toBe(10);

    // Com entrada no sítio, a mesma venda passa a baixar o estoque.
    await ops.criarOperacao(input("SEM_EFEITO_FINANCEIRO", "INVENTARIO_INICIAL"));
    const comEstoque = await ops.criarOperacao(venda());
    expect(comEstoque.movimentosEstoque).toHaveLength(1);
    expect(comEstoque.movimentosEstoque[0]).toMatchObject({ tipo: "SAIDA", propriedadeId: pid });
    expect((await snapshot("venda com estoque")).saldoEstoque).toBe(7);
  });
  it("AJUSTE negativo não põe produto no estoque; baixa manual sem estoque é recusada", async () => {
    const negativoLegado = await db.produto.create({ data: { nome: `Legado negativo QA ${serial}`, unidade: "KG" } });
    // Fato legado deliberadamente inconsistente: não habilita consumo nem autoriza ocultar o déficit com uma entrada nova.
    await db.movimentoEstoque.create({ data: { produtoId: negativoLegado.id, tipo: "AJUSTE", origem: "AJUSTE_INVENTARIO", data, quantidade: -2, custoUnitario: 0, valorTotal: 0, propriedadeId: pid } });
    expect(await stock.produtoTemEstoque(db, negativoLegado.id, pid)).toBe(false);
    expect(await stock.produtosComEstoque(db, [negativoLegado.id], pid)).toEqual(new Set());
    await expect(stock.registrarMovimento({ produtoId: productId, tipo: "AJUSTE", data: "2026-09-01", quantidade: -1, observacao: "Perda no galpão", propriedadeId: pid, usuarioId: userId }))
      .rejects.toMatchObject({ code: "VALIDACAO", message: expect.stringContaining("não tem estoque neste sítio") });
    await expect(stock.registrarMovimento({ produtoId: productId, tipo: "AJUSTE", data: "2026-09-01", quantidade: 5, observacao: "Sobra sem preço comprovado", propriedadeId: pid, usuarioId: userId })).rejects.toMatchObject({ code: "SEM_LASTRO" });
    await stock.registrarMovimento({ produtoId: productId, tipo: "AJUSTE", data: "2026-09-01", quantidade: 5, custoUnitario: 2,
      referenciaValor: "INVENTARIO_QA", evidenciaValor: "Valor fictício explicitamente comprovado pela fixture", observacao: "Sobra encontrada e documentada", propriedadeId: pid, usuarioId: userId });
    expect(await stock.produtoTemEstoque(db, productId, pid)).toBe(true);
    await stock.registrarMovimento({ produtoId: productId, tipo: "AJUSTE", data: "2026-09-01", quantidade: -1, observacao: "Perda no galpão", propriedadeId: pid, usuarioId: userId });
    expect((await stock.listarSaldos({ propriedadeId: pid })).find((l) => l.produtoId === productId)).toMatchObject({ saldo: 4, valor: 8 });
  });
  it("movimentos recentes usam o escopo de sítio dos saldos (principal inclui movimento sem propriedade)", async () => {
    const { propriedadePrincipalId } = await import("../../src/services/propriedade.js");
    const principal = await propriedadePrincipalId();
    const legado = await db.movimentoEstoque.create({ data: { produtoId: productId, tipo: "ENTRADA", origem: "INVENTARIO_INICIAL", data, quantidade: 1, custoUnitario: 1, valorTotal: 1, propriedadeId: null } });
    expect((await stock.listarMovimentos({ propriedadeId: principal })).itens.map((m) => m.id)).toContain(legado.id);
    const outra = await db.propriedade.create({ data: { nome: `Sítio sem legado ${serial}` } });
    expect((await stock.listarMovimentos({ propriedadeId: outra.id })).itens.map((m) => m.id)).not.toContain(legado.id);
  });
  it("sem rastreio, venda consome FIFO e estorno preserva o custo histórico e o saldo residual", async () => {
    const compra = (valorUnitario: number) => ({ ...schema.operacaoSchema.parse({
      tipo: "COMPRA_ESTOQUE", data, descricao: `Compra QA a ${valorUnitario}`, parceiroId: partnerId,
      itens: [{ produtoId: productId, descricao: "Produto QA", quantidade: 10, unidade: "kg", valorUnitario, estocavel: true }],
      financeiro: { condicao: "A_VISTA", contaId: accountId },
    }), propriedadeId: pid, usuarioId: userId });
    await ops.criarOperacao(compra(5));
    const segunda = await ops.criarOperacao(compra(7));
    const linha = async () => (await stock.listarSaldos({ propriedadeId: pid })).find((p) => p.produtoId === productId)!;
    expect(await linha()).toMatchObject({ saldo: 20, custoMedio: 6, valor: 120 });

    const venda = await ops.criarOperacao({ ...schema.operacaoSchema.parse({
      tipo: "VENDA", data, descricao: "Venda QA 5 kg", parceiroId: partnerId,
      itens: [{ produtoId: productId, descricao: "Produto QA", quantidade: 5, unidade: "kg", valorUnitario: 20, estocavel: true }],
      financeiro: { condicao: "A_VISTA", contaId: accountId },
    }), propriedadeId: pid, usuarioId: userId });
    expect(venda.movimentosEstoque).toHaveLength(1);
    expect(venda.movimentosEstoque[0].tipo).toBe("SAIDA");
    expect(Number(venda.movimentosEstoque[0].custoUnitario)).toBe(5); // primeira aquisição; preço comercial de venda continua 20
    expect(Number(venda.movimentosEstoque[0].valorTotal)).toBe(25);
    expect(await linha()).toMatchObject({ saldo: 15, custoMedio: 6.3333, valor: 95 });

    await ops.estornarOperacao(segunda.id, "Compra lançada em duplicidade", { propriedadeId: pid, usuarioId: userId });
    expect(await linha()).toMatchObject({ saldo: 5, custoMedio: 5, valor: 25 });
    expect((await db.movimentoEstoque.findUniqueOrThrow({ where: { id: venda.movimentosEstoque[0].id } })).valorTotal?.toString()).toBe("25");
    await snapshot("FIFO histórico e saldo após estorno");
  });
});

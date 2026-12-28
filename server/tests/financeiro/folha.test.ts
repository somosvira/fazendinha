import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma, PrismaClient } from "@prisma/client";

const qaDatabase = process.env.FINANCE_QA_DATABASE;
const destino = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (process.env.CI !== "true" || !qaDatabase || !/^qa249_test_[a-f0-9]{16}$/.test(qaDatabase)
    || destino.pathname !== `/${qaDatabase}` || !["127.0.0.1", "localhost", "[::1]"].includes(destino.hostname)) {
  throw new Error("Use pnpm --filter rionovo-server test:financeiro:integration");
}

vi.mock("../../src/db.js", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { criarAdaptadorPg } = await import("../../src/lib/adaptador-pg.js");
  return { prisma: new PrismaClient({ adapter: criarAdaptadorPg(process.env.DATABASE_URL!) }) };
});

let db: PrismaClient;
let app: Hono;
let propriedadeId: number;
let usuarioId: number;
let contaId: string;
let notas: typeof import("../../src/services/financeiro/analise-categorias.js");
const competencia = "2026-10";
const diaPagamento = "2026-11-01";
const base = "/financeiro/folha";
const dados = (data: string) => new Date(`${data}T00:00:00Z`);
const rota = async (path: string, body?: unknown, flags = "verValores,lancar", sitio = propriedadeId, method = "POST") => app.request(path, {
  method: body === undefined ? "GET" : method,
  headers: { "X-Propriedade-Id": String(sitio), "x-fixture-flags": flags, "content-type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

beforeAll(async () => {
  db = (await import("../../src/db.js")).prisma;
  const { folhaRoutes } = await import("../../src/routes/folha.js");
  const { financeiroRouter } = await import("../../src/routes/financeiro.js");
  notas = await import("../../src/services/financeiro/analise-categorias.js");
  app = new Hono().use("*", async (c, next) => {
    c.set("usuario" as never, {
      id: usuarioId, nome: "QA Folha", papel: "gestor", areas: ["financeiro"], abas: ["gastos", "lancar", "caixinha"],
      dono: false, status: "ATIVO", flags: c.req.header("x-fixture-flags")?.split(",") ?? [],
    } as never);
    return next();
  }).route("/", folhaRoutes).route("/", financeiroRouter);
});
beforeEach(async () => {
  const sufixo = randomUUID();
  propriedadeId = (await db.propriedade.create({ data: { nome: `QA Folha ${sufixo}`, modoFinanceiro: "CONTAS" } })).id;
  usuarioId = (await db.usuario.create({ data: { nome: "QA Folha", email: `folha-${sufixo}@example.test`, papel: "gestor", abas: [], flags: [] } })).id;
  contaId = (await db.contaFinanceira.create({ data: {
    nome: "Banco QA Folha", tipo: "BANCO", propriedadeId, saldoAbertura: 10000, dataSaldoAbertura: dados("2026-09-01"),
  } })).id;
});
afterAll(async () => db?.$disconnect());

async function preparar(nomes: string[], valores: number[]) {
  const vinculos = await Promise.all(nomes.map(nome => db.vinculoFuncionario.create({ data: {
    propriedade: { connect: { id: propriedadeId } }, admissao: dados("2026-10-01"),
    funcionario: { create: { nome, nomeNormalizado: nome.toLowerCase() } },
  } })));
  const payload = { competencia, chave: randomUUID(), itens: vinculos.map((v, i) => ({
    vinculoId: v.id, devido: valores[i], vencimento: diaPagamento,
  })) };
  const [primeira, segunda] = await Promise.all([rota(`${base}/preparacao`, payload), rota(`${base}/preparacao`, payload)]);
  expect([primeira.status, segunda.status]).toEqual([201, 201]);
  const folha = await primeira.json() as { id: string; operacaoId: string };
  expect(await segunda.json()).toMatchObject(folha);
  await expect(db.movimentoConta.count({ where: { contaId } })).resolves.toBe(0);
  const dto = await rota(`${base}?competencia=${competencia}`).then(r => r.json()) as {
    folha: { itens: { id: string; nome: string; vinculoId: string; compromissoId: string }[] };
  };
  return { ...folha, itens: dto.folha.itens };
}

function pagar(itens: { itemId: string; valor: number; saldoEsperado: number }[], transacaoId?: string) {
  const vinculo: { transacaoId?: string; contaId?: string; formaPagamento?: "PIX" } = transacaoId ? { transacaoId } : { contaId, formaPagamento: "PIX" };
  return {
    itens, chave: randomUUID(), debitos: [{
      data: diaPagamento, ...vinculo,
      alocacoes: itens.map(({ itemId, valor }) => ({ itemId, valor })),
    }],
  };
}

async function lerFolhaNaIa(preparacaoId: string, pagamentoId: string) {
  const token = randomUUID();
  return db.$transaction(async tx => {
    await tx.$executeRaw`INSERT INTO ia_interno.escopo (token, propriedade_id, financeiro)
      VALUES (${token}::uuid, ${propriedadeId}, true)`;
    await tx.$queryRaw`SELECT set_config('ia.token', ${token}, true)`;
    await tx.$executeRaw`SET LOCAL ROLE terrano_ia`;
    const lancamentos = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM ia.lancamentos WHERE id IN (${preparacaoId}, ${pagamentoId})
    `;
    const [{ pago, aberto }] = await tx.$queryRaw<{ pago: Prisma.Decimal; aberto: Prisma.Decimal }[]>`
      SELECT sum(c.pago) AS pago, sum(c.em_aberto) AS aberto
      FROM ia.contas_pagar_receber c
      JOIN ia.lancamentos l ON l.numero = c.lancamento
      WHERE l.id = ${preparacaoId}
    `;
    await tx.$executeRaw`RESET ROLE`;
    await tx.$executeRaw`DELETE FROM ia_interno.escopo WHERE token = ${token}::uuid`;
    return { lancamentos, pago: pago.toFixed(2), aberto: aberto.toFixed(2) };
  });
}

describe("folha salarial por API e PostgreSQL", () => {
  it("gera apenas o líquido confirmado na virada, recupera a pendência e mantém uma cobrança sem movimentar a conta", async () => {
    const { salvarConfiguracaoRecorrencia, salvarRecorrenciaVinculo } = await import("../../src/services/financeiro/folha-recorrencia-config.js");
    const { processarRecorrenciaFolha } = await import("../../src/services/financeiro/folha-recorrencia.js");
    const { listarVencimentosRecorrenciaFolha } = await import("../../src/services/financeiro/folha-recorrencia-pendencias.js");
    const contexto = { propriedadeId, autorId: usuarioId };
    const agora = new Date("2026-10-01T03:01:00Z");
    const [ana, bia] = await Promise.all(["Ana", "Bia"].map(nome => db.vinculoFuncionario.create({ data: {
      propriedade: { connect: { id: propriedadeId } }, admissao: dados("2026-09-01"),
      funcionario: { create: { nome, nomeNormalizado: nome.toLowerCase() } },
    } })));
    await salvarConfiguracaoRecorrencia(contexto, { habilitada: true, diaVencimento: 5, antecedenciaDias: 3 }, agora);
    const aderir = (v: typeof ana, valorLiquido: string | null) => salvarRecorrenciaVinculo(contexto, v.funcionarioId, v.id,
      { habilitada: true, valorLiquido, vigencia: "2026-10-01" }, agora);
    await aderir(ana, "2000.00");
    await aderir(bia, null);
    const executar = () => processarRecorrenciaFolha(agora);
    const resultados = await Promise.all([executar(), executar()]);
    expect(resultados.reduce((n, r) => n + r.falhas, 0)).toBe(0);
    expect(await rota(`${base}?competencia=${competencia}`).then(r => r.json())).toMatchObject({
      candidatos: [{ vinculoId: bia.id, pendenciaRecorrencia: expect.stringContaining("líquido") }],
      folha: { total: 1, resumo: { devido: "2000.00" } },
    });
    await aderir(bia, "1700.50");
    await executar();
    await executar();
    const parcelas = await db.compromissoFinanceiro.findMany({ where: { operacao: { propriedadeId } } });
    expect(parcelas).toHaveLength(1);
    expect(parcelas[0].valorOriginal.toFixed(2)).toBe("3700.50");
    expect(await listarVencimentosRecorrenciaFolha(propriedadeId, "2026-11-01")).toHaveLength(0);
    expect(await listarVencimentosRecorrenciaFolha(propriedadeId, "2026-11-02")).toHaveLength(1);
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(0);
  });

  it("rejeita fração individual, confirma grupo e lote idempotente, protege a folha e reabre o lote com um único inverso", async () => {
    const folha = await preparar(["Ana QA", "Bruna QA"], [1600, 2000]);
    const [a, b] = folha.itens;
    const url = `${base}/${folha.id}/pagamentos`;
    expect((await rota(url, pagar([{ itemId: a.id, valor: 100, saldoEsperado: 1600 }]))).status).toBe(422);
    expect(a.compromissoId).toBe(b.compromissoId);
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(0);
    const previa = await rota(`${base}/${folha.id}/previa`, {});
    expect(await previa.json()).toMatchObject({ total: "3600.00", itens: [{ valor: "1600.00" }, { valor: "2000.00" }] });
    const lote = { ...pagar([{ itemId: a.id, valor: 1600, saldoEsperado: 1600 }, { itemId: b.id, valor: 2000, saldoEsperado: 2000 }]), folhaInteira: true, compromissoId: a.compromissoId };
    const [confirmado, repetido] = await Promise.all([rota(url, lote), rota(url, lote)]);
    expect([confirmado.status, repetido.status]).toEqual([201, 201]);
    const op = await confirmado.json() as { operacaoId: string };
    expect(await repetido.json()).toMatchObject(op);
    const detalhe = `/financeiro/operacoes/${op.operacaoId}`;
    expect(await rota(detalhe).then(r => r.json())).toMatchObject({
      tipo: "PAGAMENTO_FOLHA_SALARIAL", pagamentoFolha: {
        competencia, baixas: [{ nome: "Ana QA", valor: "1600.00" }, { nome: "Bruna QA", valor: "2000.00" }],
        debitos: [{ contaId, valor: "3600.00" }],
      },
    });
    expect((await rota(detalhe, undefined, "verValores")).status).toBe(200);
    expect((await rota(detalhe, undefined, "")).status).toBe(404);
    expect((await rota(`${base}?competencia=${competencia}`, undefined, "verValores")).status).toBe(200);
    expect(await rota("/financeiro/contas", undefined, "verValores").then(r => r.json())).toMatchObject([{ saldoAtual: "6400", ultimaOperacao: expect.any(Object) }]);
    expect(await rota("/financeiro/configuracoes?produtos=nenhum", undefined, "").then(r => r.json()))
      .toMatchObject({ contas: [{ ultimaOperacao: null }] });
    const outro = await db.propriedade.create({ data: { nome: `Outro QA ${randomUUID()}` } });
    expect((await rota(`${base}/${folha.id}/previa`, {}, undefined, outro.id)).status).toBe(404);
    expect(await notas.analisarCategorias({ base: "compras", inicio: "2026-10-01", fim: "2026-10-31" }, propriedadeId)).toMatchObject({ total: "3600.00" });
    expect(await notas.analisarCategorias({ base: "pagamentos", inicio: "2026-11-01", fim: "2026-11-30" }, propriedadeId)).toMatchObject({ total: "3600.00" });
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(1);
    expect((await rota(`${detalhe}/estorno`, { motivo: "Estorno de teste" })).status).toBe(201);
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(2);
    const resumo = await rota(`${base}?competencia=${competencia}`).then(r => r.json());
    expect(resumo).toMatchObject({ folha: { resumo: { devido: "3600.00", pago: "0.00", emAberto: "3600.00" } } });
  });

  it("complementa a folha sem repetir obrigações e rejeita vencimento desatualizado", async () => {
    const folha = await preparar(["Ana QA"], [600]);
    const [ana] = folha.itens;
    const urlPagamento = `${base}/${folha.id}/pagamentos`;
    const parcial = pagar([{ itemId: ana.id, valor: 100, saldoEsperado: 600 }]);
    const futuro = { ...parcial, debitos: [{ ...parcial.debitos[0], data: "9999-12-31" }] };
    expect((await rota(urlPagamento, futuro)).status).toBe(422);
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(0);
    expect((await rota(urlPagamento, parcial)).status).toBe(422);
    const loteAntesDoComplemento = { ...pagar([{ itemId: ana.id, valor: 600, saldoEsperado: 600 }]), folhaInteira: true, compromissoId: ana.compromissoId };
    const vinculo = await db.vinculoFuncionario.create({ data: {
      propriedade: { connect: { id: propriedadeId } }, admissao: dados("2026-10-30"), saida: dados("2026-10-31"),
      funcionario: { create: { nome: "Bia QA", nomeNormalizado: "bia qa" } },
    } });
    expect(await rota(`${base}?competencia=${competencia}`).then(r => r.json())).toMatchObject({ candidatos: [{ vinculoId: vinculo.id }] });
    const itens = [{ vinculoId: vinculo.id, devido: 200, vencimento: diaPagamento }];
    const url = `${base}/${folha.id}/itens`;
    const reenvio = { chave: randomUUID(), itens };
    const respostas = await Promise.all([rota(url, reenvio), rota(url, reenvio)]);
    expect(respostas.map(r => r.status)).toEqual([201, 201]);
    expect((await rota(url, { ...reenvio, chave: randomUUID() })).status).toBe(409);
    const conflitoLote = await rota(urlPagamento, loteAntesDoComplemento);
    expect(conflitoLote.status).toBe(409);
    expect(await conflitoLote.json()).toMatchObject({ code: "SALDO_ALTERADO", saldos: [{ emAberto: "600.00" }, { emAberto: "200.00" }] });
    const dto = await rota(`${base}?competencia=${competencia}`).then(r => r.json());
    expect(dto).toMatchObject({ candidatos: [], folha: {
      total: 2, resumo: { devido: "800.00", pago: "0.00", emAberto: "800.00" },
    } });
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(0);
    const corrigir = `${url}/${ana.id}`;
    const correcao = { devido: 600, devidoEsperado: 600, vencimentoEsperado: diaPagamento, motivo: "Corrige o vencimento" };
    const primeira = await rota(corrigir, { ...correcao, vencimento: "2026-11-10" }, undefined, propriedadeId, "PATCH");
    expect(primeira.status).toBe(200);
    expect((await rota(corrigir, { ...correcao, vencimento: "2026-11-11" }, undefined, propriedadeId, "PATCH")).status).toBe(409);
    const grupos = await db.compromissoFinanceiro.findMany({ where: { operacaoId: folha.operacaoId }, orderBy: { dataVencimento: "asc" } });
    expect(grupos.map(c => [c.dataVencimento, c.valorOriginal.toString()])).toEqual([[dados(diaPagamento), "200"], [dados("2026-11-10"), "600"]]);
    const previa = await rota(`${base}/${folha.id}/previa`, { compromissoId: grupos[1].id });
    expect(await previa.json()).toMatchObject({ total: "600.00", itens: [{ itemId: ana.id }] });
  });

  it("vincula uma obrigação anterior conservando seu pagamento e sua origem", async () => {
    const pessoa = await db.funcionario.create({ data: {
      nome: "Ana QA", nomeNormalizado: "ana qa", parceiro: { create: { nome: "Ana QA", tipo: "FUNCIONARIO" } },
    } });
    const vinculo = await db.vinculoFuncionario.create({ data: { propriedadeId, funcionarioId: pessoa.id, admissao: dados("2026-10-01") } });
    const origem = await db.operacao.create({ data: {
      propriedadeId, tipo: "SERVICO", status: "CONFIRMADA", data: dados("2026-10-01"), valorTotal: 600, parceiroId: pessoa.parceiroId,
    } });
    const anterior = await db.compromissoFinanceiro.create({ data: {
      operacaoId: origem.id, tipo: "PAGAR", valorOriginal: 600, dataVencimento: dados(diaPagamento), parceiroId: pessoa.parceiroId,
    } });
    const liquidacao = await rota(`/financeiro/compromissos/${anterior.id}/liquidacoes`, { valor: 200, data: diaPagamento, contaId });
    expect(liquidacao.status).toBe(201);
    const resposta = await rota(`${base}/preparacao`, { competencia, chave: randomUUID(), itens: [{
      vinculoId: vinculo.id, compromissoId: anterior.id, devido: 600, vencimento: diaPagamento,
    }] });
    expect(resposta.status).toBe(201);
    const folha = await resposta.json() as { id: string; operacaoId: string };
    const resumo = await rota(`${base}?competencia=${competencia}`).then(r => r.json());
    expect(resumo).toMatchObject({ folha: {
      resumo: { devido: "600.00", pago: "200.00", emAberto: "400.00" },
      itens: [{ compromissoId: anterior.id }],
    } });
    expect(await db.compromissoFinanceiro.count({ where: { operacaoId: folha.operacaoId } })).toBe(0);
    expect((await db.compromissoFinanceiro.findUniqueOrThrow({ where: { id: anterior.id } })).operacaoId).toBe(origem.id);
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(1);
    const legado = await rota(`/financeiro/compromissos/${anterior.id}/liquidacoes`, { valor: 10, data: diaPagamento, contaId });
    expect(legado.status).toBe(409);
  });

  it("retira um item próprio depois do estorno, mantém a baixa antiga e permite preparar o vínculo novamente", async () => {
    const folha = await preparar(["Ana QA", "Bruna QA"], [600, 800]);
    const [item] = folha.itens;
    const url = `${base}/${folha.id}/itens/${item.id}/retirada`;
    const comando = { devidoEsperado: 600, vencimentoEsperado: diaPagamento, motivo: "Funcionária incluída em duplicidade" };
    const folhaUrl = `${base}?competencia=${competencia}`;
    const historico = `${base}/vinculos/${item.vinculoId}/historico`;
    const pagamento = await rota(`${base}/${folha.id}/pagamentos`, pagar([{ itemId: item.id, valor: 600, saldoEsperado: 600 }]));
    expect(pagamento.status).toBe(201);
    const { operacaoId } = await pagamento.json() as { operacaoId: string };
    expect((await rota(url, comando)).status).toBe(409);
    expect((await rota(`/financeiro/operacoes/${operacaoId}/estorno`, { motivo: "Pagamento lançado na folha errada" })).status).toBe(201);
    const fechar = await db.periodoFinanceiro.create({ data: { propriedadeId, ano: 2026, mes: 10, status: "FECHADO" } });
    expect(await rota(url, comando).then(r => r.json())).toMatchObject({ code: "PERIODO_FECHADO" });
    await db.periodoFinanceiro.update({ where: { id: fechar.id }, data: { status: "ABERTO" } });

    const retirada = await rota(url, comando);
    expect(retirada.status).toBe(200);
    expect(await rota(url, comando).then(r => r.json())).toEqual(await retirada.json());
    expect(await rota(folhaUrl).then(r => r.json())).toMatchObject({
      folha: { total: 1, resumo: { devido: "800.00", pago: "0.00", emAberto: "800.00" } },
      candidatos: [{ vinculoId: item.vinculoId }],
    });
    await expect(db.compromissoFinanceiro.findUnique({ where: { id: item.compromissoId } })).resolves.toMatchObject({ status: "PENDENTE" });
    expect(await rota(historico).then(r => r.json())).toMatchObject({
      itens: [{ folhaItemId: item.id, situacao: "RETIRADO", operacoes: [{ id: operacaoId, status: "CANCELADA", valor: "600.00" }] }],
    });
    const nova = await rota(`${base}/${folha.id}/itens`, { chave: randomUUID(), itens: [
      { vinculoId: item.vinculoId, devido: 700, vencimento: diaPagamento },
    ] });
    expect(nova.status).toBe(201);
    expect(await rota(`/financeiro/operacoes/${folha.operacaoId}`).then(r => r.json())).toMatchObject({
      status: "CONFIRMADA", valorTotal: "1500", preparacaoFolha: { competencia, devido: "1500.00", pago: "0.00", emAberto: "1500.00" },
    });
    expect(await rota(`/financeiro/operacoes/${operacaoId}`).then(r => r.json())).toMatchObject({
      pagamentoFolha: { baixas: [{ itemId: item.id, nome: "Ana QA", ativo: false }] },
    });
  });

  it("retira compromisso externo conservando a OP e as baixas legadas, e mantém o histórico ao readotar", async () => {
    const pessoa = await db.funcionario.create({ data: {
      nome: "Ana QA", nomeNormalizado: "ana qa", parceiro: { create: { nome: "Ana QA", tipo: "FUNCIONARIO" } },
    } });
    const vinculo = await db.vinculoFuncionario.create({ data: { propriedadeId, funcionarioId: pessoa.id, admissao: dados("2026-10-01") } });
    const origem = await db.operacao.create({ data: {
      propriedadeId, tipo: "SERVICO", status: "CONFIRMADA", data: dados("2026-10-01"), valorTotal: 600, parceiroId: pessoa.parceiroId,
    } });
    const compromisso = await db.compromissoFinanceiro.create({ data: {
      operacaoId: origem.id, tipo: "PAGAR", valorOriginal: 600, dataVencimento: dados(diaPagamento), parceiroId: pessoa.parceiroId,
    } });
    const registrarBaixaLegada = (valor: number) => rota(`/financeiro/compromissos/${compromisso.id}/liquidacoes`, { valor, data: diaPagamento, contaId });
    expect((await registrarBaixaLegada(200)).status).toBe(201);
    const selecao = [{ vinculoId: vinculo.id, compromissoId: compromisso.id, devido: 600, vencimento: diaPagamento }];
    const preparo = await rota(`${base}/preparacao`, { competencia, chave: randomUUID(), itens: selecao });
    expect(preparo.status).toBe(201);
    const folha = await preparo.json() as { id: string; operacaoId: string };
    const estadoFolha = async () => rota(`${base}?competencia=${competencia}`).then(r => r.json()) as Promise<{
      folha: { itens: { id: string; pago: string; adotado: boolean; podeRetirar: boolean; operacoes: { id: string }[] }[] };
    }>;
    const [item] = (await estadoFolha()).folha.itens;
    expect(item).toMatchObject({ pago: "200.00", adotado: true, podeRetirar: true });
    const pagamento = await rota(`${base}/${folha.id}/pagamentos`, pagar([{ itemId: item.id, valor: 400, saldoEsperado: 400 }]));
    expect(pagamento.status).toBe(201);
    const { operacaoId } = await pagamento.json() as { operacaoId: string };
    const retiradaUrl = `${base}/${folha.id}/itens/${item.id}/retirada`;
    const comando = { devidoEsperado: 600, vencimentoEsperado: diaPagamento, motivo: "Compromisso externo vinculado por engano" };
    expect((await rota(retiradaUrl, comando)).status).toBe(409);
    expect((await rota(`/financeiro/operacoes/${operacaoId}/estorno`, { motivo: "Retirar folha gravada em duplicidade" })).status).toBe(201);
    expect((await rota(retiradaUrl, comando)).status).toBe(200);
    await expect(db.operacao.findUnique({ where: { id: origem.id } })).resolves.toMatchObject(origem);
    const { valoresCompromisso } = await import("../../src/services/financeiro/regras.js");
    const aposEstorno = valoresCompromisso(await db.compromissoFinanceiro.findUniqueOrThrow({
      where: { id: compromisso.id }, include: { liquidacoes: { include: { transacao: true } } },
    }));
    expect(aposEstorno.status).toBe("PARCIAL");
    expect(aposEstorno.valorLiquidado.toFixed(2)).toBe("200.00");
    expect(aposEstorno.saldoExigivel.toFixed(2)).toBe("400.00");
    const detalhe = await rota(`/financeiro/operacoes/${origem.id}`, undefined, "verValores").then(r => r.json());
    expect(detalhe.compromissos[0].liquidacoes).toHaveLength(2);
    expect(detalhe.compromissos[0].liquidacoes).toEqual(expect.arrayContaining([
      expect.objectContaining({ valor: "200", itemFolhaId: null, transacao: expect.objectContaining({ status: "CONFIRMADA" }) }),
      expect.objectContaining({ valor: "400", itemFolhaId: item.id, transacao: expect.objectContaining({ status: "REVERTIDA" }) }),
    ]));
    expect((await registrarBaixaLegada(10)).status).toBe(201);
    const novo = await rota(`${base}/${folha.id}/itens`, { chave: randomUUID(), itens: selecao });
    expect(novo.status).toBe(201);
    const [novoItem] = (await estadoFolha()).folha.itens;
    expect(novoItem).toMatchObject({ pago: "210.00", adotado: true, podeRetirar: true, operacoes: [{ id: origem.id }] });
    expect(novoItem.id).not.toBe(item.id);
    expect(await rota(`/financeiro/operacoes/${operacaoId}`).then(r => r.json())).toMatchObject({
      pagamentoFolha: { baixas: [{ itemId: item.id, nome: "Ana QA", ativo: false }] },
    });
    expect((await rota(`${base}/${folha.id}/itens/${novoItem.id}/retirada`, comando)).status).toBe(200);
    expect((await rota(`/financeiro/operacoes/${origem.id}/estorno`, { motivo: "Corrigir a operação na sua origem" })).status).toBe(201);
  });

  it("conserva o histórico no sítio inativo e impede saída anterior à competência ativa", async () => {
    const folha = await preparar(["Ana QA"], [300]);
    const [item] = folha.itens;
    await expect(db.vinculoFuncionario.update({
      where: { id: item.vinculoId }, data: { admissao: dados("2026-09-01"), saida: dados("2026-09-30") },
    })).rejects.toThrow();
    await db.propriedade.update({ where: { id: propriedadeId }, data: { ativo: false } });
    expect(await rota(`${base}/vinculos/${item.vinculoId}/historico`).then(r => r.json())).toMatchObject({
      itens: [{ folhaItemId: item.id, devido: "300.00", retiradoEm: null }],
    });
    expect((await rota(`${base}/${folha.id}/itens/${item.id}/retirada`, {
      devidoEsperado: 300, vencimentoEsperado: diaPagamento, motivo: "Retirar vínculo incluído indevidamente",
    })).status).toBe(422);
  });

  it("concilia apenas o residual de um débito e desfaz a baixa sem devolver dinheiro", async () => {
    const folha = await preparar(["Ana QA", "Bruna QA"], [600, 600]);
    const avulso = await db.transacaoFinanceira.create({ data: {
      propriedadeId, tipo: "PAGAMENTO", data: dados(diaPagamento), valorTotal: 1000, movimentos: {
        create: { contaId, direcao: "SAIDA", valor: 1000 },
      },
    } });
    const origem = await db.operacao.create({ data: {
      propriedadeId, tipo: "SERVICO", status: "CONFIRMADA", data: dados(diaPagamento), valorTotal: 400,
    } });
    const compromisso = await db.compromissoFinanceiro.create({ data: {
      operacaoId: origem.id, tipo: "PAGAR", status: "LIQUIDADO", dataVencimento: dados(diaPagamento), valorOriginal: 400,
      liquidacoes: { create: { valor: 400, transacaoId: avulso.id } },
    } });
    const [a, b] = folha.itens;
    const url = `${base}/${folha.id}/pagamentos`;
    const resposta = await Promise.all([a, b].map(i => rota(url, pagar([{ itemId: i.id, valor: 600, saldoEsperado: 600 }], avulso.id))));
    expect(resposta.map(r => r.status).sort()).toEqual([201, 409]);
    const op = await resposta.find(r => r.status === 201)!.json() as { operacaoId: string };
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(1);
    expect(await db.transacaoFinanceira.findUnique({ where: { id: avulso.id } })).toMatchObject({ status: "CONFIRMADA", operacaoId: null });
    const compromissos = await rota("/financeiro/compromissos").then(r => r.json()) as { id: string }[];
    expect(compromissos.find(c => c.id === a.compromissoId)).toMatchObject({
      status: "PARCIAL", folhaParcela: { competencia, pessoas: 2, pendentes: 1, pago: "600.00" },
    });
    const analise = await notas.analisarCategorias({ base: "pagamentos", inicio: diaPagamento, fim: diaPagamento }, propriedadeId);
    expect(analise.total).toBe("1000.00");
    expect(analise.categorias).toEqual(expect.arrayContaining([{ categoria: "Salários", valor: "600.00" }]));
    await expect(lerFolhaNaIa(folha.operacaoId, op.operacaoId)).resolves.toEqual({
      lancamentos: [{ id: folha.operacaoId }], pago: "600.00", aberto: "600.00",
    });
    const fechado = await db.periodoFinanceiro.create({ data: { propriedadeId, ano: 2026, mes: 11, status: "FECHADO" } });
    const bloqueada = await rota(`/financeiro/operacoes/${op.operacaoId}/estorno`, { motivo: "Vínculo equivocado" });
    expect(bloqueada.status).toBe(409);
    expect(await bloqueada.json()).toMatchObject({ code: "PERIODO_FECHADO" });
    expect(await db.debitoFolhaSalarial.findFirst({ where: { pagamentoId: op.operacaoId } })).toMatchObject({ revogadoEm: null });
    await db.periodoFinanceiro.update({ where: { id: fechado.id }, data: { status: "ABERTO" } });
    expect((await rota(`/financeiro/operacoes/${op.operacaoId}/estorno`, { motivo: "Vínculo equivocado" })).status).toBe(201);
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(1);
    expect(await db.liquidacao.findFirst({ where: { compromissoId: compromisso.id } })).toMatchObject({ revogadoEm: null });
    const resumo = await rota(`${base}?competencia=${competencia}`).then(r => r.json());
    expect(resumo).toMatchObject({ folha: { resumo: { pago: "0.00", emAberto: "1200.00" } } });
    await expect(lerFolhaNaIa(folha.operacaoId, op.operacaoId)).resolves.toEqual({
      lancamentos: [{ id: folha.operacaoId }], pago: "0.00", aberto: "1200.00",
    });
  });

  it("encontra um débito avulso mesmo após mais de 500 lançamentos sem saldo", async () => {
    const origem = await db.operacao.create({ data: {
      propriedadeId, tipo: "SERVICO", status: "CONFIRMADA", data: dados(diaPagamento), valorTotal: 501,
    } });
    const compromisso = await db.compromissoFinanceiro.create({ data: {
      operacaoId: origem.id, tipo: "PAGAR", status: "LIQUIDADO", dataVencimento: dados(diaPagamento), valorOriginal: 501,
    } });
    const IDs = Array.from({ length: 501 }, () => randomUUID());
    await db.transacaoFinanceira.createMany({ data: IDs.map(id => ({
      id, propriedadeId, tipo: "PAGAMENTO", data: dados(diaPagamento), valorTotal: 1, semMovimentoConta: true, operacaoId: origem.id,
    })) });
    await db.liquidacao.createMany({ data: IDs.map(transacaoId => ({ compromissoId: compromisso.id, transacaoId, valor: 1 })) });
    const avulso = await db.transacaoFinanceira.create({ data: {
      propriedadeId, tipo: "PAGAMENTO", data: dados("2026-10-31"), valorTotal: 99, semMovimentoConta: true,
    } });
    expect(await rota(`${base}/debitos?inicio=2026-10-01&fim=${diaPagamento}`).then(r => r.json())).toMatchObject({
      truncado: false, itens: [{ id: avulso.id, disponivel: "99.00" }],
    });
  }, 15_000);

  it("prepara 25 funcionários, baixa débitos distintos em uma OP e estorna o lote", async () => {
    const nomes = Array.from({ length: 25 }, (_, i) => `Pessoa QA ${String(i + 1).padStart(2, "0")}`);
    const folha = await preparar(nomes, nomes.map(() => 80));
    expect(folha.itens).toHaveLength(15);
    const previa = await rota(`${base}/${folha.id}/previa`, {}).then(r => r.json()) as { itens: { itemId: string; valor: string; emAberto: string }[]; total: string };
    expect(previa.itens).toHaveLength(25);
    expect(previa.total).toBe("2000.00");
    const itens = previa.itens.map(i => ({ itemId: i.itemId, valor: i.valor, saldoEsperado: i.emAberto }));
    const payload = {
      chave: randomUUID(), folhaInteira: true, compromissoId: folha.itens[0].compromissoId, itens, debitos: itens.map(i => ({
        data: diaPagamento, contaId, formaPagamento: "PIX", alocacoes: [{ itemId: i.itemId, valor: i.valor }],
      })),
    };
    const resposta = await rota(`${base}/${folha.id}/pagamentos`, payload);
    expect(resposta.status).toBe(201);
    const operacao = await resposta.json() as { operacaoId: string; valor: string };
    expect(operacao.valor).toBe("2000.00");
    expect(await db.movimentoConta.count({ where: { contaId, direcao: "SAIDA" } })).toBe(25);
    expect(await db.compromissoFinanceiro.count({ where: { operacaoId: folha.operacaoId, status: "LIQUIDADO" } })).toBe(1);
    expect((await rota(`/financeiro/operacoes/${operacao.operacaoId}/estorno`, { motivo: "Estorno do lote conferido" })).status).toBe(201);
    expect(await db.movimentoConta.count({ where: { contaId, direcao: "ENTRADA" } })).toBe(25);
    expect(await db.compromissoFinanceiro.count({ where: { operacaoId: folha.operacaoId, status: "PENDENTE" } })).toBe(1);
  });

  it("evita que duas prévias antigas liquidem o mesmo item e registra Balanço em Gastos sem movimento", async () => {
    const folha = await preparar(["Ana QA"], [600]);
    const [item] = folha.itens;
    await db.propriedade.update({ where: { id: propriedadeId }, data: { modoFinanceiro: "GASTOS", bancosReferencia: ["Cooperativa QA"] } });
    const comando = pagar([{ itemId: item.id, valor: 600, saldoEsperado: 600 }]);
    const { contaId: _contaId, ...debito } = comando.debitos[0];
    const payload = { ...comando, debitos: [{ ...debito, bancoReferencia: "Cooperativa QA" }] };
    const url = `${base}/${folha.id}/pagamentos`;
    const respostas = await Promise.all([rota(url, payload), rota(url, { ...payload, chave: randomUUID() })]);
    expect(respostas.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await respostas.find(r => r.status === 409)!.json()).toMatchObject({
      code: "SALDO_ALTERADO", saldos: [{ itemId: item.id, emAberto: "0.00" }],
    });
    expect(await db.movimentoConta.count({ where: { contaId } })).toBe(0);
    const balanco = `/financeiro/lancamentos-realizados?visao=balanco&pagina=1&inicio=${diaPagamento}&fim=${diaPagamento}`;
    expect(await rota(balanco).then(r => r.json())).toMatchObject({ itens: [{ valorRealizado: "600", bancoReferencia: "Cooperativa QA" }] });
    expect(await rota(balanco, undefined, "verValores").then(r => r.json())).toMatchObject({ itens: [{ valorRealizado: "600" }] });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { SEM_VINCULO } from "../../lib/ids.js";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({
  tentativaFindMany: vi.fn(), baseFindMany: vi.fn(), saldosValor: vi.fn(), planoValor: vi.fn(), registrarEntradaValor: vi.fn(), registrarSaidaValor: vi.fn(),
  tentativaFindFirst: vi.fn(),
  produtoFindUnique: vi.fn(),
  produtoFindFirst: vi.fn(),
  centroFindFirst: vi.fn(),
  periodoFindUnique: vi.fn(),
  movFindMany: vi.fn(),
  movCount: vi.fn(),
  movGroupBy: vi.fn(),
  produtoFindMany: vi.fn(),
  movFindFirst: vi.fn(),
  movCreate: vi.fn(),
  movUpdate: vi.fn(),
  opCreate: vi.fn(),
  auditCreate: vi.fn(),
  auditFindFirst: vi.fn(),
  executeRaw: vi.fn(),
  partidaFindFirst: vi.fn(),
  partidaCreate: vi.fn(),
  queryRaw: vi.fn(),
  transaction: vi.fn(),
  propriedadePrincipalId: vi.fn(),
  modoEstoque: vi.fn(),
}));

vi.mock("./configuracao.js", async original => ({ ...await original<typeof import("./configuracao.js")>(), modoEstoque: mocks.modoEstoque }));
vi.mock("./valorizacao.js", async original => ({ ...await original<typeof import("./valorizacao.js")>(), travarValorizacaoTx: vi.fn(), saldosBasesTx: mocks.saldosValor, planejarSaidaTx: mocks.planoValor, registrarEntradaValorizadaTx: mocks.registrarEntradaValor, registrarSaidaValorizadaTx: mocks.registrarSaidaValor, registrarInversoValorizadoTx: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: {
  $transaction: mocks.transaction,
  $queryRaw: mocks.queryRaw,
  tentativaReprodutiva: { findMany: mocks.tentativaFindMany },
  produto: { findMany: mocks.produtoFindMany },
  movimentoEstoque: { groupBy: mocks.movGroupBy, findMany: mocks.movFindMany, count: mocks.movCount },
} }));
vi.mock("../propriedade.js", () => ({ propriedadePrincipalId: mocks.propriedadePrincipalId, escopoPadraoLeitura: vi.fn().mockResolvedValue(1) }));

import { obterCustosMedios, ajustarContagem, previaAjuste, previaAjusteSchema, ajusteContagemSchema, estornarMovimentoTx, listarMovimentos, listarSaldos, produtosComEstoque, produtoTemEstoque, registrarMovimento } from "./estoque.js";

const tx = () => ({
  $executeRaw: mocks.executeRaw,
  tentativaReprodutiva: { findFirst: mocks.tentativaFindFirst },
  produto: { findUnique: mocks.produtoFindUnique, findFirst: mocks.produtoFindFirst },
  centroCusto: { findFirst: mocks.centroFindFirst },
  periodoFinanceiro: { findUnique: mocks.periodoFindUnique },
  movimentoEstoque: { findMany: mocks.movFindMany, groupBy: mocks.movGroupBy, findFirst: mocks.movFindFirst, create: mocks.movCreate, update: mocks.movUpdate },
  operacao: { create: mocks.opCreate },
  auditoriaFinanceira: { create: mocks.auditCreate, findFirst: mocks.auditFindFirst },
  partidaProduto: { findFirst: mocks.partidaFindFirst, create: mocks.partidaCreate },
  $queryRaw: mocks.queryRaw,
});

const produto = { id: uid(3), nome: "Ureia", unidade: "KG", ativo: true, centrosCusto: [{ centroCustoId: uid(9) }, { centroCustoId: uid(11) }] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.baseFindMany.mockResolvedValue([]);
  mocks.saldosValor.mockResolvedValue([{ id: "base", quantidade: new Prisma.Decimal(20), valor: new Prisma.Decimal(120) }]);
  mocks.planoValor.mockResolvedValue({ metodo: "FIFO_AQUISICAO_V1", parcelas: [], valorTotal: new Prisma.Decimal(12), custoUnitario: new Prisma.Decimal(6) });
  mocks.tentativaFindMany.mockResolvedValue([]);
  mocks.tentativaFindFirst.mockResolvedValue(null);
  mocks.transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx()));
  mocks.produtoFindUnique.mockResolvedValue(produto);
  mocks.produtoFindFirst.mockResolvedValue(produto);
  mocks.centroFindFirst.mockResolvedValue({ id: uid(11), ativo: true });
  mocks.periodoFindUnique.mockResolvedValue(null);
  mocks.opCreate.mockResolvedValue({ id: uid(50), itens: [{ id: uid(51) }] });
  mocks.movCreate.mockResolvedValue({ id: uid(100), quantidade: new Prisma.Decimal(1) });
  mocks.movUpdate.mockResolvedValue({});
  mocks.auditCreate.mockResolvedValue({});
  mocks.auditFindFirst.mockResolvedValue(null);
  mocks.executeRaw.mockResolvedValue(0);
  mocks.queryRaw.mockResolvedValue([]);
  mocks.propriedadePrincipalId.mockResolvedValue(1);
  mocks.modoEstoque.mockResolvedValue("POR_SITIO");
  mocks.movGroupBy.mockResolvedValue([]);
  mocks.movFindFirst.mockResolvedValue({ id: uid(1) }); // por padrão o produto tem estoque no sítio
});

describe("ajustarContagem", () => {
  it("propaga o centro de custo escolhido ao movimento e audita", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(10) }]);
    await ajustarContagem({ produtoId: uid(3), quantidadeContada: 8, saldoEsperado: 10, observacao: "Contagem física", propriedadeId: 1, centroCustoId: uid(11), usuarioId: 7 });
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ tipo: "AJUSTE", origem: "AJUSTE_INVENTARIO", centroCustoId: uid(11), quantidade: -2, criadoPorId: 7, propriedadeId: 1 }) });
    expect(mocks.opCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tipo: "AJUSTE_ESTOQUE", criadoPorId: 7 }) }));
    expect(mocks.auditCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ entidade: "Operacao", entidadeId: uid(50), acao: "AJUSTE_CONTAGEM", usuarioId: 7 }) });
  });

  it("saldo real de 1,005 (3 casas) casa com saldoEsperado: 1.005 informado pelo client — antes dava CONFLITO por arredondar a 2 casas", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal("1.005") }]);
    await expect(
      ajustarContagem({ produtoId: uid(3), quantidadeContada: 2.005, saldoEsperado: 1.005, observacao: "Contagem física", propriedadeId: 1, usuarioId: 7 }),
    ).resolves.toMatchObject({ saldoAnterior: 1.005, diferenca: 1 });
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ quantidade: 1 }) });
  });

  it("saldoEsperado divergente do saldo real (mesmo em 3 casas) continua CONFLITO", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal("1.005") }]);
    await expect(
      ajustarContagem({ produtoId: uid(3), quantidadeContada: 2, saldoEsperado: 1.01, observacao: "Contagem física", propriedadeId: 1, usuarioId: 7 }),
    ).rejects.toMatchObject({ code: "CONFLITO" });
  });
  const ajuste = { produtoId: uid(3), quantidadeContada: 200, saldoEsperado: 100, observacao: "Contagem física", propriedadeId: 1 };
  const embalagemConferida = { quantidade: 2, unidade: "ML" as const, fator: "100" };

  it("recusa o fator antigo mesmo quando outra pessoa só alterou o cadastro", async () => {
    mocks.produtoFindFirst.mockResolvedValue({ ...produto, unidade: "ML", unidadeConteudoEmbalagem: "ML", conteudoEmbalagem: new Prisma.Decimal(50) });
    await expect(ajustarContagem({ ...ajuste, contagemEmbalagem: embalagemConferida }))
      .rejects.toMatchObject({ code: "CONFLITO", campo: "contagemEmbalagem" });
    expect(mocks.opCreate).not.toHaveBeenCalled();
    expect(mocks.movCreate).not.toHaveBeenCalled();
  });

  it("confere a quantidade digitada e audita sua medida quando o fator permanece", async () => {
    const produtoEmbalado = { ...produto, unidade: "ML", unidadeConteudoEmbalagem: "ML", conteudoEmbalagem: new Prisma.Decimal(100) };
    mocks.produtoFindFirst.mockResolvedValue(produtoEmbalado);
    mocks.produtoFindUnique.mockResolvedValue(produtoEmbalado);
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(100) }]);
    await expect(ajustarContagem({ ...ajuste, quantidadeContada: 300, contagemEmbalagem: embalagemConferida }))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "contagemEmbalagem" });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    await expect(ajustarContagem({ ...ajuste, contagemEmbalagem: embalagemConferida })).resolves.toMatchObject({ quantidadeContada: 200, diferenca: 100 });
    expect(mocks.auditCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      acao: "AJUSTE_CONTAGEM", estadoPosterior: expect.objectContaining({ contagemEmbalagem: embalagemConferida }),
    }) });
  });

  it("recusa fração de um frasco cadastrado como contagem sem conteúdo", async () => {
    mocks.produtoFindFirst.mockResolvedValue({ ...produto, unidade: "UN", unidadeContagem: "Frasco" });
    await expect(ajustarContagem({ ...ajuste, quantidadeContada: 2.5 })).rejects.toMatchObject({ code: "VALIDACAO", campo: "quantidadeContada" });
    expect(mocks.movCreate).not.toHaveBeenCalled();
  });

  it("recusa ajuste positivo sem lastro e preserva o lançamento para a via documentada", async () => {
    mocks.movFindMany.mockResolvedValue([]);
    mocks.saldosValor.mockResolvedValue([]);
    await expect(ajustarContagem({ ...ajuste, saldoEsperado: 0 })).rejects.toMatchObject({ code: "SEM_LASTRO" });
    expect(mocks.opCreate).not.toHaveBeenCalled();
    expect(mocks.movCreate).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-10-31T23:59:00Z", "2026-10-31", 10],
    ["2026-11-01T00:00:00Z", "2026-10-31", 10],
    ["2026-11-01T02:59:00Z", "2026-10-31", 10],
    ["2026-11-01T03:00:00Z", "2026-11-01", 11],
  ])("usa o dia em São Paulo no corte do saldo e no período financeiro em %s", async (hora, dia, mes) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(hora));
    try {
      mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(100) }]);
      mocks.periodoFindUnique.mockResolvedValue({ status: mes === 10 ? "FECHADO" : "ABERTO" });
      if (mes === 10) {
        await expect(ajustarContagem(ajuste)).rejects.toMatchObject({ code: "MES_FECHADO" });
        expect(mocks.movCreate).not.toHaveBeenCalled();
      } else {
        await ajustarContagem(ajuste);
        expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ data: new Date(dia) }) });
      }
      expect(mocks.movFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ data: { lte: new Date(dia) } }) }));
      expect(mocks.periodoFindUnique).toHaveBeenCalledWith({ where: { propriedadeId_ano_mes: { propriedadeId: 1, ano: 2026, mes } } });
    } finally {
      vi.useRealTimers();
    }
  });

});

describe("ajustarContagem — conferência rápida", () => {
  it("recupera o recibo original antes de reler o saldo e confere intenção, sítio e autor", async () => {
    const entrada = { ...ajusteContagemSchema.parse({ chave: uid(72), produtoId: uid(3), diferenca: 1, saldoEsperado: 2, observacao: "Conferência física" }), propriedadeId: 1, usuarioId: 7 };
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(2) }]);
    const recibo = await ajustarContagem(entrada);
    expect(mocks.executeRaw.mock.calls[0][0].join("")).toContain("pg_advisory_xact_lock");
    expect(mocks.executeRaw.mock.invocationCallOrder[0]).toBeLessThan(mocks.auditFindFirst.mock.invocationCallOrder[0]);
    expect(mocks.auditFindFirst.mock.invocationCallOrder[0]).toBeLessThan(mocks.movFindMany.mock.invocationCallOrder[0]);
    expect(recibo).toMatchObject({ saldoAnterior: 2, quantidadeContada: 3, diferenca: 1, valorTotal: 6, custoUnitario: 6 });
    mocks.auditFindFirst.mockResolvedValue(mocks.auditCreate.mock.calls[0][0].data);
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(3) }]);
    await expect(ajustarContagem(entrada)).resolves.toEqual(recibo);
    for (const troca of [{ saldoEsperado: 3 }, { propriedadeId: 2 }, { usuarioId: 8 }, { diferenca: 2 }]) {
      await expect(ajustarContagem({ ...entrada, ...troca })).rejects.toMatchObject({ code: "CONFLITO" });
    }
    expect(mocks.movFindMany).toHaveBeenCalledOnce();
    expect(mocks.movCreate).toHaveBeenCalledOnce();
    expect(mocks.opCreate).toHaveBeenCalledOnce();
    expect(mocks.registrarEntradaValor).toHaveBeenCalledOnce();
    expect(mocks.auditCreate).toHaveBeenCalledOnce();
  });

  it("diferença soma ao saldo sem pedir a quantidade contada e devolve o valor movido", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(10) }]);
    const r = await ajustarContagem({ produtoId: uid(3), diferenca: 3, saldoEsperado: 10, observacao: "Conferência 21/12", propriedadeId: 1, usuarioId: 7 });
    expect(r).toMatchObject({ saldoAnterior: 10, quantidadeContada: 13, diferenca: 3, valorTotal: 18, custoUnitario: 6 });
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ quantidade: 3 }) });
  });
  it("retirada maior que o saldo é recusada antes de gravar", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(2) }]);
    await expect(ajustarContagem({ produtoId: uid(3), diferenca: -3, saldoEsperado: 2, observacao: "Conferência 21/12", propriedadeId: 1 }))
      .rejects.toMatchObject({ code: "VALIDACAO", message: expect.stringContaining("passa do saldo") });
    expect(mocks.movCreate).not.toHaveBeenCalled();
  });
  it("primeira entrada sem base usa o custo documentado", async () => {
    mocks.movFindMany.mockResolvedValue([]);
    mocks.saldosValor.mockResolvedValue([]);
    const r = await ajustarContagem({ produtoId: uid(3), diferenca: 100, saldoEsperado: 0, custoUnitario: 0.35, referenciaValor: "NF 4512", evidenciaValor: "NF 4512 de 10/12", observacao: "Conferência 21/12", propriedadeId: 1 });
    expect(r.valorTotal).toBe(35);
    expect(mocks.movCreate.mock.calls[0][0].data).toMatchObject({ evidenciaValor: expect.objectContaining({ referencia: "NF 4512", valorTotal: "35.00" }) });
  });
  const dadosFrasco = { produtoId: produto.id, saldoEsperado: 0, diferenca: 1000, propriedadeId: 1,
    custoEmbalagem: { unidade: "ML" as const, fator: "1000", valor: 12.98 },
    referenciaValor: "NF 123", evidenciaValor: "Nota 123", observacao: "Conferência da nota", chave: uid(76) };
  function prepararFrasco(fator = "1000") {
    const frasco = { ...produto, unidade: "ML", unidadePrincipal: "EMBALAGEM", unidadeConteudoEmbalagem: "ML",
      conteudoEmbalagem: new Prisma.Decimal(fator) };
    mocks.produtoFindUnique.mockResolvedValue(frasco);
    mocks.produtoFindFirst.mockResolvedValue(frasco);
    mocks.movFindMany.mockResolvedValue([]);
    mocks.saldosValor.mockResolvedValue([]);
  }

  it.each([1000, -1000])("recusa a diferença %s quando a embalagem muda sem alterar saldo nem base de custo", async diferenca => {
    prepararFrasco("500");
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(1000) }]);
    mocks.saldosValor.mockResolvedValue([{ id: "base", quantidade: new Prisma.Decimal(1000), valor: new Prisma.Decimal("12.98") }]);
    const dados = { produtoId: produto.id, diferenca, saldoEsperado: 1000, observacao: "Conferência de estoque",
      medidaEmbalagem: { unidade: "ML", fator: "1000" } };
    const previa = { ...previaAjusteSchema.parse(dados), propriedadeId: 1 };
    const entrada = { ...ajusteContagemSchema.parse(dados), propriedadeId: 1 };
    await expect(ajustarContagem(entrada)).rejects.toMatchObject({ code: "CONFLITO", campo: "medidaEmbalagem" });
    await expect(previaAjuste(previa)).resolves.toMatchObject({ impedimento: expect.stringContaining("embalagem mudou") });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    expect(mocks.opCreate).not.toHaveBeenCalled();
  });

  it("a medida física do frasco participa da chave e não exige informar custo", async () => {
    prepararFrasco();
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(1000) }]);
    mocks.saldosValor.mockResolvedValue([{ id: "base", quantidade: new Prisma.Decimal(1000), valor: new Prisma.Decimal("12.98") }]);
    const dados = { chave: uid(77), produtoId: produto.id, diferenca: 1000, saldoEsperado: 1000, observacao: "Conferência de estoque" };
    const comMedida = (fator: string) => ({ ...ajusteContagemSchema.parse({ ...dados, medidaEmbalagem: { unidade: "ML", fator } }), propriedadeId: 1 });
    const recibo = await ajustarContagem(comMedida("1000"));
    expect(recibo).toMatchObject({ quantidadeContada: 2000, valorTotal: 12.98 });
    mocks.auditFindFirst.mockResolvedValue(mocks.auditCreate.mock.calls[0][0].data);
    await expect(ajustarContagem(comMedida("1000"))).resolves.toEqual(recibo);
    await expect(ajustarContagem(comMedida("500"))).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.movCreate).toHaveBeenCalledOnce();
  });

  it.each([
    ["1000", 12.98, 1000, "12.98", "0.0130"],
    ["500", 35.26, 1000, "70.52", "0.0705"],
    ["10000", 4.50, 10000, "4.50", "0.0005"],
    ["1000", 12.99, 500, "6.50", "0.0130"],
    ["1000", 0, 1000, "0.00", "0.0000"],
  ] as const)("conserva o total na prévia e na gravação com fator %s, valor %s e quantidade %s", async (fator, valor, diferenca, total, unitario) => {
    prepararFrasco(fator);
    const custoEmbalagem = { ...dadosFrasco.custoEmbalagem, fator, valor };
    const dados = { ...dadosFrasco, custoEmbalagem, diferenca };
    const previsto = { valorTotal: Number(total), custoUnitario: Number(unitario) };
    await expect(previaAjuste({ ...previaAjusteSchema.parse(dados), propriedadeId: 1 })).resolves.toMatchObject({ ...previsto, semBase: true });
    const entrada = { ...ajusteContagemSchema.parse(dados), propriedadeId: 1, usuarioId: 7 };
    const recibo = await ajustarContagem(entrada);
    expect(recibo).toMatchObject(previsto);
    expect(mocks.opCreate.mock.calls[0][0].data.valorTotal.toFixed(2)).toBe(total);
    const movimento = mocks.movCreate.mock.calls[0][0].data;
    expect(movimento.valorTotal.toFixed(2)).toBe(total);
    expect(movimento.evidenciaValor).toMatchObject({ valorTotal: total, custoEmbalagem });
    mocks.auditFindFirst.mockResolvedValue(mocks.auditCreate.mock.calls[0][0].data);
    await expect(ajustarContagem(entrada)).resolves.toEqual(recibo);
    for (const alterado of [{ valor: valor + 1 }, { fator: "20" }, { unidade: "KG" as const }]) {
      await expect(ajustarContagem({ ...entrada, custoEmbalagem: { ...custoEmbalagem, ...alterado } })).rejects.toMatchObject({ code: "CONFLITO" });
    }
    expect(mocks.movCreate).toHaveBeenCalledOnce();
  });

  it.each([{ fator: "10" }, { unidade: "KG" as const }])("recusa medida desatualizada na prévia e antes de gravar %o", async alterada => {
    prepararFrasco();
    const dados = { ...dadosFrasco, custoEmbalagem: { ...dadosFrasco.custoEmbalagem, ...alterada } };
    await expect(previaAjuste(dados)).resolves.toMatchObject({ impedimento: expect.stringContaining("embalagem mudou") });
    await expect(ajustarContagem(dados)).rejects.toMatchObject({ code: "CONFLITO", campo: "custoEmbalagem" });
    expect(mocks.movCreate).not.toHaveBeenCalled();
  });

  it("reconhece o recibo anterior por unidade e não o confunde com um preço por embalagem", async () => {
    prepararFrasco();
    const { custoEmbalagem, ...antigo } = dadosFrasco;
    const dados = { ...antigo, custoUnitario: 0.013, usuarioId: 7 };
    const recibo = await ajustarContagem(dados);
    mocks.auditFindFirst.mockResolvedValue(mocks.auditCreate.mock.calls[0][0].data);
    const repetido = { ...ajusteContagemSchema.parse(dados), usuarioId: 7 };
    await expect(ajustarContagem(repetido)).resolves.toEqual(recibo);
    await expect(ajustarContagem({ ...antigo, custoEmbalagem: { ...custoEmbalagem, valor: 13 }, usuarioId: 7 })).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.movCreate).toHaveBeenCalledOnce();
  });

  it("exige um só custo e comprovação do valor da embalagem e mantém o formato por unidade", () => {
    expect(ajusteContagemSchema.safeParse({ ...dadosFrasco, referenciaValor: undefined }).success).toBe(false);
    for (const esquema of [ajusteContagemSchema, previaAjusteSchema]) {
      expect(esquema.safeParse({ ...dadosFrasco, custoUnitario: 0.013 }).success).toBe(false);
      expect(esquema.safeParse({ ...dadosFrasco, custoEmbalagem: { ...dadosFrasco.custoEmbalagem, valor: -1 } }).success).toBe(false);
      expect(esquema.parse({ ...dadosFrasco, custoEmbalagem: undefined, custoUnitario: 0.013 })).toMatchObject({ custoUnitario: 0.013 });
    }
  });

  it("schema exige exatamente uma forma de quantidade e a origem do valor junto do custo", () => {
    const base = { produtoId: uid(3), saldoEsperado: 1, observacao: "Conferência" };
    expect(ajusteContagemSchema.safeParse({ ...base }).success).toBe(false);
    expect(ajusteContagemSchema.safeParse({ ...base, quantidadeContada: 2, diferenca: 1 }).success).toBe(false);
    expect(ajusteContagemSchema.safeParse({ ...base, diferenca: 0 }).success).toBe(false);
    expect(ajusteContagemSchema.safeParse({ ...base, diferenca: 1, custoUnitario: 2 }).success).toBe(false);
    expect(ajusteContagemSchema.safeParse({ ...base, diferenca: 1, custoUnitario: 2, referenciaValor: "NF 1", evidenciaValor: "NF 1 conferida" }).success).toBe(true);
    expect(ajusteContagemSchema.safeParse({ ...base, quantidadeContada: 2 }).success).toBe(true);
  });
});

describe("previaAjuste", () => {
  const loteA = { id: uid(80), produtoId: produto.id, codigo: "A", validade: new Date("2027-08-01"), lotePrincipalId: null };
  const loteB = { ...loteA, id: uid(81), codigo: "B", validade: new Date("2027-09-01") };
  const dadosLote = { produtoId: produto.id, saldoEsperado: 20, diferenca: 3, propriedadeId: 1 };
  function prepararLotes() {
    mocks.produtoFindUnique.mockResolvedValue({ ...produto, rastrearPartidas: true });
    mocks.produtoFindFirst.mockResolvedValue({ ...produto, rastrearPartidas: true });
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(20) }]);
    mocks.saldosValor.mockResolvedValue([{ id: "baseA", partidaId: loteA.id, quantidade: new Prisma.Decimal(20), valor: new Prisma.Decimal(120) }]);
  }
  it("lote inédito ou vazio exige o custo mesmo quando outro lote tem lastro, sem gravar a prévia", async () => {
    prepararLotes();
    mocks.partidaFindFirst.mockResolvedValue(null);
    const novo = { ...dadosLote, ...previaAjusteSchema.parse({ ...dadosLote, partidas: [{ validade: "2027-09-01", quantidade: 3 }] }) };
    await expect(previaAjuste(novo)).resolves.toMatchObject({ semBase: true, estimado: false, valorTotal: null });
    expect(mocks.partidaFindFirst).toHaveBeenCalledWith({ where: { produtoId: produto.id, validade: loteB.validade, lotePrincipalId: null } });
    await expect(previaAjuste({ ...novo, custoUnitario: 8 })).resolves.toMatchObject({ semBase: true, valorTotal: 24, custoUnitario: 8 });
    mocks.partidaFindFirst.mockResolvedValue(loteB);
    const vazio = { ...dadosLote, partidas: [{ partidaId: loteB.id, quantidade: 3 }] };
    await expect(previaAjuste(vazio)).resolves.toMatchObject({ semBase: true, estimado: false, valorTotal: null });
    expect(mocks.partidaCreate).not.toHaveBeenCalled();
    expect(mocks.movCreate).not.toHaveBeenCalled();
    await expect(ajustarContagem({ ...vazio, observacao: "Conferência física", custoUnitario: 8, referenciaValor: "NF 123", evidenciaValor: "Nota fiscal 123" }))
      .resolves.toMatchObject({ valorTotal: 24, custoUnitario: 8 });
    expect(mocks.movCreate).toHaveBeenCalledOnce();
  });

  it("usa apenas o valor do lote escolhido por id ou validade, inclusive na retirada", async () => {
    prepararLotes();
    mocks.partidaFindFirst.mockResolvedValue(loteA);
    mocks.saldosValor.mockResolvedValue([
      { id: "baseA", partidaId: loteA.id, quantidade: new Prisma.Decimal(10), valor: new Prisma.Decimal(60) },
      { id: "baseB", partidaId: loteB.id, quantidade: new Prisma.Decimal(10), valor: new Prisma.Decimal(90) },
    ]);
    for (const escolha of [{ partidaId: loteA.id }, { validade: "2027-08-01" }]) {
      await expect(previaAjuste({ ...dadosLote, partidas: [{ ...escolha, quantidade: 3 }] }))
        .resolves.toMatchObject({ semBase: false, estimado: false, valorTotal: 18, custoUnitario: 6 });
    }
    await expect(previaAjuste({ ...dadosLote, diferenca: -2, partidas: [{ partidaId: loteA.id, quantidade: -2 }] }))
      .resolves.toMatchObject({ estimado: false, valorTotal: -12, custoUnitario: 6 });
    expect(mocks.planoValor.mock.calls[0][1].partidas).toEqual([{ partidaId: loteA.id, quantidade: new Prisma.Decimal(2) }]);
  });

  beforeEach(() => { mocks.produtoFindFirst.mockResolvedValue({ id: uid(3), rastrearPartidas: false }); });
  it("entrada pelo custo das bases, sem gravar", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(20) }]);
    const r = await previaAjuste({ produtoId: uid(3), diferenca: 4, saldoEsperado: 20, propriedadeId: 1 });
    expect(r).toMatchObject({ saldoAnterior: 20, saldoNovo: 24, valorTotal: 24, custoUnitario: 6, semBase: false, estimado: false, saldoMudou: false, impedimento: null });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    expect(mocks.opCreate).not.toHaveBeenCalled();
  });
  it("saída usa o plano de saída (mesma regra do registro)", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(20) }]);
    const r = await previaAjuste({ produtoId: uid(3), quantidadeContada: 18, saldoEsperado: 20, propriedadeId: 1 });
    expect(mocks.planoValor).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ quantidade: new Prisma.Decimal(2), partidas: [] }));
    expect(r).toMatchObject({ diferenca: -2, valorTotal: -12 });
  });
  it("produto sem base pede valor e calcula com o custo informado", async () => {
    mocks.movFindMany.mockResolvedValue([]);
    mocks.saldosValor.mockResolvedValue([]);
    expect(await previaAjuste({ produtoId: uid(3), diferenca: 100, saldoEsperado: 0, propriedadeId: 1 })).toMatchObject({ semBase: true, valorTotal: null });
    expect(await previaAjuste({ produtoId: uid(3), diferenca: 100, saldoEsperado: 0, custoUnitario: 0.35, propriedadeId: 1 })).toMatchObject({ semBase: true, valorTotal: 35 });
  });
  it("sinaliza saldo que mudou e retirada além do saldo", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(3) }]);
    expect(await previaAjuste({ produtoId: uid(3), diferenca: -2, saldoEsperado: 4, propriedadeId: 1 })).toMatchObject({ saldoMudou: true, saldoNovo: 1 });
    expect(await previaAjuste({ produtoId: uid(3), diferenca: -5, saldoEsperado: 3, propriedadeId: 1 })).toMatchObject({ impedimento: expect.stringContaining("passa do saldo"), valorTotal: null });
  });
});

describe("registrarMovimento", () => {
  it("grava criadoPorId e audita AJUSTE_MANUAL", async () => {
    await registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: 5, observacao: "Sobrou no galpão", propriedadeId: 1, usuarioId: 7 });
    expect(mocks.opCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ criadoPorId: 7 }) }));
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ criadoPorId: 7, operacaoId: uid(50) }) });
    expect(mocks.auditCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ entidade: "Operacao", entidadeId: uid(50), acao: "AJUSTE_MANUAL", usuarioId: 7 }) });
  });
  it("ajuste positivo conserva a base residual e delega a entrada valorizada", async () => {
    await registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: 5, observacao: "Sobrou no galpão", propriedadeId: 1 });
    expect(mocks.saldosValor).toHaveBeenCalledWith(expect.anything(), uid(3), 1, new Date("2026-01-10"));
    const data = mocks.movCreate.mock.calls[0][0].data;
    expect(Number(data.custoUnitario)).toBe(6);
    expect(Number(data.valorTotal)).toBe(30);
    expect(mocks.registrarEntradaValor).toHaveBeenCalled();
  });
  it("ajuste negativo em produto por grama não infla o valor pelo custo arredondado", async () => {
    // 25.000 g por R$ 11,25: custo real 0,00045/g (exibido como 0,0005).
    mocks.planoValor.mockResolvedValue({ metodo: "FIFO_AQUISICAO_V1", parcelas: [], valorTotal: new Prisma.Decimal("4.5"), custoUnitario: new Prisma.Decimal("0.0005") });
    await registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: -10000, observacao: "Perda no galpão", propriedadeId: 1 });
    const data = mocks.movCreate.mock.calls[0][0].data;
    expect(data.valorTotal.toString()).toBe("-4.5");
  });
  it("custo informado documenta base nova quando não há valor residual", async () => {
    mocks.saldosValor.mockResolvedValue([]);
    mocks.movFindMany.mockResolvedValue([]);
    await registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: 2, custoUnitario: 4, referenciaValor: "Inventário", evidenciaValor: "Documento conferido", observacao: "Sobrou no galpão", propriedadeId: 1 });
    expect(Number(mocks.movCreate.mock.calls[0][0].data.valorTotal)).toBe(8);
    expect(mocks.movFindMany).not.toHaveBeenCalled();
    expect(mocks.movGroupBy).not.toHaveBeenCalled();
  });
  it("baixa manual (AJUSTE negativo) de produto sem estoque no sítio é recusada", async () => {
    mocks.movFindFirst.mockResolvedValue(null); // nenhuma ENTRADA/AJUSTE positivo no sítio
    await expect(registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: -2, observacao: "Perda no galpão", propriedadeId: 1 }))
      .rejects.toMatchObject({ code: "VALIDACAO", message: expect.stringContaining("não tem estoque") });
    expect(mocks.movFindFirst.mock.calls[0][0].where).toMatchObject({ produtoId: uid(3), status: "CONFIRMADO", reversaoDeId: null });
    expect(mocks.opCreate).not.toHaveBeenCalled();
    expect(mocks.movCreate).not.toHaveBeenCalled();
  });
  it("baixa manual de produto com estoque no sítio é aceita", async () => {
    await registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: -2, observacao: "Perda no galpão", propriedadeId: 1 });
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ quantidade: -2 }) });
  });
  it("AJUSTE positivo não exige estoque prévio (é ele que põe o produto no estoque)", async () => {
    mocks.movFindFirst.mockResolvedValue(null);
    await registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: 2, observacao: "Achado no galpão", propriedadeId: 1 });
    expect(mocks.movFindFirst).not.toHaveBeenCalled();
    expect(mocks.movCreate).toHaveBeenCalled();
  });
  it("sem usuário grava criadoPorId null", async () => {
    await registrarMovimento({ produtoId: uid(3), tipo: "AJUSTE", data: "2026-01-10", quantidade: 5, observacao: "Sobrou no galpão", propriedadeId: 1 });
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ criadoPorId: null }) });
  });
});

const movBase = {
  id: uid(40), seq: 40, produtoId: uid(3), tipo: "ENTRADA", origem: "AJUSTE_INVENTARIO", status: "CONFIRMADO", data: new Date("2026-01-10"),
  quantidade: new Prisma.Decimal(5), custoUnitario: new Prisma.Decimal(2), valorTotal: new Prisma.Decimal(10),
  propriedadeId: 1, operacaoId: uid(50), reversaoDeId: null, revertidoPor: null, centroCustoId: uid(11),
};

describe("estornarMovimentoTx", () => {
  it.each([{ tipo: "SAIDA", quantidade: 5 }, { tipo: "ENTRADA", quantidade: 5 }, { tipo: "AJUSTE", quantidade: -5 }])("bloqueia alteração do cadastro anterior por estorno de $tipo", async ({ tipo, quantidade }) => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo, quantidade: new Prisma.Decimal(quantidade) });
    mocks.queryRaw.mockImplementation(async (sql: TemplateStringsArray) =>
      sql.join("").includes("produto_tem_sucessor_embalagem_v1") ? [{ reclassificado: true }] : []);
    await expect(estornarMovimentoTx(tx() as never, uid(40))).rejects.toMatchObject({ code: "CONFLITO", message: expect.stringContaining("estoque reclassificado") });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    expect(mocks.movUpdate).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });
  it("impede devolver saldo por estorno de uma retirada de produto desativado", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, origem: "RETIRADA_CAIXA", tipo: "SAIDA" });
    mocks.queryRaw.mockImplementation(async (sql: TemplateStringsArray) =>
      sql.join("").includes("produto_tem_sucessor_embalagem_v1") ? [{ ativo: false, reclassificado: false }] : []);
    await expect(estornarMovimentoTx(tx() as never, uid(40), { estornoDeRetirada: true }))
      .rejects.toMatchObject({ code: "CONFLITO", message: expect.stringContaining("Reative o produto") });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    expect(mocks.movUpdate).not.toHaveBeenCalled();
  });

  it("não checa origem — estorna APLICACAO quando chamado pelo domínio dono, invertendo SAIDA em ENTRADA", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo: "SAIDA", origem: "APLICACAO", operacaoId: null });
    const r = await estornarMovimentoTx(tx() as never, uid(40), { observacao: "Estorno: operação agrícola #9 excluída" });
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ tipo: "ENTRADA", reversaoDeId: uid(40), observacao: "Estorno: operação agrícola #9 excluída", criadoPorId: null }) });
    expect(r.inverso.id).toBe(uid(100));
    expect(mocks.movUpdate).toHaveBeenCalledWith({ where: { id: uid(40) }, data: { status: "REVERTIDO" } });
  });
  it("não devolve litros de retirada de leite por estorno genérico", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo: "SAIDA", origem: "RETIRADA_LEITE", operacaoId: null });
    await expect(estornarMovimentoTx(tx() as never, uid(40))).rejects.toMatchObject({ code: "ORIGEM_AUTOMATICA" });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    expect(mocks.movUpdate).not.toHaveBeenCalled();
  });
  it("estorna retirada pelo fluxo autorizado, preservando quantidade, lote, custo, sítio e autoria", async () => {
    const quantidade = new Prisma.Decimal("0.575");
    const partidaId = uid(89);
    const retirada = {
      ...movBase, origem: "RETIRADA_CAIXA", tipo: "SAIDA", operacaoId: null, quantidade,
      alocacaoPartidaEstoques: [{ partidaId, quantidade }],
    };
    mocks.movFindFirst.mockResolvedValue(retirada);
    await expect(estornarMovimentoTx(tx() as never, uid(40))).rejects.toMatchObject({ code: "ORIGEM_AUTOMATICA" });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    await estornarMovimentoTx(tx() as never, uid(40), {
      estornoDeRetirada: true, propriedadeId: 1, usuarioId: 7, observacao: "Retirada conferida em duplicidade",
    });
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      tipo: "ENTRADA", reversaoDeId: uid(40), quantidade, custoUnitario: retirada.custoUnitario, valorTotal: retirada.valorTotal,
      propriedadeId: 1, centroCustoId: retirada.centroCustoId, criadoPorId: 7, observacao: "Retirada conferida em duplicidade",
      alocacaoPartidaEstoques: { create: [{ partidaId, quantidade }] },
    }) });
    expect(mocks.movUpdate).toHaveBeenCalledWith({ where: { id: uid(40) }, data: { status: "REVERTIDO" } });
  });
  it("exige estorno pela Nutrição para leite atribuído ao fechamento", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo: "SAIDA", origem: "NUTRICAO", metodoValorizacao: "LEITE_FIFO_V1", operacaoId: null });
    const db = { ...tx(), movimentoFornecimentoNutricionalLeite: { findUnique: vi.fn().mockResolvedValue({ id: uid(81) }) } };
    await expect(estornarMovimentoTx(db as never, uid(40))).rejects.toMatchObject({ code: "ORIGEM_AUTOMATICA" });
    expect(mocks.movCreate).not.toHaveBeenCalled();
    expect(mocks.movUpdate).not.toHaveBeenCalled();
  });
  it("bloqueia consumo reprodutivo enquanto a tentativa permanece válida", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo: "SAIDA", origem: "REPRODUCAO", operacaoId: null });
    mocks.tentativaFindFirst.mockResolvedValue({ id: uid(80) });
    await expect(estornarMovimentoTx(tx() as never, uid(40))).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.movCreate).not.toHaveBeenCalled(); expect(mocks.movUpdate).not.toHaveBeenCalled();
  });
  it("permite o domínio estornar após anular a tentativa na mesma transação", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo: "SAIDA", origem: "REPRODUCAO", operacaoId: null });
    await estornarMovimentoTx(tx() as never, uid(40));
    expect(mocks.movCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ tipo: "ENTRADA", reversaoDeId: uid(40) }) });
  });
  it("AJUSTE é invertido negando a quantidade", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo: "AJUSTE", quantidade: new Prisma.Decimal(-3), valorTotal: new Prisma.Decimal(-6) });
    await estornarMovimentoTx(tx() as never, uid(40));
    const data = mocks.movCreate.mock.calls[0][0].data;
    expect(data.tipo).toBe("AJUSTE");
    expect(Number(data.quantidade)).toBe(3);
    expect(Number(data.valorTotal)).toBe(6);
  });
  it("observação padrão do estorno cita o número sequencial do movimento, não o uuid", async () => {
    mocks.movFindFirst.mockResolvedValue({ ...movBase, tipo: "AJUSTE", quantidade: new Prisma.Decimal(-3), valorTotal: new Prisma.Decimal(-6) });
    await estornarMovimentoTx(tx() as never, uid(40));
    const data = mocks.movCreate.mock.calls[0][0].data;
    expect(data.observacao).toBe("Estorno do movimento #40");
  });
});

describe("ajustarContagem — produto sem atributo de estoque", () => {
  it("aceita qualquer produto ativo e lê o saldo no escopo do sítio (principal inclui movimento sem propriedade)", async () => {
    mocks.movFindMany.mockResolvedValue([{ tipo: "ENTRADA", quantidade: new Prisma.Decimal(10) }]);
    await ajustarContagem({ produtoId: uid(3), quantidadeContada: 8, saldoEsperado: 10, observacao: "Contagem física", propriedadeId: 1, usuarioId: 7 });
    expect(mocks.produtoFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: uid(3), ativo: true } }));
    expect(mocks.movFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { produtoId: uid(3), status: { in: ["CONFIRMADO", "REVERTIDO"] }, OR: [{ propriedadeId: 1 }, { propriedadeId: null }], data: { lte: expect.any(Date) } },
    }));
  });
});

describe("produtoTemEstoque / produtosComEstoque", () => {
  // ENTRADA ou AJUSTE positivo; o escopo do sítio vai num AND (a principal também é um OR).
  const where = (sitio: object) => ({
    status: "CONFIRMADO", reversaoDeId: null,
    AND: [{ OR: [{ tipo: "ENTRADA" }, { tipo: "AJUSTE", quantidade: { gt: 0 } }] }, sitio],
  });

  it("com entrada/ajuste confirmado no sítio → true; a consulta é um findFirst enxuto", async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: uid(10) });
    expect(await produtoTemEstoque({ movimentoEstoque: { findFirst } } as never, uid(3), 2)).toBe(true);
    expect(findFirst).toHaveBeenCalledWith({ where: { produtoId: uid(3), ...where({ propriedadeId: 2 }) }, select: { id: true } });
  });

  it("sem entrada no sítio → false", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    expect(await produtoTemEstoque({ movimentoEstoque: { findFirst } } as never, uid(3), 2)).toBe(false);
  });

  it("sítio principal também conta movimento sem propriedade; null = consolidado (qualquer sítio)", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    await produtoTemEstoque({ movimentoEstoque: { findFirst } } as never, uid(3), 1);
    expect(findFirst.mock.calls[0][0].where).toEqual({ produtoId: uid(3), ...where({ OR: [{ propriedadeId: 1 }, { propriedadeId: null }] }) });
    await produtoTemEstoque({ movimentoEstoque: { findFirst } } as never, uid(3), null);
    expect(findFirst.mock.calls[1][0].where).toEqual({ produtoId: uid(3), ...where({}) });
  });

  // Avaliador mínimo do `where` sobre linhas em memória — prova o filtro, não só a forma.
  type Linha = { estoqueUnico?: boolean; produtoId: string; tipo: string; quantidade: number; status: string; reversaoDeId: string | null; propriedadeId: number | null };
  const casa = (w: any, m: Linha): boolean => Object.entries(w).every(([k, v]: [string, any]) => {
    if (k === "AND") return v.every((x: any) => casa(x, m));
    if (k === "OR") return v.some((x: any) => casa(x, m));
    if (v && typeof v === "object" && "gt" in v) return (m as any)[k] > v.gt;
    if (v && typeof v === "object" && "in" in v) return v.in.includes((m as any)[k]);
    return (m as any)[k] === v;
  });
  const bancoCom = (linhas: Linha[]) => ({
    findFirst: vi.fn(async ({ where: w }: any) => linhas.find((m) => casa(w, m)) ?? null),
    groupBy: vi.fn(async ({ where: w }: any) => [...new Set(linhas.filter((m) => casa(w, m)).map((m) => m.produtoId))].map((produtoId) => ({ produtoId }))),
  });
  const linha = (tipo: string, quantidade: number, extra: Partial<Linha> = {}): Linha => ({ produtoId: uid(3), tipo, quantidade, status: "CONFIRMADO", reversaoDeId: null, propriedadeId: 2, ...extra });

  it("AJUSTE negativo isolado (baixa manual) NÃO faz o produto ter estoque", async () => {
    const db = bancoCom([linha("AJUSTE", -5)]);
    expect(await produtoTemEstoque({ movimentoEstoque: db } as never, uid(3), 2)).toBe(false);
    expect([...await produtosComEstoque({ movimentoEstoque: db } as never, [uid(3)], 2)]).toEqual([]);
  });

  it("AJUSTE positivo (inventário) faz o produto ter estoque", async () => {
    const db = bancoCom([linha("AJUSTE", 5)]);
    expect(await produtoTemEstoque({ movimentoEstoque: db } as never, uid(3), 2)).toBe(true);
    expect([...await produtosComEstoque({ movimentoEstoque: db } as never, [uid(3)], 2)]).toEqual([uid(3)]);
  });

  it("ENTRADA estornada, estorno e SAIDA não contam; entrada de outro sítio também não", async () => {
    const db = bancoCom([
      linha("ENTRADA", 5, { status: "REVERTIDO" }),
      linha("SAIDA", 5, { reversaoDeId: uid(1) }),
      linha("ENTRADA", 5, { reversaoDeId: uid(2) }),
      linha("SAIDA", 3),
      linha("ENTRADA", 5, { propriedadeId: 9 }),
    ]);
    expect(await produtoTemEstoque({ movimentoEstoque: db } as never, uid(3), 2)).toBe(false);
  });

  it("a entrada do outro sítio abastece o mesmo produto no modo Único", async () => {
    mocks.modoEstoque.mockResolvedValue("UNICO");
    const db = bancoCom([linha("ENTRADA", 5, { propriedadeId: 9, estoqueUnico: true })]);
    expect(await produtoTemEstoque({ movimentoEstoque: db } as never, uid(3), 2)).toBe(true);
    expect([...await produtosComEstoque({ movimentoEstoque: db } as never, [uid(3)], 2)]).toEqual([uid(3)]);
  });

  it("em lote devolve só os produtos com entrada no sítio", async () => {
    const groupBy = vi.fn().mockResolvedValue([{ produtoId: uid(4) }]);
    const r = await produtosComEstoque({ movimentoEstoque: { groupBy } } as never, [uid(3), uid(4), uid(4)], 2);
    expect([...r]).toEqual([uid(4)]);
    expect(groupBy).toHaveBeenCalledWith({ by: ["produtoId"], where: { produtoId: { in: [uid(3), uid(4)] }, ...where({ propriedadeId: 2 }) } });
    expect(await produtosComEstoque({ movimentoEstoque: { groupBy } } as never, [], 2)).toEqual(new Set());
    expect(groupBy).toHaveBeenCalledTimes(1);
  });
});

describe("listarSaldos", () => {
  const mov = (tipo: string, quantidade: string, propriedadeId: number | null = 1) => ({
    tipo, propriedadeId, _sum: { quantidade: new Prisma.Decimal(quantidade) }, _max: { data: new Date("2026-01-10") },
  });
  const produtoMl = (movimentos: ReturnType<typeof mov>[] = [], materialGenetico: { id: string } | null = null) => ({
    id: uid(3), nome: "Ivermectina", unidade: "ML", minimoEstoque: null, categoria: null, centrosCusto: [], materialGenetico, movimentos,
  });
  function prepararProdutos(produtos: Pick<ReturnType<typeof produtoMl>, "id" | "movimentos">[]) {
    mocks.produtoFindMany.mockResolvedValue(produtos.map(({ movimentos: _, ...produto }) => produto));
    mocks.movGroupBy.mockResolvedValue(produtos.flatMap(p => p.movimentos.map(m => ({ ...m, produtoId: p.id }))));
  }

  it("lista produtos ativos mesmo antes da primeira entrada, sem incluir serviços sem estoque", async () => {
    prepararProdutos([produtoMl()]);
    await listarSaldos({ propriedadeId: 2 });
    expect(mocks.produtoFindMany.mock.calls[0][0].where).toEqual({ ativo: true, OR: [
      { movimentos: { some: { propriedadeId: 2 } } }, { servico: false },
    ] });
    expect(mocks.movGroupBy.mock.calls[0][0].where).toEqual({ produtoId: { in: [uid(3)] }, data: { lte: expect.any(Date) }, status: { in: ["CONFIRMADO", "REVERTIDO"] }, propriedadeId: 2 });
  });

  it("saldo físico de um sítio selecionado usa o estoque da fazenda; histórico usa o sítio do fato", async () => {
    mocks.modoEstoque.mockResolvedValue("UNICO");
    prepararProdutos([produtoMl()]);
    mocks.movFindMany.mockResolvedValue([]);
    await listarSaldos({ propriedadeId: 2 });
    expect(mocks.movGroupBy.mock.calls[0][0].where).toEqual({ produtoId: { in: [uid(3)] }, data: { lte: expect.any(Date) }, status: { in: ["CONFIRMADO", "REVERTIDO"] }, estoqueUnico: true });
    await listarMovimentos({ propriedadeId: 2 });
    expect(mocks.movFindMany.mock.calls[0][0].where.AND).toContainEqual({ propriedadeId: 2 });
  });

  it("sítio principal inclui movimentos sem propriedade (existência e saldo)", async () => {
    prepararProdutos([produtoMl()]);
    await listarSaldos({ propriedadeId: 1 });
    const principal = { OR: [{ propriedadeId: 1 }, { propriedadeId: null }] };
    expect(mocks.produtoFindMany.mock.calls[0][0].where.OR).toContainEqual({ movimentos: { some: principal } });
    expect(mocks.movGroupBy.mock.calls[0][0].where).toEqual({ produtoId: { in: [uid(3)] }, data: { lte: expect.any(Date) }, status: { in: ["CONFIRMADO", "REVERTIDO"] }, ...principal });
  });

  it("consolidado lista produto com movimento em qualquer sítio e mantém o filtro de uso", async () => {
    prepararProdutos([]);
    await listarSaldos({ propriedadeId: null, uso: "genetico" });
    expect(mocks.produtoFindMany.mock.calls[0][0].where).toEqual({ ativo: true, movimentos: { some: {} }, usoGenetico: true });
    expect(mocks.movGroupBy).not.toHaveBeenCalled();
  });

  it.each([
    [SEM_VINCULO, { none: {} }],
    [uid(11), { some: { centroCustoId: uid(11) } }],
  ] as const)("limita os saldos ao centro %s antes de carregar movimentos, lotes e custos", async (centroCustoId, filtro) => {
    prepararProdutos([]);
    expect(await listarSaldos({ centroCustoId, propriedadeId: 1 })).toEqual([]);
    expect(mocks.produtoFindMany.mock.calls[0][0].where.centrosCusto).toEqual(filtro);
    expect(mocks.movGroupBy).not.toHaveBeenCalled();
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("agrega uma única vez por produto, sítio e tipo, preservando ajustes com sinal e soma zero", async () => {
    prepararProdutos([
      produtoMl([mov("ENTRADA", "65.1"), mov("SAIDA", "15.05"), mov("AJUSTE", "-10.05")]),
      { ...produtoMl([mov("AJUSTE", "0")]), id: uid(4) },
    ]);
    const [primeiro, zerado] = await listarSaldos({ propriedadeId: 1 });
    expect(primeiro).toMatchObject({ saldo: 40, temMovimentacao: true });
    expect(zerado).toMatchObject({ saldo: 0, temMovimentacao: true });
    expect(mocks.produtoFindMany.mock.calls[0][0].include).not.toHaveProperty("movimentos");
    expect(mocks.movFindMany).not.toHaveBeenCalled();
    expect(mocks.movGroupBy).toHaveBeenCalledOnce();
    expect(mocks.movGroupBy).toHaveBeenCalledWith(expect.objectContaining({
      by: ["produtoId", "propriedadeId", "tipo"], _sum: { quantidade: true },
      where: expect.objectContaining({ produtoId: { in: [uid(3), uid(4)] } }),
    }));
  });

  it("distingue produto em caixa sem abertura de saldo que chegou a zero, inclusive no consolidado por sítio", async () => {
    const cx = { unidade: "CX", controlePorCaixa: true, minimoEstoque: new Prisma.Decimal(2), avisoReposicao: new Prisma.Decimal(3) };
    const semAbertura = { ...produtoMl([]), ...cx };
    const zerado = { ...produtoMl([mov("ENTRADA", "2", null), mov("SAIDA", "2", 1)]), ...cx, id: uid(5) };
    prepararProdutos([semAbertura, zerado]);
    const [abertura, contado] = await listarSaldos({ propriedadeId: null });
    expect(abertura).toMatchObject({ saldo: 0, fatorCaixa: "1", controlePorCaixa: true, avisoReposicao: 3, temMovimentacao: false, abaixoMinimo: false, porSitioReposicao: [] });
    expect(contado).toMatchObject({ saldo: 0, fatorCaixa: "1", temMovimentacao: true, abaixoMinimo: true, porSitioReposicao: [{ propriedadeId: 1, saldo: 0 }] });
  });

  it("traz a embalagem de contagem resolvida como a compra usa, sem tocar no saldo", async () => {
    const soro = { ...produtoMl([mov("ENTRADA", "4"), mov("SAIDA", "0.25")]), id: uid(3), nome: "Soro", unidade: "L", apresentacao: "Frasco de 1 L", produtoCatalogo: null };
    const racao = { ...produtoMl([mov("ENTRADA", "100")]), id: uid(4), nome: "Ração", unidade: "KG", produtoCatalogo: { apresentacao: null, conteudoEmbalagem: new Prisma.Decimal(25), rotuloEmbalagem: "Saco", unidadeSugerida: "KG", servico: false } };
    const seringa = { ...produtoMl([mov("ENTRADA", "47")]), id: uid(5), nome: "Seringa", unidade: "UN", produtoCatalogo: null };
    prepararProdutos([soro, racao, seringa]);
    const linhas = await listarSaldos({ propriedadeId: 2 });
    expect(mocks.produtoFindMany.mock.calls[0][0].include.produtoCatalogo).toBeTruthy();
    expect(linhas[0]).toMatchObject({ saldo: 3.75, conteudoEmbalagem: "1", rotuloEmbalagem: "Frasco", embalagem: { conteudo: "1000", unidadeConteudo: "ML", rotulo: "Frasco", origem: "fazenda" } });
    expect(linhas[1]).toMatchObject({ saldo: 100, conteudoEmbalagem: "25", embalagem: { conteudo: "25", unidadeConteudo: "KG", rotulo: "Saco", origem: "catalogo" } });
    expect(linhas[2]).toMatchObject({ saldo: 47, conteudoEmbalagem: null, embalagem: null });
  });

  it("no consolidado por sítio a embalagem acompanha o saldo somado e o de cada sítio", async () => {
    const soro = { ...produtoMl([]), unidade: "L", apresentacao: "Frasco de 1 L", produtoCatalogo: null,
      movimentos: [mov("ENTRADA", "4", 1), mov("ENTRADA", "2", 2), mov("SAIDA", "0.5", 2)] };
    prepararProdutos([soro]);
    const [linha] = await listarSaldos({ propriedadeId: null });
    expect(linha).toMatchObject({ saldo: 5.5, conteudoEmbalagem: "1", porSitio: [{ propriedadeId: 1, saldo: 4 }, { propriedadeId: 2, saldo: 1.5 }] });
  });

  it("expõe o vínculo do produto com a identidade genética somente quando permitido", async () => {
    prepararProdutos([produtoMl([], { id: uid(8) })]);
    expect((await listarSaldos({ propriedadeId: 1 }))[0].materialGeneticoId).toBe(uid(8));
    expect((await listarSaldos({ propriedadeId: 1, materialGeneticoVisivel: false }))[0].materialGeneticoId).toBeNull();
  });

  it("valor do saldo usa a base exata (Σvalor ÷ Σquantidade), não o custo médio arredondado × saldo", async () => {
    prepararProdutos([produtoMl([mov("ENTRADA", "25000")])]);
    mocks.queryRaw.mockResolvedValue([{ produtoId: uid(3), quantidade: new Prisma.Decimal(25000), valor: new Prisma.Decimal("11.25") }]);
    const [linha] = await listarSaldos({ propriedadeId: 1 });
    expect(linha.saldo).toBe(25000);
    expect(linha.custoMedio).toBe(0.0005); // só exibição
    expect(linha.valor).toBe(11.25); // 25.995 × 11,25 ÷ 25.000 = 11,698 → 11,70 (não 13,00)
  });

  it("sem base de custo, valor desconhecido e custoMedio null", async () => {
    prepararProdutos([produtoMl([mov("AJUSTE", "10")])]);
    const [linha] = await listarSaldos({ propriedadeId: 1 });
    expect(linha).toMatchObject({ saldo: 10, custoMedio: null, valor: null });
  });
});

describe("listarMovimentos — origem para navegação", () => {
  const base = { seq: 1, produtoId: uid(3), produto: { nome: "Ureia", centrosCusto: [], materialGenetico: null }, tipo: "SAIDA", origem: "APLICACAO", status: "CONFIRMADO", reversaoDeId: null, data: new Date("2026-09-01"), quantidade: new Prisma.Decimal(2), custoUnitario: new Prisma.Decimal(3), valorTotal: new Prisma.Decimal(6), operacao: null, observacao: null, operacaoId: null, operacaoAgricola: null };

  it("liga procedimento reprodutivo e estorno ao animal no sítio histórico, sem expor pecuária a leitor financeiro", async () => {
    mocks.movFindMany.mockResolvedValue([{ ...base, id: uid(81), propriedadeId: 7, origem: "REPRODUCAO", observacao: "Tentativa IA animal 1" }, { ...base, id: uid(82), propriedadeId: 7, origem: "AJUSTE_INVENTARIO", reversaoDeId: uid(81), observacao: "Anulação IA animal 1" }]);
    mocks.tentativaFindMany.mockResolvedValue([{ id: uid(90), animalId: uid(91), movimentoEstoqueId: uid(81) }]);
    const r = await listarMovimentos({ propriedadeId: 7 });
    for (const m of r.itens) expect(m).toMatchObject({ propriedadeId: 7, vinculo: { tipo: "TENTATIVA_REPRODUTIVA", id: uid(90), animalId: uid(91) } });
    expect(mocks.tentativaFindMany).toHaveBeenCalledWith({ where: { movimentoEstoqueId: { in: [uid(81)] } }, select: { id: true, animalId: true, movimentoEstoqueId: true } });
    const oculto = await listarMovimentos({ propriedadeId: 7, vinculosVisiveis: { pecuaria: false } });
    for (const m of oculto.itens) expect(m).toMatchObject({ vinculo: null, observacao: null });
  });
  const baixaDaFazenda = { estoqueUnico: true, OR: [{ baixaManual: { isNot: null } }, { reversaoDe: { baixaManual: { isNot: null } } }] };
  const manual = { OR: [{ baixaManual: { isNot: null } }, { reversaoDe: { baixaManual: { isNot: null } } }] };

  it("consulta pelo ID preserva o movimento revertido e alcança baixas compartilhadas sem sítio", async () => {
    mocks.movFindMany.mockResolvedValue([{ ...base, id: uid(1), status: "REVERTIDO", revertidoPor: { id: uid(2) } }]);
    expect((await listarMovimentos({ movimentoId: uid(1), propriedadeId: 2 })).itens[0]).toMatchObject({ id: uid(1), status: "REVERTIDO", estorno: { id: uid(2) } });
    expect(mocks.movFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: uid(1), status: { in: ["CONFIRMADO", "REVERTIDO"] }, AND: [{ OR: [{ propriedadeId: 2 }, baixaDaFazenda] }] } }));
  });

  it("expõe o vínculo genético no movimento apenas para quem pode ver pecuária", async () => {
    mocks.movFindMany.mockResolvedValue([{ ...base, id: uid(4), produto: { ...base.produto, materialGenetico: { id: uid(8) } } }]);
    expect((await listarMovimentos()).itens[0].materialGeneticoId).toBe(uid(8));
    expect((await listarMovimentos({ vinculosVisiveis: { pecuaria: false } })).itens[0].materialGeneticoId).toBeNull();
  });

  it("usa o mesmo escopo de sítio de listarSaldos (principal inclui movimento sem propriedade)", async () => {
    mocks.movFindMany.mockResolvedValue([]);
    await listarMovimentos({ propriedadeId: 1 });
    expect(mocks.movFindMany.mock.calls[0][0].where).toEqual({ status: { in: ["CONFIRMADO", "REVERTIDO"] }, AND: [{ OR: [{ propriedadeId: 1 }, { propriedadeId: null }] }, { NOT: baixaDaFazenda }] });
    await listarMovimentos({ propriedadeId: 2, produtoId: uid(3) });
    expect(mocks.movFindMany.mock.calls[1][0].where).toEqual({ status: { in: ["CONFIRMADO", "REVERTIDO"] }, produtoId: uid(3), AND: [{ propriedadeId: 2 }, { NOT: baixaDaFazenda }] });
    await listarMovimentos({ propriedadeId: null });
    expect(mocks.movFindMany.mock.calls[2][0].where).toEqual({ status: { in: ["CONFIRMADO", "REVERTIDO"] }, AND: [{}] });
  });

  it("expõe embalagens usando o conteúdo e o rótulo gravados na operação", async () => {
    const entrada = { ...base, tipo: "ENTRADA", origem: "INVENTARIO_INICIAL", quantidade: new Prisma.Decimal(800) };
    const embalagemSnapshot = { versao: 1, conteudo: "100", unidadeEstoque: "UN", quantidadeEstoque: "800", rotulo: "Caixa" };
    mocks.movFindMany.mockResolvedValue([
      { ...entrada, id: uid(1), itemOperacao: { embalagemSnapshot } },
      { ...entrada, id: uid(2), itemOperacao: { embalagemSnapshot: null } },
      { ...entrada, id: uid(3), itemOperacao: { embalagemSnapshot: { ...embalagemSnapshot, rotulo: "Pacote" } } },
      { ...entrada, id: uid(4), quantidade: new Prisma.Decimal(400), itemOperacao: { embalagemSnapshot } },
      { ...entrada, id: uid(5), tipo: "SAIDA", reversaoDeId: uid(1), reversaoDe: { itemOperacao: { embalagemSnapshot } } },
    ]);

    const { itens } = await listarMovimentos();
    expect(itens[0]).toMatchObject({ quantidade: 800, quantidadeCaixasLancadas: 8, embalagemLancada: { quantidade: 8, rotulo: "Caixa" } });
    expect(itens[2].embalagemLancada).toEqual({ quantidade: 8, rotulo: "Pacote" });
    expect(itens[1].embalagemLancada).toBeUndefined();
    expect(itens[3].embalagemLancada).toBeUndefined();
    expect(itens[4].embalagemLancada).toEqual(itens[0].embalagemLancada);
    expect(itens[4].quantidadeCaixasLancadas).toBe(8);
    for (const movimento of itens.slice(1, 4)) expect(movimento.quantidadeCaixasLancadas).toBeUndefined();
  });

  it("devolve a quantidade em base e o rótulo congelado em uma retirada fracionada", async () => {
    mocks.movFindMany.mockResolvedValue([{
      ...base, tipo: "SAIDA", origem: "RETIRADA_CAIXA", quantidade: new Prisma.Decimal(20),
      retiradaCaixa: {
        quantidadeCaixas: null, quantidadeBase: new Prisma.Decimal(20), fatorCaixa: new Prisma.Decimal(100),
        rotuloEmbalagem: "Frasco", saldoAnterior: new Prisma.Decimal(200),
      },
    }]);
    const { itens: [movimento] } = await listarMovimentos();
    expect(movimento.retiradaCaixa).toEqual({
      quantidadeCaixas: null, quantidadeBase: "20", fatorCaixa: "100", rotuloEmbalagem: "Frasco",
      saldoAnterior: "200", saldo: "180",
    });
  });

  it("expõe operacaoId e nenhum vínculo quando o movimento nasceu de uma operação", async () => {
    mocks.movFindMany.mockResolvedValue([{ ...base, id: uid(1), tipo: "ENTRADA", origem: "COMPRA", operacaoId: uid(42), operacao: { numero: 42, parceiro: { nome: "Agro" } } }]);
    const { itens: [m] } = await listarMovimentos();
    expect(m.operacaoId).toBe(uid(42));
    expect(m.operacaoNumero).toBe(42);
    expect(m.vinculo).toBeNull();
    expect(m.fornecedor).toBe("Agro");
  });



  it("filtra por busca (produto, fornecedor e operação), origem, centro e período, e pagina no servidor", async () => {
    mocks.movFindMany.mockResolvedValue([]);
    mocks.movCount.mockResolvedValue(31);
    const r = await listarMovimentos({ propriedadeId: null, q: "OP-0011", origem: "COMPRA", centroCustoId: "sem", de: "2026-09-01", ate: "2026-09-30", pagina: 3, porPagina: 15 });
    expect(r.total).toBe(31);
    const chamada = mocks.movFindMany.mock.calls.at(-1)![0];
    expect(chamada.skip).toBe(30);
    expect(chamada.take).toBe(15);
    expect(chamada.where.origem).toBe("COMPRA");
    expect(chamada.where.AND).toEqual(expect.arrayContaining([
      { OR: [{ ...manual, centroCustoId: null }, { NOT: manual, produto: { centrosCusto: { none: {} } } }] },
      { data: { gte: new Date("2026-09-01T00:00:00.000Z"), lte: new Date("2026-09-30T23:59:59.999Z") } },
      { OR: [
        { produto: { nome: { contains: "OP-0011", mode: "insensitive" } } },
        { operacao: { parceiro: { nome: { contains: "OP-0011", mode: "insensitive" } } } },
        { operacao: { numero: 11 } },
      ] },
    ]));
    expect(mocks.movCount.mock.calls.at(-1)![0].where).toBe(chamada.where);
  });

  it("centro específico filtra pelo fato manual e conserva o filtro de produto para o histórico anterior", async () => {
    mocks.movFindMany.mockResolvedValue([]);
    await listarMovimentos({ propriedadeId: null, centroCustoId: uid(4), q: "Ração" });
    const { where } = mocks.movFindMany.mock.calls.at(-1)![0];
    expect(where.AND).toContainEqual({ OR: [{ ...manual, centroCustoId: uid(4) }, { NOT: manual, produto: { centrosCusto: { some: { centroCustoId: uid(4) } } } }] });
    expect(where.AND).toContainEqual({ OR: [
      { produto: { nome: { contains: "Ração", mode: "insensitive" } } },
      { operacao: { parceiro: { nome: { contains: "Ração", mode: "insensitive" } } } },
    ] });
  });

  it("distingue consumo interno e direto no filtro e apresenta autoria sem o sítio técnico da baixa", async () => {
    mocks.movFindMany.mockResolvedValue([{
      ...base, id: uid(1), propriedadeId: 2, origem: "CONSUMO_DIRETO", estoqueUnico: true,
      centroCustoId: uid(4), criadoPorId: 9, createdAt: new Date("2026-10-04T17:00:00Z"), observacao: "Uso interno de insumo",
      baixaManual: {
        quantidadeInformada: new Prisma.Decimal(1), unidadeInformada: "EMBALAGEM", unidadeEstoque: "KG",
        conteudoEstoque: new Prisma.Decimal(2), rotuloEmbalagem: "Saco", registradoPorNome: "Operadora",
        pessoaVinculada: "Pessoa vinculada", motivoPerda: null, centroCustoNome: "Produção", saldoApos: new Prisma.Decimal(12),
      },
    }]);
    const { itens } = await listarMovimentos({ origem: "CONSUMO_INTERNO", propriedadeId: 3, incluirBaixasDaFazenda: true });
    expect(mocks.movFindMany.mock.lastCall?.[0].where).toMatchObject({
      AND: [{ OR: [{ propriedadeId: 3 }, baixaDaFazenda] }], origem: "CONSUMO_DIRETO", baixaManual: { isNot: null },
    });
    expect(itens[0]).toMatchObject({
      origem: "CONSUMO_INTERNO", propriedadeId: null, centrosCusto: [{ id: uid(4), nome: "Produção" }],
      baixaManual: {
        tipo: "CONSUMO_INTERNO", justificativa: "Uso interno de insumo", pessoaVinculada: "Pessoa vinculada",
        centroCusto: { id: uid(4), nome: "Produção" }, registradoPor: { id: 9, nome: "Operadora" }, saldoApos: "12",
        registradoEm: "2026-10-04T17:00:00.000Z", embalagem: { conteudoEstoque: "2", rotulo: "Saco" }, modo: "UNICO",
      },
    });
    await listarMovimentos({ origem: "CONSUMO_DIRETO", propriedadeId: 3 });
    expect(mocks.movFindMany.mock.lastCall?.[0].where).toMatchObject({ origem: "CONSUMO_DIRETO", baixaManual: { is: null } });
  });
});


it("custo médio não considera completa uma base com leite remanescente pendente — contrato SQL estrutural", async () => {
  mocks.queryRaw.mockResolvedValueOnce([]);
  const custos = await obterCustosMedios({ $queryRaw: mocks.queryRaw }, [uid(3)], 7);
  expect(custos.has(uid(3))).toBe(false);
  const sql = mocks.queryRaw.mock.calls[0][0].strings.join("?");
  expect(sql).toContain('WHERE NOT EXISTS');
  expect(sql).toContain('mp."produtoId"=valor_base."produtoId"');
  expect(sql).toContain('mp."propriedadeId" =');
  expect(sql).toContain('NOT EXISTS (SELECT 1 FROM pecuaria."ApuracaoValorLeite"');
  expect(sql).toContain('mp.quantidade > COALESCE');
});

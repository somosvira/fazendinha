import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";

const m = vi.hoisted(() => ({
  transacao: vi.fn(), executar: vi.fn(), consultaRecibo: vi.fn(), propriedade: vi.fn(), produto: vi.fn(),
  periodo: vi.fn(), agrupar: vi.fn(), criarMovimento: vi.fn(), auditoria: vi.fn(),
  travar: vi.fn(), partidas: vi.fn(), planejar: vi.fn(), valorizar: vi.fn(), escopo: vi.fn(),
}));
vi.mock("../../db.js", () => ({ prisma: { $transaction: m.transacao } }));
vi.mock("./escopo.js", () => ({ filtroMovimentoEstoque: m.escopo }));
vi.mock("./valorizacao.js", () => ({ travarValorizacaoTx: m.travar, planejarSaidaTx: m.planejar, registrarSaidaValorizadaTx: m.valorizar }));
vi.mock("./partidas.js", () => ({ prepararPartidasTx: m.partidas }));

import { registrarRetiradaCaixa, retiradaCaixaSchema } from "./retiradas-caixa.js";

const D = (valor: string | number) => new Prisma.Decimal(valor);
const input = { produtoId: uid(1), propriedadeId: 3, quantidadeCaixas: 2, fatorCaixaConferido: "100", chaveIdempotencia: uid(2) };
const produto = { id: uid(1), unidade: "UN", ativo: true, controlePorCaixa: true, rastrearPartidas: false,
  conteudoEmbalagem: D(100), unidadeConteudoEmbalagem: "UN", rotuloEmbalagem: "Caixa", centrosCusto: [{ centroCustoId: uid(8) }] };
const resultado = { movimentoId: uid(3), quantidadeCaixas: 2, quantidadeEstoque: "200", saldoAnterior: "250.375", saldo: "50.375" };
const tx = {
  $executeRaw: m.executar, retiradaCaixaEstoque: { findUnique: m.consultaRecibo },
  propriedade: { findFirst: m.propriedade }, produto: { findFirst: m.produto }, periodoFinanceiro: { findUnique: m.periodo },
  movimentoEstoque: { groupBy: m.agrupar, create: m.criarMovimento }, auditoriaFinanceira: { create: m.auditoria },
};

beforeEach(() => {
  vi.resetAllMocks();
  m.transacao.mockImplementation(async fn => fn(tx));
  m.consultaRecibo.mockResolvedValue(null);
  m.propriedade.mockResolvedValue({ id: 3 });
  m.produto.mockResolvedValue(produto);
  m.escopo.mockResolvedValue({ estoqueUnico: true });
  m.periodo.mockResolvedValue(null);
  m.agrupar.mockResolvedValue([{ tipo: "ENTRADA", _sum: { quantidade: D("350.375") } }, { tipo: "SAIDA", _sum: { quantidade: D(100) } }]);
  m.partidas.mockResolvedValue([]);
  m.planejar.mockResolvedValue({ metodo: "FIFO_AQUISICAO_V1", custoUnitario: D("0.7"), valorTotal: D(140), parcelas: [] });
  m.criarMovimento.mockResolvedValue({ id: uid(3) });
});
afterEach(() => vi.useRealTimers());

describe("registrarRetiradaCaixa", () => {
  it("mantém a sobra fracionária no razão, autor, escopo compartilhado e parcelas de saída", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T01:01:00Z"));
    await expect(registrarRetiradaCaixa(input, 7)).resolves.toEqual(resultado);
    expect(m.agrupar).toHaveBeenCalledWith(expect.objectContaining({ where: { produtoId: uid(1), status: { in: ["CONFIRMADO", "REVERTIDO"] }, data: { lte: new Date("2026-12-09") }, estoqueUnico: true } }));
    expect(m.criarMovimento).toHaveBeenCalledWith({ select: { id: true }, data: expect.objectContaining({
      tipo: "SAIDA", origem: "RETIRADA_CAIXA", propriedadeId: 3, criadoPorId: 7, centroCustoId: uid(8),
      data: new Date("2026-12-09"), quantidade: D(200), valorTotal: D(140), custoUnitario: D("0.7"),
      retiradaCaixa: { create: expect.objectContaining({ chaveIdempotencia: input.chaveIdempotencia, quantidadeCaixas: 2, saldoAnterior: D("250.375"), fatorCaixa: D(100) }) },
    }) });
    expect(m.valorizar).toHaveBeenCalledWith(tx, uid(3), expect.objectContaining({ valorTotal: D(140) }));
    expect(m.auditoria).toHaveBeenCalledWith({ data: expect.objectContaining({ acao: "RETIRADA_CAIXA", entidadeId: uid(3), usuarioId: 7 }) });
  });

  it("reapresenta o recibo original e rejeita trocar dados ou autor da mesma chave", async () => {
    await registrarRetiradaCaixa(input, 7);
    const dados = m.criarMovimento.mock.calls[0][0].data.retiradaCaixa.create;
    const hashLegado = createHash("sha256").update(JSON.stringify({
      produtoId: input.produtoId, propriedadeId: input.propriedadeId, quantidadeCaixas: 2, fatorCaixa: "100", lotes: [],
    })).digest("hex");
    expect(dados.hashIntencao).toBe(hashLegado);
    m.consultaRecibo.mockResolvedValue({
      hashIntencao: hashLegado, quantidadeCaixas: 2, saldoAnterior: D("250.375"), movimentoId: uid(3),
      quantidadeBase: null, rotuloEmbalagem: null, movimento: { criadoPorId: 7, quantidade: D(200) },
    });
    await expect(registrarRetiradaCaixa({ ...input, fatorCaixaConferido: "100.000" }, 7)).resolves.toEqual(resultado);
    await expect(registrarRetiradaCaixa({ ...input, propriedadeId: 4 }, 7)).rejects.toMatchObject({ code: "CONFLITO", campo: "chaveIdempotencia" });
    await expect(registrarRetiradaCaixa(input, 8)).rejects.toMatchObject({ code: "CONFLITO", campo: "chaveIdempotencia" });
    expect(m.criarMovimento).toHaveBeenCalledTimes(1);
  });

  it("valoriza a fração e guarda fator e rótulo, com reenvio independente da configuração atual", async () => {
    m.produto.mockResolvedValueOnce({ ...produto, unidade: "ML", unidadeConteudoEmbalagem: "ML", rotuloEmbalagem: "Frasco", permiteFracionamento: true, rastrearPartidas: true });
    const partidas = [{ partidaId: uid(14), quantidade: 10.125, cienciaValidadeDesconhecida: true }];
    m.partidas.mockResolvedValue(partidas);
    const pedido = { ...input, quantidadeCaixas: undefined, quantidadeBase: "10.125", partidas };
    const recibo = {
      movimentoId: uid(3), quantidadeCaixas: null, quantidadeBase: "10.125", quantidadeEstoque: "10.125",
      saldoAnterior: "250.375", saldo: "240.25",
    };
    await expect(registrarRetiradaCaixa(pedido, 7)).resolves.toEqual(recibo);
    expect(m.partidas).toHaveBeenCalledWith(tx, expect.objectContaining({
      quantidade: D("10.125"), partidas, rastrearPartidas: true, usuarioId: 7,
    }));
    expect(m.planejar).toHaveBeenCalledWith(tx, expect.objectContaining({ quantidade: D("10.125"), partidas }));
    const dados = m.criarMovimento.mock.calls[0][0].data.retiradaCaixa.create;
    expect(dados).toMatchObject({ quantidadeCaixas: null, quantidadeBase: D("10.125"), fatorCaixa: D(100), rotuloEmbalagem: "Frasco" });
    m.consultaRecibo.mockResolvedValue({ ...dados, movimentoId: uid(3), movimento: { criadoPorId: 7, quantidade: D("10.125") } });
    await expect(registrarRetiradaCaixa({ ...pedido, quantidadeBase: "010.125" }, 7)).resolves.toEqual(recibo);
    await expect(registrarRetiradaCaixa(input, 7)).rejects.toMatchObject({ code: "CONFLITO", campo: "chaveIdempotencia" });
    expect(m.criarMovimento).toHaveBeenCalledTimes(1);
  });

  it("recusa uso da unidade base sem fracionamento ou sem saldo disponível", async () => {
    const pedido = { ...input, quantidadeCaixas: undefined, quantidadeBase: "251" };
    await expect(registrarRetiradaCaixa(pedido, 7)).rejects.toMatchObject({ code: "CONFLITO", campo: "quantidadeBase" });
    m.produto.mockResolvedValueOnce({ ...produto, permiteFracionamento: true });
    await expect(registrarRetiradaCaixa(pedido, 7)).rejects.toMatchObject({ code: "CONFLITO", campo: "quantidadeBase" });
    m.produto.mockResolvedValueOnce({ ...produto, unidade: "CX", permiteFracionamento: true });
    await expect(registrarRetiradaCaixa({ ...pedido, fatorCaixaConferido: "1" }, 7)).rejects.toMatchObject({ code: "CONFLITO", campo: "quantidadeBase" });
    expect(m.partidas).not.toHaveBeenCalled();
    expect(m.criarMovimento).not.toHaveBeenCalled();
  });

  it("aceita unidades avulsas inteiras e recusa fração de unidade no total ou por lote", async () => {
    m.produto.mockResolvedValue({ ...produto, permiteFracionamento: true, rastrearPartidas: true });
    const pedido = { ...input, quantidadeCaixas: undefined, quantidadeBase: "2" };
    await expect(registrarRetiradaCaixa({ ...pedido, quantidadeBase: "2.5" }, 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "quantidadeBase" });
    const partidas = [{ partidaId: uid(14), quantidade: 1.5 }, { partidaId: uid(15), quantidade: 0.5 }];
    await expect(registrarRetiradaCaixa({ ...pedido, partidas }, 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "partidas" });
    expect(m.criarMovimento).not.toHaveBeenCalled();
    await expect(registrarRetiradaCaixa({ ...pedido, partidas: [{ partidaId: uid(14), quantidade: 2 }] }, 7)).resolves.toMatchObject({ quantidadeBase: "2" });
  });

  it.each(["0", "-1", "199.999"])("recusa quantidade que não cabe no saldo de %s unidades", async saldo => {
    m.agrupar.mockResolvedValue([{ tipo: "AJUSTE", _sum: { quantidade: D(saldo) } }]);
    await expect(registrarRetiradaCaixa(input, 7)).rejects.toMatchObject({ code: "CONFLITO", campo: "quantidadeCaixas" });
    expect(m.criarMovimento).not.toHaveBeenCalled();
    expect(m.auditoria).not.toHaveBeenCalled();
  });

  it("recusa fator desatualizado, cadastro desabilitado e produto sem saldo inicial", async () => {
    await expect(registrarRetiradaCaixa({ ...input, fatorCaixaConferido: "50" }, 7)).rejects.toMatchObject({ campo: "fatorCaixaConferido" });
    m.produto.mockResolvedValueOnce({ ...produto, controlePorCaixa: false });
    await expect(registrarRetiradaCaixa(input, 7)).rejects.toMatchObject({ campo: "fatorCaixaConferido" });
    m.agrupar.mockResolvedValueOnce([]);
    await expect(registrarRetiradaCaixa(input, 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "produtoId" });
    expect(m.criarMovimento).not.toHaveBeenCalled();
  });

  it("valida o período e a quantidade inteira de cada lote antes das gravações", async () => {
    const partidas = [{ partidaId: uid(14), quantidade: 150 }, { partidaId: uid(15), quantidade: 50 }];
    m.periodo.mockResolvedValueOnce({ status: "FECHADO" });
    await expect(registrarRetiradaCaixa({ ...input, partidas }, 7)).rejects.toMatchObject({ code: "PERIODO_FECHADO" });
    await expect(registrarRetiradaCaixa({ ...input, partidas }, 7)).rejects.toMatchObject({ campo: "partidas" });
    expect(m.partidas).not.toHaveBeenCalled();
    expect(m.criarMovimento).not.toHaveBeenCalled();
  });

  it("só retorna o recibo depois de finalizar as garantias diferidas", async () => {
    m.executar.mockImplementation(async ([sql]: TemplateStringsArray) => {
      if (sql.startsWith("SET CONSTRAINTS")) throw new Error("Conciliação de saída inválida");
    });
    await expect(registrarRetiradaCaixa(input, 7)).rejects.toThrow("Conciliação de saída inválida");
    expect(m.auditoria).toHaveBeenCalledTimes(1);
  });
});

describe("contrato da retirada por caixa", () => {
  it.each([{ quantidadeCaixas: 0 }, { quantidadeCaixas: 1.5 }, { quantidadeCaixas: undefined }, { quantidadeBase: "1" },
    { quantidadeCaixas: undefined, quantidadeBase: "0.0001" }, { quantidadeCaixas: undefined, quantidadeBase: "0" },
    { fatorCaixaConferido: "0" }, { data: "2026-12-09" }, { custoUnitario: 1 }, { partidas: [{ partidaId: uid(9), quantidade: -1 }] }])("recusa %j", mudanca => {
    expect(retiradaCaixaSchema.safeParse({ ...input, ...mudanca }).success).toBe(false);
  });
});

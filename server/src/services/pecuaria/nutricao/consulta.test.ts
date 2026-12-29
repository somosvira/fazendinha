import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { apresentarFechamento, consumoAnimal, detalheFechamento, listarFechamentos } from "./consumo.js";
import { listarVigencias } from "./dietas.js";
import { prisma } from "../../../db.js";
import { env } from "../../../env.js";
vi.mock("../../../env.js", async original => ({
  env: { ...(await original<typeof import("../../../env.js")>()).env, NUTRICAO_MENSAL_ENABLED: false },
}));
vi.mock("../../../db.js", () => ({ prisma: { fornecimentoNutricionalLeite: { findMany: vi.fn().mockResolvedValue([]) }, $transaction: vi.fn(), fechamentoConsumo: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn() }, vigenciaDietaLote: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn() }, animal: { findFirst: vi.fn() } } }));
const d = (s: string) => new Prisma.Decimal(s);
const detalhe = { id: "fechamento", loteId: "lote", propriedadeId: 1, vigenciaId: "vigencia", inicio: new Date("2026-09-01"), fim: new Date("2026-09-10"), animalDias: 3,
  centroCustoId: "centro", confirmadoEm: new Date(), status: "CONFIRMADO" as const, motivoEstorno: null, estornadoEm: null,
  lote: { id: "lote", nome: "Recria" }, centroCusto: { nome: "Leite" }, vigencia: { dieta: { nome: "Ração", versao: 1 } },
  participacoes: ["a", "b", "c"].map((animalId) => ({ id: animalId, fechamentoId: "fechamento", animalId, dias: 1, metodoPresenca: null, animal: { brinco: animalId } })),
  itens: [{ id: "item", fechamentoId: "fechamento", grupoOfertaId: null, produtoId: "produto", quantidadePrevista: d("2"), quantidadeConfirmada: d("1"), baseQuantidade: "CONFERIDA", motivoAjuste: "Conferido", unidade: "KG", movimentoEstoqueId: "mov", modoEstoque: "BAIXA_ESTOQUE", justificativaSemBaixa: null, situacaoCusto: "CONHECIDO", produto: { nome: "Ração" }, movimentoEstoque: { id: "mov", quantidade: d("1"), valorTotal: d("0.05"), custoUnitario: d("0.05"), alocacaoPartidaEstoques: [] } }],
};
beforeEach(() => {
  vi.clearAllMocks();
  env.NUTRICAO_MENSAL_ENABLED = false;
  vi.mocked(prisma.$transaction).mockImplementation(async (fn) => {
    // O mock executa o mesmo callback de leitura sobre os delegates locais.
    return (fn as unknown as (tx: typeof prisma) => Promise<unknown>)(prisma);
  });
  vi.mocked(prisma.fechamentoConsumo.findMany).mockResolvedValue([detalhe]);
  vi.mocked(prisma.fechamentoConsumo.findFirst).mockResolvedValue(detalhe);
  vi.mocked(prisma.fechamentoConsumo.count).mockResolvedValue(121);
});

describe("consultas nutricionais", () => {
  it("filtra situação no banco antes de paginar e contar", async () => {
    await listarFechamentos("lote", 1, { pagina: 2, limite: 25 }, true, undefined, "ESTORNADO");
    expect(prisma.fechamentoConsumo.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 25, take: 25, where: { loteId: "lote", propriedadeId: 1, status: "ESTORNADO" } }));
    expect(prisma.fechamentoConsumo.count).toHaveBeenCalledWith({ where: { loteId: "lote", propriedadeId: 1, status: "ESTORNADO" } });
  });
  it("oculta valores em todos os níveis sem permissão financeira, preservando quantidade", () => {
    const resposta = apresentarFechamento(detalhe, false);
    expect(resposta.participacoes[0].id).toBe("a");
    expect(resposta.custoConhecido).toBeNull();
    expect(resposta.itens[0].movimentoEstoque?.valorTotal).toBeNull();
    expect(resposta.itens[0].movimentoEstoque?.custoUnitario).toBeNull();
    expect(resposta.participacoes.every((p) => p.custoConhecido == null && p.custoConhecidoPorDia == null && p.itens.every((i) => i.custoConhecido == null))).toBe(true);
    expect(resposta.participacoes[0].itens[0].quantidadeAtribuida).toBe("0.334");
  });
  it("não interpreta valor zero de movimento sem base como custo conhecido", () => {
    const resposta = apresentarFechamento({ ...detalhe, itens: [{ ...detalhe.itens[0], situacaoCusto: "SEM_BASE", movimentoEstoque: { ...detalhe.itens[0].movimentoEstoque, valorTotal: d("0") } }] }, true);
    expect(resposta.custoConhecido).toBeNull();
    expect(resposta.coberturaCustoCompleta).toBe(false);
    expect(resposta.participacoes[0].custoConhecido).toBeNull();
  });
  it("pagina além de cem fechamentos e aplica sítio ao detalhe e à consulta individual", async () => {
    const lista = await listarFechamentos("lote", 1, { pagina: 6, limite: 25 }, true);
    expect(lista.total).toBe(121);
    expect(prisma.fechamentoConsumo.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 125, take: 25, where: { loteId: "lote", propriedadeId: 1 } }));
    await detalheFechamento("fechamento", 2, false);
    expect(prisma.fechamentoConsumo.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "fechamento", propriedadeId: 2 } }));
    // A autorização usa o histórico no sítio; o fechamento segue filtrado pelo local do fato.
    vi.mocked(prisma.animal.findFirst).mockResolvedValue({ id: "a" } as Awaited<ReturnType<typeof prisma.animal.findFirst>>);
    const animal = await consumoAnimal("a", 1, { pagina: 1, limite: 25 }, true);
    expect(animal.itens[0].id).toBe("fechamento");
    expect(animal.itens[0].participacaoId).toBe("a");
    expect(animal.itens[0].custoConhecido).toBe("0.02");
    expect(animal.itens[0].itens[0].nome).toBe("Ração");
    expect(prisma.fechamentoConsumo.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { propriedadeId: 1, participacoes: { some: { animalId: "a" } } } }));
  });
  it("não expõe nutrição para animal fora do sítio e retorna erro recuperável no detalhe ausente", async () => {
    vi.mocked(prisma.animal.findFirst).mockResolvedValue(null);
    await expect(consumoAnimal("animal", 2, { pagina: 1, limite: 25 }, false)).rejects.toThrow(/neste sítio/);
    vi.mocked(prisma.fechamentoConsumo.findFirst).mockResolvedValue(null);
    await expect(detalheFechamento("inexistente", 1, false)).rejects.toThrow(/neste sítio/);
  });
  it("consulta dieta atual pelo intervalo semiaberto e programação pelo menor início futuro, fora da página", async () => {
    vi.mocked(prisma.vigenciaDietaLote.findMany).mockResolvedValue([]);
    vi.mocked(prisma.vigenciaDietaLote.count).mockResolvedValue(130);
    vi.mocked(prisma.vigenciaDietaLote.findFirst).mockResolvedValue(null);
    const pagina = await listarVigencias("lote", 1, { pagina: 6, limite: 25 });
    expect(pagina.total).toBe(130);
    expect(prisma.vigenciaDietaLote.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 125, take: 25 }));
    expect(prisma.vigenciaDietaLote.findFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: expect.objectContaining({ desde: { lte: expect.any(Date) }, OR: [{ ate: null }, { ate: { gt: expect.any(Date) } }] }) }));
    expect(prisma.vigenciaDietaLote.findFirst).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: expect.objectContaining({ desde: { gt: expect.any(Date) } }), orderBy: [{ desde: "asc" }, { id: "asc" }] }));
  });
  it.each(["2026-10-31", "2026-11-01", "2026-11-02"])("usa o dia da fazenda antes, no dia e depois da troca: %s", async (data) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${data}T12:00:00Z`));
    try {
      vi.mocked(prisma.vigenciaDietaLote.findMany).mockResolvedValue([]);
      vi.mocked(prisma.vigenciaDietaLote.count).mockResolvedValue(2);
      vi.mocked(prisma.vigenciaDietaLote.findFirst).mockResolvedValue(null);
      await listarVigencias("lote", 1);
      expect(prisma.vigenciaDietaLote.findFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: expect.objectContaining({ desde: { lte: new Date(data) }, OR: [{ ate: null }, { ate: { gt: new Date(data) } }] }) }));
    } finally { vi.useRealTimers(); }
  });
});

describe("consumo por animal com nutrição mensal habilitada", () => {
  // Delegates separados fazem o teste falhar se alguma parte da página for lida fora da transação.
  function prepararPagina(linhas: { id: string; origem: "LEGADO" | "DIARIO"; total: bigint }[]) {
    env.NUTRICAO_MENSAL_ENABLED = true;
    vi.mocked(prisma.animal.findFirst).mockResolvedValue({ id: "a" } as Awaited<ReturnType<typeof prisma.animal.findFirst>>);
    const leitura = {
      animal: prisma.animal,
      $queryRaw: vi.fn().mockResolvedValue(linhas),
      fechamentoConsumo: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn(), count: vi.fn() },
      consumoDiario: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn() },
      fornecimentoNutricionalLeite: { findMany: vi.fn().mockResolvedValue([]) },
    };
    vi.mocked(prisma.$transaction).mockImplementation(async fn =>
      (fn as unknown as (tx: typeof leitura) => Promise<unknown>)(leitura));
    return leitura;
  }

  it("lê 100 fechamentos em uma transação e devolve o rateio de cada um na ordem da página", async () => {
    const ids = Array.from({ length: 100 }, (_, i) => "f-" + (i + 1));
    const tx = prepararPagina(ids.map(id => ({ id, origem: "LEGADO" as const, total: 121n })));
    const fechamentos = ids.map((id, i) => ({
      ...detalhe, id,
      participacoes: detalhe.participacoes.map(p => ({ ...p, id: id + "-" + p.animalId, fechamentoId: id })),
      itens: detalhe.itens.map(item => ({
        ...item, id: "item-" + id, fechamentoId: id,
        movimentoEstoque: { ...item.movimentoEstoque, valorTotal: d(String((i + 1) * 3)) },
      })),
    }));
    tx.fechamentoConsumo.findMany.mockResolvedValue([...fechamentos].reverse());

    const resposta = await consumoAnimal("a", 1, { pagina: 1, limite: 100 }, true);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    }));
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.consumoDiario.findMany).not.toHaveBeenCalled();
    expect(tx.fechamentoConsumo.findFirst).not.toHaveBeenCalled();
    expect(prisma.fechamentoConsumo.findFirst).not.toHaveBeenCalled();
    expect(tx.fechamentoConsumo.findMany).toHaveBeenCalledTimes(1);
    expect(tx.fechamentoConsumo.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { propriedadeId: 1, participacoes: { some: { animalId: "a" } }, id: { in: ids } },
    }));
    expect(tx.fornecimentoNutricionalLeite.findMany).toHaveBeenCalledTimes(1);
    const itens = tx.fornecimentoNutricionalLeite.findMany.mock.calls[0][0].where.itemId.in;
    expect(new Set(itens)).toEqual(new Set(ids.map(id => "item-" + id)));
    expect(resposta).toMatchObject({ total: 121, pagina: 1, limite: 100, animalId: "a" });
    expect(resposta.itens).toMatchObject(ids.map((id, i) => ({
      id, participacaoId: id + "-a", custoConhecido: (i + 1).toFixed(2),
      itens: [{ nome: "Ração", quantidadeAtribuida: "0.334", custoConhecido: (i + 1).toFixed(2) }],
    })));
  });

  it("intercala dias e legados sem expor os custos e preserva as quantidades e a versão da dieta", async () => {
    const tx = prepararPagina([
      { id: "d2", origem: "DIARIO", total: 3n },
      { id: detalhe.id, origem: "LEGADO", total: 3n },
      { id: "d1", origem: "DIARIO", total: 3n },
    ]);
    tx.fechamentoConsumo.findMany.mockResolvedValue([detalhe]);
    tx.consumoDiario.findMany.mockResolvedValue(["d1", "d2"].map((id, i) => ({
      id, data: new Date(i === 0 ? "2026-08-31" : "2026-09-11"), dietaNome: "Milho v7", mesId: "mes-" + id,
      mes: { lote: detalhe.lote, propriedadeId: 1 },
      participantes: [{ id: "p-" + id, animalId: "a", animal: { brinco: "a" } }],
      itens: [{ produtoId: "milho", nome: "Milho", unidade: "KG", confirmada: d("2"), custoLiquido: d("17") }],
    })));

    const resposta = await consumoAnimal("a", 1, { pagina: 1, limite: 25 }, false);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.consumoDiario.findMany).toHaveBeenCalledTimes(1);
    expect(tx.consumoDiario.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { in: ["d2", "d1"] } }),
    }));
    expect(tx.fechamentoConsumo.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { in: [detalhe.id] } }),
    }));
    expect(resposta).toMatchObject({ total: 3, verValores: false, verReferenciasComerciais: false });
    expect(resposta.itens).toMatchObject([
      { id: "d2", origem: "DIARIO", participacaoId: "p-d2", dieta: { versao: 7 }, itens: [{ quantidadeAtribuida: "2.000" }] },
      { id: detalhe.id, participacaoId: "a", itens: [{ quantidadeAtribuida: "0.334" }] },
      { id: "d1", origem: "DIARIO", participacaoId: "p-d1", itens: [{ quantidadeAtribuida: "2.000" }] },
    ]);
    for (const item of resposta.itens) {
      expect(item.custoConhecido).toBeNull();
      expect(item.custoConhecidoPorDia).toBeNull();
      expect(item.itens[0].custoConhecido).toBeNull();
    }
  });

  it("mantém o total misto em página excedente sem buscar detalhes de dias, fechamentos ou leite", async () => {
    const tx = prepararPagina([]);
    tx.fechamentoConsumo.count.mockResolvedValue(100);
    tx.consumoDiario.count.mockResolvedValue(21);
    const resposta = await consumoAnimal("a", 1, { pagina: 3, limite: 100 }, true);
    expect(resposta).toMatchObject({ total: 121, pagina: 3, itens: [] });
    expect(tx.fechamentoConsumo.count).toHaveBeenCalledWith({ where: {
      propriedadeId: 1, participacoes: { some: { animalId: "a" } },
    } });
    expect(tx.consumoDiario.count).toHaveBeenCalledWith({ where: {
      situacao: "EFETIVADO", mes: { propriedadeId: 1 }, participantes: { some: { animalId: "a" } },
    } });
    expect(tx.fechamentoConsumo.findMany).not.toHaveBeenCalled();
    expect(tx.consumoDiario.findMany).not.toHaveBeenCalled();
    expect(tx.fornecimentoNutricionalLeite.findMany).not.toHaveBeenCalled();
  });
});

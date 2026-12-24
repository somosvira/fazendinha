import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { avisosCobertura, type Ingrediente } from "./nutricao.calc.js";
import { avisoSaldo, chaveSaldo, type SaldoAvisos } from "./saldos.calc.js";
import type { Posicao } from "./saldos.js";
import { avisosNutricao } from "./nutricao.js";

const leitura = vi.hoisted(() => ({
  vigencias: vi.fn(), saldos: vi.fn(), provisoes: vi.fn(),
}));
vi.mock("../../db.js", () => ({ prisma: { vigenciaDietaLote: { findMany: leitura.vigencias }, $queryRaw: leitura.provisoes } }));
vi.mock("../../env.js", () => ({ env: { NUTRICAO_MENSAL_ENABLED: true } }));
vi.mock("./saldos.js", () => ({ consultarPosicao: leitura.saldos }));
vi.mock("../pecuaria/leite/estoque-nutricao.js", () => ({ consultarEstoqueLeiteNutricaoTx: vi.fn() }));

const ctx = { hoje: "2026-12-24", propriedadeId: 1 };
const ingrediente = (consumo: number, propriedadeId = 1): Ingrediente => ({
  propriedadeId, lote: "Lote " + propriedadeId, nome: "Sal mineral", produtoId: "sal",
  unidade: "KG", consumo: new Prisma.Decimal(consumo),
});
const saldo = (fisico: number, propriedadeId: number | null = 1): SaldoAvisos => ({
  propriedadeId, nome: "Sal mineral", produtoId: "sal", unidade: "KG", minimo: 100, aviso: 150,
  fisico, disponivel: fisico, fator: 0, fracionavel: false, rotulo: null, comCiencia: fisico,
  semValidade: 0, vencido: 0, partidas: [],
});
const posicao = (...produtos: SaldoAvisos[]): Posicao => ({
  modo: produtos[0]?.propriedadeId === null ? "UNICO" : "POR_SITIO",
  saldos: new Map(produtos.map(p => [chaveSaldo(p.propriedadeId, p.produtoId), p])),
});

describe("cobertura atual de ingredientes", () => {
  it("exclui sete dias exatos, consumo zero e demanda exclusiva de outro sítio", () => {
    const estoque = posicao(saldo(140));
    expect(avisosCobertura(ctx, estoque, [ingrediente(20)], new Map())).toEqual([]);
    expect(avisosCobertura(ctx, estoque, [ingrediente(0)], new Map())).toEqual([]);
    expect(avisosCobertura(ctx, posicao(saldo(10, null)), [ingrediente(20, 2)], new Map())).toEqual([]);
    expect(avisosCobertura(ctx, posicao(saldo(2.1)), [ingrediente(0.1), ingrediente(0.2)], new Map())).toEqual([]);
  });
  it("soma a demanda do estoque único e só identifica os lotes do sítio escolhido", () => {
    const fisico = saldo(120, null);
    const avisos = avisosCobertura(ctx, posicao(fisico), [ingrediente(8), ingrediente(12, 2)], new Map());
    expect(avisos).toMatchObject([{
      produtoSaldo: avisoSaldo(fisico)?.produtoSaldo, propriedadeId: null,
      resumo: "120 kg · cobertura de 6 dias", data: null,
    }]);
    expect(avisos[0].detalhes).toContainEqual(["Lotes", "Lote 1"]);
    expect(JSON.stringify(avisos)).not.toContain("Lote 2");
  });
  it("separa os saldos e as provisões no consolidado por sítio", () => {
    const estoque = posicao(saldo(200), saldo(200, 2));
    const avisos = avisosCobertura({ ...ctx, propriedadeId: null }, estoque, [ingrediente(20), ingrediente(20, 2)],
      new Map([["2:sal", new Prisma.Decimal(80)]]));
    expect(avisos).toMatchObject([{ produtoSaldo: "2:sal", propriedadeId: 2, resumo: "120 kg · cobertura de 6 dias" }]);
  });
  it("prioriza as validades mais próximas e não desconta o vencido duas vezes", () => {
    const item = saldo(180);
    item.vencido = 20;
    item.disponivel = 160;
    item.partidas = [
      { id: "b", validade: new Date("2026-12-25"), saldo: 50 },
      { id: "a", validade: new Date("2026-12-24"), saldo: 30 },
      { id: "v", validade: new Date("2026-12-23"), saldo: 20 },
    ];
    const avisos = avisosCobertura(ctx, posicao(item), [ingrediente(20)], new Map());
    expect(avisos).toMatchObject([{ resumo: "120 kg · cobertura de 6 dias" }]);
    expect(avisos[0].detalhes).toContainEqual(["Perda estimada por validade", "60 kg"]);
  });
  it("distingue menos de um dia com estoque de quantidade zero", () => {
    const produtos = [ingrediente(20)];
    expect(avisosCobertura(ctx, posicao(saldo(8)), produtos, new Map())[0].resumo).toContain("menos de 1 dia");
    expect(avisosCobertura(ctx, posicao(), produtos, new Map())[0].situacao).toBe("Sem cobertura");
  });
  it("agrega as origens de leite local, evita junção com o saldo comum e respeita saldo desconhecido", () => {
    const leite = (litros: number | null) => ({
      produtoIds: ["l1", "l2"], produtosPorSitio: [{ propriedadeId: 1, produtoIds: ["l1", "l2"] }],
      saldosPorSitio: [{ propriedadeId: 1, saldo: litros, valor: null }],
    });
    const produtos = ["l1", "l2"].map(produtoId => ({ ...ingrediente(5), unidade: "L" as const, produtoId }));
    const estoque = posicao(saldo(80, null));
    expect(avisosCobertura(ctx, estoque, produtos, new Map(), leite(null))).toEqual([]);
    const avisos = avisosCobertura(ctx, estoque, produtos, new Map(), leite(50));
    expect(avisos).toMatchObject([{ titulo: "Leite elegível no sítio", resumo: "50 L · cobertura de 5 dias", propriedadeId: 1 }]);
    expect(avisos[0].produtoSaldo).toBeUndefined();
  });
});

describe("leitura da Nutrição", () => {
  it("usa dieta vigente e efetivo atual, soma provisões do estoque único e preserva o recorte dos lotes", async () => {
    leitura.saldos.mockResolvedValue(posicao(saldo(170, null)));
    leitura.vigencias.mockResolvedValue([1, 2].map(propriedadeId => ({
      lote: { nome: "Lote " + propriedadeId, propriedadeId, _count: { localizacoes: 5 } },
      dieta: { itens: [{ produtoId: "sal", unidade: "KG", quantidadeCabecaDia: new Prisma.Decimal(2),
        produto: { nome: "Sal", unidade: "KG" } }] },
    })));
    leitura.provisoes.mockResolvedValue([1, 2].map(propriedadeId => ({
      propriedadeId, produtoId: "sal", quantidade: new Prisma.Decimal(25),
    })));
    const avisos = await avisosNutricao({ ...ctx, agora: new Date(ctx.hoje), ate: "2026-12-31", verValores: false, verSalarios: false });
    expect(avisos).toMatchObject([{ resumo: "120 kg · cobertura de 6 dias", produtoSaldo: "unico:sal" }]);
    expect(avisos[0].detalhes).toContainEqual(["Lotes", "Lote 1"]);
    expect(leitura.vigencias).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        desde: { lte: new Date(ctx.hoje) }, OR: [{ ate: null }, { ate: { gt: new Date(ctx.hoje) } }],
      }),
    }));
    expect(leitura.provisoes).toHaveBeenCalledTimes(1);
  });
});

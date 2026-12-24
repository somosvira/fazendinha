import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { avisosEstoque } from "./estoque.js";
import { consultarPosicao } from "./saldos.js";
import { avisoSaldo, avisosValidade, type SaldoAvisos } from "./saldos.calc.js";
import type { ContextoAvisos } from "./tipos.js";

const banco = vi.hoisted(() => ({
  $queryRaw: vi.fn(), $transaction: vi.fn(), movimentoEstoque: { groupBy: vi.fn() },
  produto: { findMany: vi.fn() }, partidaProduto: { findMany: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: banco }));
vi.mock("../estoque/estoque.js", () => ({ statusSaldoEstoque: { in: ["CONFIRMADO", "REVERTIDO"] } }));

const contexto = (): ContextoAvisos => ({
  hoje: "2026-12-24", ate: "2026-12-31", agora: new Date("2026-12-24T10:00:00Z"),
  verValores: false, verSalarios: false, propriedadeId: null,
});
const saldo = (s: Partial<SaldoAvisos> = {}): SaldoAvisos => ({
  produtoId: "luvas", nome: "Luvas", unidade: "UN", propriedadeId: 1,
  minimo: 10, aviso: 15, disponivel: 9, fisico: 12, vencido: 3, comCiencia: 9, semValidade: 0,
  fator: 0, rotulo: null, fracionavel: false, partidas: [], ...s,
});
const grupo = (propriedadeId: number, qtd: number) => ({
  propriedadeId, produtoId: "luvas", tipo: qtd < 0 ? "SAIDA" : "ENTRADA",
  _sum: { quantidade: new Prisma.Decimal(Math.abs(qtd)) },
});

beforeEach(() => {
  vi.resetAllMocks();
  banco.$transaction.mockImplementation((fn: (tx: typeof banco) => unknown) => fn(banco));
  banco.$queryRaw.mockResolvedValue([{ modo: "POR_SITIO" }]);
  banco.produto.findMany.mockResolvedValue([{
    id: "luvas", nome: "Luvas", unidade: "UN", minimoEstoque: new Prisma.Decimal(10),
    avisoReposicao: new Prisma.Decimal(15), rastrearPartidas: false,
  }]);
});

describe("condições da reposição", () => {
  it.each([
    [-2, 0, "Saldo negativo"], [0, 0, "Sem saldo"], [12, 9, "Abaixo do mínimo"],
    [10, 10, "No mínimo"], [15, 15, "Faixa preventiva"], [16, 16, null],
  ] as const)("avalia físico %s e disponível %s", (fisico, disponivel, esperado) => {
    const aviso = avisoSaldo(saldo({ fisico, disponivel }));
    expect(aviso?.situacao ?? null).toBe(esperado);
    if (aviso) expect(aviso).toMatchObject({
      subeixo: fisico < 0 ? "Conferência" : "Reposição", data: null, produtoSaldo: "1:luvas",
    });
  });
  it("aceita faixa sem mínimo e esclarece por que o disponível difere do físico", () => {
    const aviso = avisoSaldo(saldo({ minimo: null, semValidade: 1, vencido: 2, comCiencia: 10 }));
    expect(aviso?.situacao).toBe("Faixa preventiva");
    expect(aviso?.detalhes).toContainEqual(["Saldo físico", "12 un"]);
    expect(aviso?.detalhes).toContainEqual(["Vencido", "2 un"]);
    expect(aviso?.detalhes).toContainEqual(["Validade desconhecida", "1 un"]);
    expect(aviso?.detalhes).toContainEqual(["Disponível com ciência", "10 un"]);
    expect(avisoSaldo(saldo({ minimo: null, aviso: null }))).toBeNull();
  });
  it("prioriza embalagem inteira e distingue material vencido e fracionável", () => {
    const caixa = saldo({ disponivel: 0, fator: 100, rotulo: "Caixa" });
    expect(avisoSaldo(caixa)?.situacao).toBe("Sem caixa inteira");
    expect(avisoSaldo({ ...caixa, vencido: 12 })?.situacao).toBe("Sem saldo");
    expect(avisoSaldo({ ...caixa, fracionavel: true, disponivel: 9 })?.situacao).toBe("Abaixo do mínimo");
  });
  it("ignora cadastro sem movimento e preserva sítio que zerou apesar do saldo consolidado alto", async () => {
    banco.movimentoEstoque.groupBy.mockResolvedValueOnce([]).mockResolvedValueOnce([grupo(1, 10), grupo(1, -10), grupo(2, 99)]);
    expect(await avisosEstoque(contexto())).toEqual([]);
    expect(await avisosEstoque(contexto())).toMatchObject([{ propriedadeId: 1, situacao: "Sem saldo" }]);
    expect(banco.movimentoEstoque.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ data: { lte: new Date("2026-12-24") }, status: { in: ["CONFIRMADO", "REVERTIDO"] } }),
    }));
  });
  it("faz uma leitura por contexto e um aviso por fazenda no estoque único", async () => {
    banco.$queryRaw.mockResolvedValue([{ modo: "UNICO" }]);
    banco.movimentoEstoque.groupBy.mockResolvedValue([grupo(1, 6), grupo(2, 4)]);
    const ctx = { ...contexto(), propriedadeId: 1 };
    const [avisos] = await Promise.all([avisosEstoque(ctx), consultarPosicao(ctx)]);
    expect(avisos).toMatchObject([{ propriedadeId: null, situacao: "No mínimo", produtoSaldo: "unico:luvas" }]);
    expect(banco.movimentoEstoque.groupBy).toHaveBeenCalledTimes(1);
    await consultarPosicao({ ...ctx });
    expect(banco.movimentoEstoque.groupBy).toHaveBeenCalledTimes(2);
  });
});

describe("validade das partidas", () => {
  it("consulta de uma vez as partidas vigentes e vencidas e usa o mesmo disponível na condição atual", async () => {
    banco.movimentoEstoque.groupBy.mockResolvedValue([grupo(1, 12)]);
    banco.produto.findMany.mockResolvedValue([{
      id: "luvas", nome: "Luvas", unidade: "CX", minimoEstoque: new Prisma.Decimal(10),
      rastrearPartidas: true, controlePorCaixa: true,
    }]);
    banco.$queryRaw.mockResolvedValueOnce([{ modo: "POR_SITIO" }]).mockResolvedValueOnce([
      { produtoId: "luvas", propriedadeId: 1, partidaId: "a", validade: new Date("2026-12-23"),
        saldo: new Prisma.Decimal(3), saldoValorizado: new Prisma.Decimal(3) },
      { produtoId: "luvas", propriedadeId: 1, partidaId: "b", validade: new Date("2026-12-24"),
        saldo: new Prisma.Decimal(9), saldoValorizado: new Prisma.Decimal(9) },
    ]);
    banco.partidaProduto.findMany.mockResolvedValue([{ id: "a", codigo: "A" }, { id: "b", codigo: "B" }]);
    const avisos = await avisosEstoque(contexto());
    expect(avisos).toMatchObject([
      { situacao: "Abaixo do mínimo", data: null, resumo: "9 cx disponíveis · mínimo de 10 cx" },
      { situacao: "Vencido", data: "2026-12-23", resumo: "Lote A · 3 cx" },
      { situacao: "Vence hoje", data: "2026-12-24", resumo: "Lote B · 9 cx" },
    ]);
    expect(banco.partidaProduto.findMany).toHaveBeenCalledTimes(1);
  });
  it("preserva vencidos com saldo, inclui hoje e o limite, ignora datas desconhecidas ou sem saldo", () => {
    const partidas = ["2025-03-01", "2026-12-24", "2026-12-31", "2027-01-01", null, "2026-12-25"]
      .map((v, i) => ({ id: String(i), validade: v ? new Date(v) : null, saldo: i === 5 ? 0 : 1 }));
    const codigos = new Map(partidas.map(l => [l.id, "L-" + l.id]));
    const avisos = avisosValidade(contexto(), [saldo({ partidas })], codigos);
    expect(avisos).toMatchObject([
      { situacao: "Vencido", data: "2025-03-01" }, { situacao: "Vence hoje", data: "2026-12-24" },
      { situacao: "A vencer", data: "2026-12-31", antecedencia: 7 },
    ]);
    expect(avisos.every(a => !a.produtoSaldo)).toBe(true);
    const alterada = [{ ...partidas[1], validade: new Date("2026-12-25") }];
    const novas = avisosValidade(contexto(), [saldo({ partidas: alterada }), saldo({ propriedadeId: 2, partidas: alterada })], codigos);
    expect(novas[0].chave).toBe(avisos[1].chave);
    expect(novas[1].chave).not.toBe(avisos[1].chave);
  });
});

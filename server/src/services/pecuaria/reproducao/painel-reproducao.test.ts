import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = vi.hoisted(() => {
  const lista = () => ({ findMany: vi.fn().mockResolvedValue([]) });
  return {
    animal: { ...lista(), findFirst: vi.fn().mockResolvedValue({ id: "a" }) },
    avaliacaoReprodutiva: lista(), tentativaReprodutiva: lista(), auditoriaPecuaria: lista(),
    partoAnimal: lista(), restricaoReprodutiva: lista(), gestacaoAnimal: lista(), situacaoInicialReprodutiva: lista(),
    lactacaoAnimal: lista(), regraSanitariaReprodutiva: lista(), exposicaoTouro: lista(),
    criaParto: lista(), participacaoExposicao: lista(), historicoPrevisaoParto: lista(), periodoReprodutivoAnimal: lista(),
    localizacaoAnimal: lista(), interpretacaoReprodutiva: lista(),
  };
});
vi.mock("../../../db.js", () => ({ prisma: tx }));
import { painelReproducao } from "./registros.js";

beforeEach(() => { vi.clearAllMocks(); });

describe("ficha histórica sem matriz na população residente", () => {
  it("dispensa as consultas filhas quando o sítio não tem os respectivos fatos", async () => {
    const painel = await painelReproducao(2, "a");
    expect(painel.animais).toEqual([]);
    expect(tx.animal.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "a", localizacoes: { some: { propriedadeId: 2, desde: { lte: expect.any(Date) } } } }),
    }));
    expect(tx.animal.findMany).toHaveBeenCalledTimes(1);
    for (const fonte of [tx.criaParto, tx.participacaoExposicao, tx.historicoPrevisaoParto, tx.localizacaoAnimal, tx.interpretacaoReprodutiva]) {
      expect(fonte.findMany).not.toHaveBeenCalled();
    }
  });
  it("consulta só a matriz da ficha e conserva os vínculos de cria, previsão e participação", async () => {
    const inicio = new Date("2023-04-13");
    const comum = { animalId: "a", propriedadeId: 2 };
    tx.animal.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "a" }]).mockResolvedValueOnce([{ id: "filha", brinco: "10" }]);
    tx.exposicaoTouro.findMany.mockResolvedValueOnce([{ id: "e", loteId: "l", propriedadeId: 2, inicio, fim: null }]);
    tx.localizacaoAnimal.findMany.mockResolvedValueOnce([{ ...comum, loteId: "l", desde: inicio, ate: null }]);
    tx.participacaoExposicao.findMany.mockResolvedValueOnce([{ ...comum, id: "participacao", exposicaoId: "e", inicio }]);
    tx.partoAnimal.findMany.mockResolvedValueOnce([{ ...comum, id: "p" }, { ...comum, id: "outro" }]);
    tx.criaParto.findMany.mockResolvedValueOnce([{ partoId: "p", animalId: "filha" }]);
    tx.gestacaoAnimal.findMany.mockResolvedValueOnce([{ ...comum, id: "g" }]);
    tx.historicoPrevisaoParto.findMany.mockResolvedValueOnce([{ id: "h", gestacaoId: "g" }]);
    const painel = await painelReproducao(2, "a");
    expect(tx.localizacaoAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ ...comum, loteId: { in: ["l"] } }),
    }));
    expect(painel.partos).toMatchObject([{ crias: [{ animal: { brinco: "10" } }] }, { crias: [] }]);
    expect(painel.exposicoes[0].participantes).toMatchObject([{ id: "participacao", animalId: "a" }]);
    expect(painel.gestacoes[0].historicoPrevisao).toMatchObject([{ id: "h" }]);
  });
});

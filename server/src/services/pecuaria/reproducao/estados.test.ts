import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { obterContextosAnimaisNaDataTx } from "./contexto-animal.js";
import { obterEstadosComContextoTx, obterEstadosReprodutivosTx } from "./estados.js";

const dia = (d: string) => new Date(d + "T00:00:00Z");
const corte = dia("2026-03-15");
const parto = dia("2026-02-01");
const confirmacao = dia("2026-03-12");
const tentativa = dia("2026-02-12");
const valido = { propriedadeId: 1, status: "VALIDO" };
const inicio = dia("2024-01-01");
const ler = (...linhas: unknown[]) => ({ findMany: vi.fn().mockResolvedValue(linhas) });
const leitor = () => ({
  animal: ler(...["a", "b"].map(id => ({ id, dataEntrada: inicio, partosAntesDaEntrada: 0 }))),
  partoAnimal: ler({ ...valido, id: "p", animalId: "a", data: parto, tipo: "NORMAL", incluidoSaldoAnterior: false, retencaoPlacenta: false }),
  lactacaoAnimal: ler(
    { id: "l", animalId: "a", propriedadeId: 1, inicio: parto, encerradaEm: null, partoId: "p", origem: "PARTO_AUTOMATICO" },
    { id: "anterior", animalId: "b", propriedadeId: 1, inicio, encerradaEm: corte, partoId: null, origem: "HISTORICO_IMPORTADO" },
  ),
  localizacaoAnimal: ler({ id: "local", animalId: "a", propriedadeId: 2, loteId: null, desde: confirmacao, ate: null }),
  tentativaReprodutiva: ler({ ...valido, id: "t", animalId: "a", data: tentativa, criadoEm: tentativa, tipo: "TE", ciclo: 2, ordem: 1, idadeEmbriaoDias: 7 }),
  gestacaoAnimal: ler({ ...valido, id: "g", animalId: "a", confirmadaEm: confirmacao, tentativaId: "t", encerradaEm: null,
    previsaoParto: dia("2026-11-10"), HistoricoPrevisaoParto: [{ criadoEm: dia("2026-04-01"), previsaoAnterior: dia("2026-11-08") }] }),
  avaliacaoReprodutiva: ler({ id: "av", animalId: "a", data: confirmacao, gestacaoId: "g", resultado: "POSITIVO", status: "VALIDO", sexoFetal: null }),
  restricaoReprodutiva: ler({ id: "r", animalId: "b" }),
  situacaoInicialReprodutiva: ler({ id: "i", animalId: "b", data: inicio, criadoEm: inicio, situacao: "VAZIA", status: "VALIDO" }),
});

describe("estado e contexto reprodutivo da ficha e da visita", () => {
  it("lê uma vez cada fonte e mantém ciclos, sítios e valores na data de referência separados", async () => {
    const fonte = leitor();
    const tx = fonte as unknown as Prisma.TransactionClient;
    const { estados, temporais } = await obterEstadosComContextoTx(tx, ["a", "b", "a"], corte);
    for (const modelo of Object.values(fonte)) expect(modelo.findMany).toHaveBeenCalledTimes(1);
    expect(fonte.tentativaReprodutiva.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { animalId: { in: ["a", "b"] }, data: { lte: corte }, status: "VALIDO" },
      select: expect.objectContaining({ propriedadeId: true, idadeEmbriaoDias: true }),
    }));
    expect(temporais).toEqual(await obterContextosAnimaisNaDataTx(tx, ["a", "b"], corte));
    expect(estados).toEqual(await obterEstadosReprodutivosTx(tx, ["a", "b"], corte));
    expect(temporais.get("a")).toMatchObject({
      situacaoReprodutiva: "GESTANTE", situacaoProdutiva: "LACTANTE", del: 42, idadeGestacionalDias: 38,
      localizacaoNaData: { propriedadeId: 2 }, ultimaTentativa: { propriedadeId: 1 },
    });
    const a = estados.get("a");
    expect(a).toMatchObject({ situacao: "GESTANTE", restricoes: [], partos: 1, tentativasCiclo: 1,
      gestacao: { previsaoParto: dia("2026-11-08"), temTentativaVinculada: true } });
    for (const fato of [a?.gestacao, a?.ultimoParto, a?.ultimaTentativa]) expect(fato).not.toHaveProperty("propriedadeId");
    expect(a?.ultimaTentativa).not.toHaveProperty("idadeEmbriaoDias");
    expect(a?.avaliacoes[0]).not.toHaveProperty("status");
    expect(temporais.get("b")).toMatchObject({ situacaoReprodutiva: "VAZIA", situacaoProdutiva: "SECA", del: null });
    expect(estados.get("b")).toMatchObject({ situacao: "VAZIA", gestacao: null, restricoes: [{ id: "r" }] });
  });
  it("não carrega produção na revisão de uma gestação e exclui seus diagnósticos", async () => {
    const fonte = leitor();
    await obterEstadosReprodutivosTx(fonte as unknown as Prisma.TransactionClient, ["a"], corte, "g");
    expect(fonte.gestacaoAnimal.findMany.mock.calls[0][0].where.id).toEqual({ not: "g" });
    expect(fonte.avaliacaoReprodutiva.findMany.mock.calls[0][0].where.OR).toEqual([{ gestacaoId: null }, { gestacaoId: { not: "g" } }]);
    expect(fonte.lactacaoAnimal.findMany).not.toHaveBeenCalled();
    expect(fonte.localizacaoAnimal.findMany).not.toHaveBeenCalled();
  });
  it("pula todas as consultas quando não há matrizes no recorte", async () => {
    const fonte = leitor();
    const tx = fonte as unknown as Prisma.TransactionClient;
    expect(await obterEstadosComContextoTx(tx, [], corte)).toEqual({ estados: new Map(), temporais: new Map() });
    expect(await obterEstadosReprodutivosTx(tx, [], corte)).toEqual(new Map());
    for (const modelo of Object.values(fonte)) expect(modelo.findMany).not.toHaveBeenCalled();
  });
});

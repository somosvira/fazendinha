import { describe, expect, it } from "vitest";
import { dividirIgualmente, percentualEmUnidades, ratear, ratearParcelasAcumulado, RateioError, somaCotas, UM_INTEIRO, type CotaRateio } from "./rateio";

const cotas = (...percentuais: string[]): CotaRateio[] => percentuais.map((percentual, i) => ({ percentual, propria: i === 0 }));
const iguais = (n: number) => cotas(...dividirIgualmente(n));
const soma = (valores: number[]) => valores.reduce((s, v) => s + v, 0);

describe("percentualEmUnidades", () => {
  it("lê vírgula ou ponto com até 10 casas", () => {
    expect(percentualEmUnidades("33,3333")).toBe(333_333_000_000n);
    expect(percentualEmUnidades("100")).toBe(UM_INTEIRO);
    expect(percentualEmUnidades("0.0000000001")).toBe(1n);
  });

  it("recusa texto, negativo e mais de 10 casas", () => {
    expect(() => percentualEmUnidades("abc")).toThrow(RateioError);
    expect(() => percentualEmUnidades("-5")).toThrow(RateioError);
    expect(() => percentualEmUnidades("1,00000000001")).toThrow(RateioError);
  });
});

describe("somaCotas", () => {
  it("3 × 33,3333 não fecha 100%", () => {
    expect(somaCotas(cotas("33,3333", "33,3333", "33,3333"))).not.toBe(UM_INTEIRO);
  });

  it("dividirIgualmente fecha 100% exato e põe a sobra na primeira", () => {
    const partes = dividirIgualmente(3);
    expect(partes).toEqual(["33.3333333334", "33.3333333333", "33.3333333333"]);
    expect(somaCotas(cotas(...partes))).toBe(UM_INTEIRO);
  });
});

describe("ratear", () => {
  it("distribui o centavo que sobra pelo maior resto, nossa cota primeiro no empate", () => {
    expect(ratear(100_000_000, cotas("33,3333333333", "33,3333333333", "33,3333333334"))).toEqual([33_333_333, 33_333_333, 33_333_334]);
    expect(ratear(100, iguais(3))).toEqual([34, 33, 33]);
  });

  it("40/30/20/10 sobre R$ 10.000,00", () => {
    expect(ratear(1_000_000, cotas("40", "30", "20", "10"))).toEqual([400_000, 300_000, 200_000, 100_000]);
  });

  it("parcela de 1 centavo vai para uma única cota", () => {
    expect(soma(ratear(1, iguais(3)))).toBe(1);
  });
});

describe("ratearParcelasAcumulado", () => {
  const nota = [4_800_000, ...Array(30).fill(3_200_000)]; // comissão 5% + 30 × R$ 32.000,00

  it("cada parcela fecha com a nota e cada sócio fica com R$ 336.000,00", () => {
    const matriz = ratearParcelasAcumulado(nota, iguais(3));
    matriz.forEach((linha, i) => expect(soma(linha)).toBe(nota[i]));
    const totais = [0, 1, 2].map((c) => soma(matriz.map((linha) => linha[c])));
    expect(totais).toEqual([33_600_000, 33_600_000, 33_600_000]);
  });

  it("a nossa coluna alterna entre R$ 10.666,67 e R$ 10.666,66", () => {
    const nossa = ratearParcelasAcumulado(nota, iguais(3)).map((linha) => linha[0]);
    expect(nossa[0]).toBe(1_600_000);
    expect(nossa[1]).toBe(1_066_667);
    expect(nossa).toContain(1_066_666);
    expect(nossa.every((v) => v >= 0)).toBe(true);
  });

  it("recusa cotas que não fecham 100%", () => {
    expect(() => ratearParcelasAcumulado(nota, cotas("40", "30", "20"))).toThrow(RateioError);
  });
});

import { fecharSoma } from "./rateio";
describe("fecharSoma (arredondamento da tela)", () => {
  it("diferença de até 0,0001% vai para a cota indicada e a soma fecha exata", () => {
    const r = fecharSoma(["33.3333333334", "40", "26,6667"], 2);
    expect(r.fecha).toBe(true);
    expect(r.valores).toEqual(["33.3333333334", "40", "26.6666666666"]);
  });
  it("diferença maior não é escondida", () => {
    const r = fecharSoma(["33.3333333334", "40", "16,6667"], 2);
    expect(r.fecha).toBe(false);
    expect(r.valores[2]).toBe("16,6667");
  });
  it("já fechada fica como está", () => {
    expect(fecharSoma(["50", "50"], 1)).toEqual({ fecha: true, valores: ["50", "50"] });
  });
});

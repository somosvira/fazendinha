import { describe, expect, it } from "vitest";
import { calcularPrevisaoParto } from "./previsao-parto.calc.js";

describe("previsão de parto", () => {
  const ia = { id: "ia", tipo: "IA" as const, data: new Date("2026-03-01") };
  const te = { id: "te", tipo: "TE" as const, data: new Date("2026-03-08") };

  it("usa a data da IA e registra a duração aplicada", () => {
    expect(calcularPrevisaoParto({ tentativa: ia, duracaoGestacaoDias: 280, idadeEmbriaoReferenciaDias: 8 })).toEqual({
      previsaoParto: new Date("2026-12-09"),
      previsaoPartoOrigem: "CALCULADA",
      previsaoPartoTentativaId: ia.id,
      previsaoPartoDataBase: ia.data,
      previsaoPartoDuracaoDias: 283,
      previsaoPartoIdadeEmbriaoDias: null,
      previsaoPartoFonteIdadeEmbriao: null,
    });
  });

  it("usa a referência do sítio na ausência de idade documentada na TE", () => {
    expect(calcularPrevisaoParto({ tentativa: te })).toMatchObject({
      previsaoParto: new Date("2026-12-09"),
      previsaoPartoIdadeEmbriaoDias: 7,
      previsaoPartoFonteIdadeEmbriao: "SITIO",
    });
    expect(calcularPrevisaoParto({
      tentativa: te, duracaoGestacaoDias: 280, idadeEmbriaoReferenciaDias: 8,
    })).toMatchObject({
      previsaoParto: new Date("2026-12-05"),
      previsaoPartoDuracaoDias: 280,
      previsaoPartoIdadeEmbriaoDias: 8,
      previsaoPartoFonteIdadeEmbriao: "SITIO",
    });
  });

  it("usa a idade documentada na transferência, inclusive D0", () => {
    expect(calcularPrevisaoParto({ tentativa: { ...te, idadeEmbriaoDias: 8 } })).toMatchObject({
      previsaoParto: new Date("2026-12-08"),
      previsaoPartoIdadeEmbriaoDias: 8,
      previsaoPartoFonteIdadeEmbriao: "DOCUMENTADA",
    });
    expect(calcularPrevisaoParto({ tentativa: { ...te, idadeEmbriaoDias: 0 } })).toMatchObject({
      previsaoParto: new Date("2026-12-16"),
      previsaoPartoIdadeEmbriaoDias: 0,
      previsaoPartoFonteIdadeEmbriao: "DOCUMENTADA",
    });
  });

  it("atravessa fevereiro bissexto por dias de calendário", () => {
    expect(calcularPrevisaoParto({
      tentativa: { ...te, data: new Date("2028-02-28") }, duracaoGestacaoDias: 3, idadeEmbriaoReferenciaDias: 1,
    }).previsaoParto).toEqual(new Date("2028-03-01"));
  });

  it("rejeita parâmetros ou idade documentada incompatíveis", () => {
    expect(() => calcularPrevisaoParto({ tentativa: te, duracaoGestacaoDias: 7 })).toThrow(RangeError);
    expect(() => calcularPrevisaoParto({ tentativa: te, duracaoGestacaoDias: 283.5 })).toThrow(RangeError);
    expect(() => calcularPrevisaoParto({ tentativa: te, idadeEmbriaoReferenciaDias: -1 })).toThrow(RangeError);
    expect(() => calcularPrevisaoParto({ tentativa: { ...te, idadeEmbriaoDias: 283 } })).toThrow(RangeError);
    expect(() => calcularPrevisaoParto({ tentativa: { ...ia, idadeEmbriaoDias: 8 } })).toThrow(RangeError);
  });
});

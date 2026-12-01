import { describe, expect, it } from "vitest";
import { cotasHerdadas, situacaoPrenhez } from "./heranca.calc.js";

const origem = [
  { propria: true, parceiroId: null, percentual: "33.3333333333" },
  { propria: false, parceiroId: "joao", percentual: "33.3333333333" },
  { propria: false, parceiroId: "serra", percentual: "33.3333333334" },
];

describe("cotasHerdadas", () => {
  it("herdar copia os sócios e percentuais da origem, na ordem", () => {
    expect(cotasHerdadas(origem, { modo: "HERDAR" })).toEqual([
      { propria: true, percentual: "33.3333333333" },
      { parceiroId: "joao", percentual: "33.3333333333" },
      { parceiroId: "serra", percentual: "33.3333333334" },
    ]);
  });

  it("só nós: nenhum condomínio", () => {
    expect(cotasHerdadas(origem, { modo: "NOS" })).toBeNull();
  });

  it("origem só nossa: herdar também não cria condomínio", () => {
    expect(cotasHerdadas([{ propria: true, parceiroId: null, percentual: "100" }], { modo: "HERDAR" })).toBeNull();
    expect(cotasHerdadas(null, { modo: "HERDAR" })).toBeNull();
  });

  it("ajustar aceita novos percentuais que somam 100% e exige motivo", () => {
    const cotas = [{ propria: true as const, percentual: "0.0000000001" }, { parceiroId: "joao", percentual: "99.9999999999" }];
    expect(() => cotasHerdadas(origem, { modo: "AJUSTAR", cotas })).toThrow("Explique o motivo do ajuste");
    expect(cotasHerdadas(origem, { modo: "AJUSTAR", cotas, motivo: "Acordo: cria do João" })).toEqual(cotas);
  });

  it("ajuste que não soma 100% é recusado", () => {
    expect(() => cotasHerdadas(origem, { modo: "AJUSTAR", cotas: [{ propria: true, percentual: "50" }, { parceiroId: "joao", percentual: "40" }], motivo: "Acordo entre sócios" }))
      .toThrow("Os percentuais dos sócios precisam somar 100%");
  });

  it("ajuste que deixa só a nossa cota vira só nós", () => {
    expect(cotasHerdadas(origem, { modo: "AJUSTAR", cotas: [{ propria: true, percentual: "100" }], motivo: "Acordo entre sócios" })).toBeNull();
  });
});

describe("situacaoPrenhez", () => {
  it("passou da previsão além da tolerância: atrasada", () => {
    expect(situacaoPrenhez("2026-11-14", "2026-12-01")).toEqual({ atrasada: true, diasAtraso: 17, diasParaParto: -17 });
  });
  it("dentro da tolerância não é atrasada", () => {
    expect(situacaoPrenhez("2026-11-20", "2026-12-01").atrasada).toBe(false);
  });
  it("no futuro conta os dias até o parto", () => {
    expect(situacaoPrenhez("2027-06-12", "2026-12-01")).toEqual({ atrasada: false, diasAtraso: 0, diasParaParto: 193 });
  });
  it("sem previsão", () => {
    expect(situacaoPrenhez(null, "2026-12-01")).toEqual({ atrasada: false, diasAtraso: 0, diasParaParto: null });
  });
});

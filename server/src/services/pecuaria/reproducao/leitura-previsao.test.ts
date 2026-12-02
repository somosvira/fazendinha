import { describe, expect, it } from "vitest";
import { previsaoNaData } from "./leitura-previsao.js";

describe("previsão vigente na data efetiva do fato", () => {
  const inicial = new Date("2026-12-09");
  const revisada = new Date("2026-12-12");
  const historico = [
    { criadoEm: new Date("2026-11-02T01:00:00Z"), previsaoAnterior: inicial },
    { criadoEm: new Date("2026-11-03T03:00:00Z"), previsaoAnterior: revisada },
  ];
  it("considera o dia de São Paulo e preserva uma revisão para pendente", () => {
    const gestacao = { previsaoParto: null, HistoricoPrevisaoParto: historico };
    expect(previsaoNaData(gestacao, "2026-10-31")).toEqual(inicial);
    expect(previsaoNaData(gestacao, "2026-11-01")).toEqual(revisada);
    expect(previsaoNaData(gestacao, "2026-11-03")).toBeNull();
  });
  it.each([null, inicial])("preserva a previsão legada sem revisões", previsaoParto => {
    expect(previsaoNaData({ previsaoParto, HistoricoPrevisaoParto: [] }, "2026-11-01")).toEqual(previsaoParto);
  });
});

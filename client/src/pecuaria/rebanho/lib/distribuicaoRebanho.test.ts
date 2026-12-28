import { describe, expect, it } from "vitest";
import { percentualRebanho } from "./distribuicaoRebanho";

describe("gráficos do rebanho", () => {
  it("formata participação sobre o total e protege total zero", () => {
    expect(percentualRebanho(5, 16)).toBe("31,3%");
    expect(percentualRebanho(0, 0)).toBe("0%");
  });
});

import { describe, expect, it } from "vitest";
import type { MovimentoDTO } from "./api";
import { custoLancado } from "./historicoProduto";

describe("denominador do custo na movimentação", () => {
  const compra = { quantidade: 500, custoUnitario: 0.38, valorTotal: 190, embalagemLancada: { quantidade: 5, rotulo: "frasco" } } as MovimentoDTO;
  it("usa o total efetivo com desconto e a embalagem histórica, inclusive na reversão", () => {
    expect(custoLancado(compra, "mL")).toMatch(/38,00\/frasco/);
    expect(custoLancado({ ...compra, valorTotal: -190 }, "mL")).toEqual(custoLancado(compra, "mL"));
  });
  it("usa o valor atribuído ao lote e a quantidade filtrada na base", () => {
    const lote = { ...compra, embalagemLancada: undefined, valorTotal: -2, quantidade: 1, custoUnitario: 5 };
    expect(custoLancado(lote, "un", true)).toMatch(/2,00\/un/);
  });
  it("preserva precisão e usa a base quando não há valor atribuível ao lote", () => {
    expect(custoLancado({ ...compra, valorTotal: null, custoUnitario: 0.0015 }, "mL", true)).toMatch(/0,0015\/mL/);
    expect(custoLancado({ ...compra, custoUnitario: null }, "mL")).toBe("—");
  });
});

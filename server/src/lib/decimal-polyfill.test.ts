import { describe, expect, it } from "vitest";
// Decimal do Worker (decimal.js-light) e do Node (decimal.js completo).
import { Decimal as DecimalWorker } from "@prisma/client/runtime/wasm-compiler-edge";
import { Decimal as DecimalNode } from "@prisma/client/runtime/library";
import { completarDecimal } from "./decimal-polyfill.js";
import { custoEstoqueRepresentavel, quantidadeEstoqueRepresentavel, valorEstoqueRepresentavel } from "../services/estoque/validacoes.js";

type Qualquer = Record<string, (...args: unknown[]) => { toString(): string } | boolean>;

// Lido antes de completar: confirma que o Decimal do Worker chega sem esses métodos.
const ausentesNoWorker = ["isFinite", "floor", "divToInt"].filter(m => typeof (DecimalWorker.prototype as unknown as Qualquer)[m] !== "function");

describe("completarDecimal", () => {
  it("o Decimal do Worker não tem isFinite, floor e divToInt sem o polyfill", () => {
    expect(ausentesNoWorker).toEqual(["isFinite", "floor", "divToInt"]);
  });

  completarDecimal(DecimalWorker as never);
  const valores = ["0", "1", "-1", "2.5", "-2.5", "3.4999", "-3.5001", "999999999.999", "-0.001", "12345678.9"];

  it.each(valores)("floor/ceil/round/trunc de %s batem com o decimal.js do Node", (v) => {
    const w = new DecimalWorker(v) as unknown as Qualquer, n = new DecimalNode(v) as unknown as Qualquer;
    for (const m of ["floor", "ceil", "round", "trunc", "truncated"]) expect(String(w[m]()), `${m}(${v})`).toBe(String(n[m]()));
    for (const m of ["isFinite", "isNaN", "isInt", "isNeg"]) expect(w[m](), `${m}(${v})`).toBe(n[m]());
  });

  it("divToInt e toDP batem com o decimal.js do Node", () => {
    for (const [a, b] of [["1000", "3"], ["-1000", "3"], ["123456789012", "7"], ["5", "2"]]) {
      expect(String((new DecimalWorker(a) as unknown as Qualquer).divToInt(b))).toBe(String((new DecimalNode(a) as unknown as Qualquer).divToInt(b)));
    }
    expect(String((new DecimalWorker("1.23456") as unknown as Qualquer).toDP(2))).toBe("1.23");
  });

  it("as validações do estoque funcionam com o Decimal do Worker", () => {
    const d = (v: string) => new DecimalWorker(v) as never;
    expect(quantidadeEstoqueRepresentavel(d("50"))).toBe(true);
    expect(quantidadeEstoqueRepresentavel(d("0.0001"))).toBe(false);
    expect(valorEstoqueRepresentavel(d("10.50"))).toBe(true);
    expect(custoEstoqueRepresentavel(d("1.12345"))).toBe(false);
  });

  it("vale também para valores da classe base, que é o que o banco devolve", () => {
    const Base = Object.getPrototypeOf(DecimalWorker) as new (v: string) => Qualquer;
    expect(Base).not.toBe(Object.getPrototypeOf(Function));
    const lido = new Base("12.5");
    expect(lido.isFinite()).toBe(true);
    expect(String(lido.floor())).toBe("12");
    expect(quantidadeEstoqueRepresentavel(lido as never)).toBe(true);
  });

  it("tem Decimal.min, max e sum como o decimal.js do Node", () => {
    const W = DecimalWorker as unknown as Qualquer, N = DecimalNode as unknown as Qualquer;
    for (const args of [["3", "1.5", "-2"], ["0.001", 0, "7"], [new DecimalWorker("4"), "4.0001"]]) {
      for (const m of ["min", "max", "sum"]) expect(String(W[m](...args)), `${m}`).toBe(String(N[m](...args.map(String))));
    }
    expect((W.max("1", "2") as unknown as Qualquer).isFinite()).toBe(true);
  });

  it("não sobrescreve métodos que já existem", () => {
    const antes = (DecimalNode.prototype as unknown as Qualquer).floor;
    completarDecimal(DecimalNode as never);
    expect((DecimalNode.prototype as unknown as Qualquer).floor).toBe(antes);
  });
});

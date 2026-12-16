// Completa o `Prisma.Decimal` do Cloudflare Worker.
//
// No Worker o Wrangler resolve `@prisma/client` pelo runtime
// `wasm-compiler-edge`, cujo Decimal é o decimal.js-light. Ele não tem
// `isFinite`, `isNaN`, `floor`, `ceil`, `round`, `trunc`, `divToInt` e alguns
// apelidos que o decimal.js do Node tem. Os testes rodam no Node e passam;
// no Worker a primeira chamada estoura `valor.isFinite is not a function`
// (ex.: GET /api/estoque/saldos com qualquer produto que tenha embalagem).
//
// O decimal.js-light recusa Infinity e NaN já no construtor, então todo valor
// existente é finito: `isFinite()` → true e `isNaN()` → false são exatos.
// Arredondamentos usam `toDecimalPlaces(0, modo)`, que existe nos dois.
//
// `Prisma.Decimal` no Worker é uma subclasse do Decimal do decimal.js-light, e
// os valores lidos do banco são instâncias da classe base. Por isso os métodos
// vão para o protótipo mais baixo da cadeia (o da classe base), que as duas
// classes herdam.
import { Prisma } from "@prisma/client";

type ModoArredondamento = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
type DecimalLight = {
  toDecimalPlaces(casas: number, modo?: ModoArredondamento): DecimalLight;
  div(valor: unknown): DecimalLight;
  plus(valor: unknown): DecimalLight;
  gt(valor: unknown): boolean;
  lt(valor: unknown): boolean;
  isInteger(): boolean;
  isNegative(): boolean;
};
type ConstrutorDecimal = { new (valor: unknown): DecimalLight; prototype: object; rounding?: number };

const ROUND_DOWN = 1, ROUND_CEIL = 2, ROUND_FLOOR = 3;

export function completarDecimal(Decimal: ConstrutorDecimal) {
  // Sobe até o último protótipo antes de Object.prototype: a classe base.
  let proto = Decimal.prototype as Record<string, unknown>;
  for (let acima = Object.getPrototypeOf(proto); acima && acima !== Object.prototype; acima = Object.getPrototypeOf(acima)) proto = acima;
  const definir = (nome: string, fn: (this: DecimalLight, ...args: never[]) => unknown) => {
    if (typeof proto[nome] !== "function") Object.defineProperty(proto, nome, { value: fn, writable: true, configurable: true });
  };
  definir("isFinite", function () { return true; });
  definir("isNaN", function () { return false; });
  definir("floor", function () { return this.toDecimalPlaces(0, ROUND_FLOOR); });
  definir("ceil", function () { return this.toDecimalPlaces(0, ROUND_CEIL); });
  definir("trunc", function () { return this.toDecimalPlaces(0, ROUND_DOWN); });
  definir("truncated", function () { return this.toDecimalPlaces(0, ROUND_DOWN); });
  definir("round", function () { return this.toDecimalPlaces(0, (Decimal.rounding ?? 4) as ModoArredondamento); });
  definir("divToInt", function (this: DecimalLight, divisor: never) { return this.div(divisor).toDecimalPlaces(0, ROUND_DOWN); });
  definir("isInt", function () { return this.isInteger(); });
  definir("isNeg", function () { return this.isNegative(); });
  // Estáticos: o código usa Decimal.min e Decimal.max, que o light não tem.
  const estatico = (nome: string, fn: (...valores: unknown[]) => DecimalLight) => {
    if (typeof (Decimal as unknown as Record<string, unknown>)[nome] !== "function") Object.defineProperty(Decimal, nome, { value: fn, writable: true, configurable: true });
  };
  const todos = (valores: unknown[]) => valores.map(v => new Decimal(v));
  estatico("max", (...valores) => todos(valores).reduce((a, b) => (b.gt(a) ? b : a)));
  estatico("min", (...valores) => todos(valores).reduce((a, b) => (b.lt(a) ? b : a)));
  estatico("sum", (...valores) => todos(valores).reduce((a, b) => a.plus(b)));
  definir("toDP", function (this: DecimalLight, casas: number, modo?: ModoArredondamento) { return this.toDecimalPlaces(casas, modo); });
}

completarDecimal(Prisma.Decimal as unknown as ConstrutorDecimal);

import { expect, it } from "vitest";
import { campos } from "./busca-contrato";
import { estadoInicial, exigeBaixa, lerCampo } from "./BuscaAnimaisEditor";

it("aceita meses inteiros de 0 a 600, mantém o zero ao reabrir e rejeita intervalos invertidos", () => {
  const idade = campos.find(c => c.chave === "age")!;
  const faixa = { op: "range", a: "0", b: "600" } as const;
  const filtro = lerCampo(idade, faixa);
  expect(filtro).toEqual({ op: "range", a: 0, b: 600 });
  expect(estadoInicial(idade, filtro!)).toEqual(faixa);
  for (const a of ["-1", "1.5", "601", "abc"]) expect(lerCampo(idade, { op: "min", a, b: "" })).toBeNull();
  expect(lerCampo(idade, { op: "range", a: "20", b: "10" })).toBeNull();
});

it("distingue recorte por baixa da ausência de informação e recusa datas invertidas", () => {
  const data = campos.find(c => c.chave === "exitDate")!;
  expect(lerCampo(data, { op: "range", a: "2026-11-03", b: "2026-11-01" })).toBeNull();
  expect(exigeBaixa("exitDate", { op: "has" })).toBe(true);
  expect(exigeBaixa("exitDate", { op: "none" })).toBe(false);
  expect(exigeBaixa("exit", ["Venda"])).toBe(true);
  expect(exigeBaixa("exit", ["Sem informação"])).toBe(false);
});

it("mantém os zeros dos brincos e aplica o limite da lista com vírgula, espaço e nova linha", () => {
  const brinco = campos.find(c => c.chave === "id")!;
  const a = "0012,0035;0101\n" + Array.from({ length: 497 }, (_, i) => "DEV-" + i).join(" ");
  expect(lerCampo(brinco, { op: "list", a, b: "" })).toEqual({ op: "list", a });
  expect(lerCampo(brinco, { op: "list", a: a + " outro", b: "" })).toBeNull();
});

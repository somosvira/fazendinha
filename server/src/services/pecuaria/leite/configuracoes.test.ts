import { it, expect } from "vitest";
import { configuracaoOrdenhaSchema } from "./schemas.js";
import { ORDENHAS_INICIAIS } from "./producao.calc.js";

const configuracao = {
  chave: "50425b2c-d3b1-4418-b793-e5fd00921ee1", propriedadeId: 2, vigenteDesde: "2026-10-01",
  ordenhas: ORDENHAS_INICIAIS.map(o => ({ ...o })),
};
it("admite mudar o tamanho da amostra sem mudar o intervalo entre aferições", () => {
  expect(configuracaoOrdenhaSchema.parse({ ...configuracao, referenciaIndividualQuantidade: 3 })).toMatchObject({
    referenciaIndividualQuantidade: 3, intervaloIndividualQuantidade: 1, intervaloIndividualUnidade: "MESES",
  });
  expect(configuracaoOrdenhaSchema.parse(configuracao).referenciaIndividualQuantidade).toBeUndefined();
});
it.each([0, 1.5, 366])("rejeita quantidade de aferições inválida (%s)", referenciaIndividualQuantidade => {
  expect(configuracaoOrdenhaSchema.safeParse({ ...configuracao, referenciaIndividualQuantidade }).success).toBe(false);
});

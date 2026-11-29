import { describe, expect, it } from "vitest";
import { buscarInstituicoes, OUTRA_INSTITUICAO } from "./InstituicaoFinanceira";
import instituicoes from "./dados/instituicoes.json";

describe("catálogo de instituições", () => {
  it("mantém ISPBs únicos com oito dígitos e contempla código ausente", () => {
    expect(instituicoes.length).toBeGreaterThan(400);
    expect(new Set(instituicoes.map(i => i.ispb)).size).toBe(instituicoes.length);
    expect(instituicoes.every(i => /^\d{8}$/.test(i.ispb))).toBe(true);
    expect(instituicoes.some(i => i.codigo === null)).toBe(true);
  });
  it("busca por nome, código e ISPB e oferece entrada manual", async () => {
    for (const busca of ["sicredi", "748", "01181521"]) {
      const resultado = await buscarInstituicoes({ busca });
      expect(resultado.itens.some(i => i.id === "01181521")).toBe(true);
      expect(resultado.itens.some(i => i.id === OUTRA_INSTITUICAO)).toBe(true);
    }
    expect((await buscarInstituicoes({ busca: "sem correspondência" })).itens.map(i => i.id)).toEqual([OUTRA_INSTITUICAO]);
  });
});

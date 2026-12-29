import { describe, expect, it } from "vitest";
import { buscarInstituicoes } from "./lib/buscarInstituicoes";
import instituicoes from "./dados/instituicoes.json";

describe("catálogo de instituições", () => {
  it("mantém ISPBs únicos com oito dígitos e contempla código ausente", () => {
    expect(instituicoes.length).toBeGreaterThan(400);
    expect(new Set(instituicoes.map(i => i.ispb)).size).toBe(instituicoes.length);
    expect(instituicoes.every(i => /^\d{8}$/.test(i.ispb))).toBe(true);
    expect(instituicoes.some(i => i.codigo === null)).toBe(true);
  });
  it("busca por nome, código e ISPB e prioriza o código exato", () => {
    for (const busca of ["sicredi", "748", "01181521"]) {
      expect(buscarInstituicoes(busca).some(i => i.ispb === "01181521")).toBe(true);
    }
    expect(buscarInstituicoes("070")[0]?.codigo).toBe("070");
    expect(buscarInstituicoes("sem correspondência")).toEqual([]);
  });
});

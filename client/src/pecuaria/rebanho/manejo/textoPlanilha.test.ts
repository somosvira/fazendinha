import { describe, expect, it } from "vitest";
import { copiarPlanilha, lerPlanilha } from "./textoPlanilha";

describe("lerPlanilha", () => {
  it.each(["\n", "\r\n"])("preserva células vazias e ignora uma quebra final (%j)", quebra => {
    expect(lerPlanilha(`\tA\t${quebra}B\t\tC${quebra}${quebra}`)).toEqual([
      ["", "A", ""], ["B", "", "C"], [""],
    ]);
    expect(lerPlanilha(`A\tB${quebra}`)).toEqual([["A", "B"]]);
    expect(lerPlanilha(`A\t${quebra}`)).toEqual([["A", ""]]);
  });

  it("lê abas, quebras de linha e aspas duplas que fazem parte do conteúdo", () => {
    const texto = '"Via\t1"\t"Linha 1\r\nLinha 2"\r\n"Disse ""sim"""\t""';
    expect(lerPlanilha(texto)).toEqual([["Via\t1", "Linha 1\r\nLinha 2"], ['Disse "sim"', ""]]);
    expect(lerPlanilha('"Linha 1\nLinha 2"\tDepois')).toEqual([["Linha 1\nLinha 2", "Depois"]]);
    expect(lerPlanilha('texto "literal"')).toEqual([['texto "literal"']]);
  });

  it("mantém números, fórmulas e espaços como texto", () => {
    expect(lerPlanilha("02\t1,25\t=1+1\t  +42  ")).toEqual([["02", "1,25", "=1+1", "  +42  "]]);
    expect(lerPlanilha("")).toEqual([[""]]);
  });
});

describe("copiarPlanilha", () => {
  it("copia uma célula livre ou uma seleção com seus separadores", () => {
    expect(copiarPlanilha([["1,25"]])).toBe("1,25");
    expect(copiarPlanilha([[""]])).toBe("");
    expect(copiarPlanilha([["A", ""], ["", "B"]])).toBe("A\t\n\tB");
  });

  it("escapa somente quando necessário e permite ler de volta o mesmo conteúdo", () => {
    const matriz = [['Disse "sim"', "Abas\taqui", "Linha 1\nLinha 2"], ["02", "1,25", "=1+1"], ["", "", ""]];
    expect(copiarPlanilha(matriz)).toBe('"Disse ""sim"""\t"Abas\taqui"\t"Linha 1\nLinha 2"\n02\t1,25\t=1+1\n\t\t');
    expect(lerPlanilha(copiarPlanilha(matriz))).toEqual(matriz);
  });

  it("preserva uma seleção vertical que termina em célula vazia", () => {
    const matriz = [["12"], [""], [""]];
    expect(lerPlanilha(copiarPlanilha(matriz))).toEqual(matriz);
  });
});

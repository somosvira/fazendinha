import { describe, expect, it } from "vitest";
import { embalagemDoItem, equivalenciaEmbalagem, type EmbalagemItem } from "./embalagem";

const frasco1L: EmbalagemItem = { conteudoEstoque: "1", unidadeEstoque: "L", conteudo: "1000", unidadeConteudo: "ML", rotulo: "Frasco" };

describe("equivalenciaEmbalagem", () => {
  it("embalagens inteiras viram equivalência em embalagens", () => {
    expect(equivalenciaEmbalagem(4, { ...frasco1L, conteudo: "1", unidadeConteudo: "L" })).toBe("equivalente a 4 frascos de 1 L");
  });

  it("com sobra, mostra a embalagem de referência", () => {
    expect(equivalenciaEmbalagem("3.75", { ...frasco1L, conteudo: "1", unidadeConteudo: "L" })).toBe("frasco de 1 L");
  });

  it("apresentação interpretada em mL volta para L quando é exata", () => {
    expect(equivalenciaEmbalagem(4, frasco1L)).toBe("equivalente a 4 frascos de 1 L");
    expect(equivalenciaEmbalagem(3, { conteudoEstoque: "1.5", unidadeEstoque: "L", conteudo: "1500", unidadeConteudo: "ML", rotulo: "Galão" })).toBe("equivalente a 2 galões de 1.500 mL");
    expect(equivalenciaEmbalagem(50, { conteudoEstoque: "25", unidadeEstoque: "KG", conteudo: "25000", unidadeConteudo: "G", rotulo: "Saco" })).toBe("equivalente a 2 sacos de 25 kg");
  });

  it("estoque em mL com frasco de 500 mL", () => {
    expect(equivalenciaEmbalagem(1500, { conteudoEstoque: "500", unidadeEstoque: "ML", conteudo: "500", unidadeConteudo: "ML", rotulo: "Frasco" }))
      .toBe("equivalente a 3 frascos de 500 mL");
    expect(equivalenciaEmbalagem(1, { conteudoEstoque: "500", unidadeEstoque: "ML", conteudo: "500", unidadeConteudo: "ML", rotulo: "Frasco" }))
      .toBe("frasco de 500 mL");
  });

  it("sacos em kg e gramas", () => {
    expect(equivalenciaEmbalagem(100, { conteudoEstoque: "25", unidadeEstoque: "KG", conteudo: "25", unidadeConteudo: "KG", rotulo: "Saco" }))
      .toBe("equivalente a 4 sacos de 25 kg");
    expect(equivalenciaEmbalagem(1, { conteudoEstoque: "1", unidadeEstoque: "KG", conteudo: "1", unidadeConteudo: "KG", rotulo: "Saco" }))
      .toBe("equivalente a 1 saco de 1 kg");
    expect(equivalenciaEmbalagem(250, { conteudoEstoque: "500", unidadeEstoque: "G", conteudo: "500", unidadeConteudo: "G", rotulo: "Pacote" }))
      .toBe("pacote de 500 g");
  });

  it("rótulo desconhecido usa embalagem", () => {
    expect(equivalenciaEmbalagem(2, { ...frasco1L, conteudo: "1", unidadeConteudo: "L", rotulo: null })).toBe("equivalente a 2 embalagens de 1 L");
  });

  it("peças, doses, saldo zero ou negativo e sem embalagem não têm equivalência", () => {
    expect(equivalenciaEmbalagem(47, { conteudoEstoque: "1", unidadeEstoque: "UN", conteudo: "1", unidadeConteudo: "UN", rotulo: "Caixa" })).toBeNull();
    expect(equivalenciaEmbalagem(50, { conteudoEstoque: "10", unidadeEstoque: "DOSE", conteudo: "10", unidadeConteudo: "DOSE", rotulo: "Frasco" })).toBeNull();
    expect(equivalenciaEmbalagem(0, frasco1L)).toBeNull();
    expect(equivalenciaEmbalagem(-2, frasco1L)).toBeNull();
    expect(equivalenciaEmbalagem(4, undefined)).toBeNull();
  });

  it("usa a embalagem resolvida que o servidor manda no produto", () => {
    const item = embalagemDoItem({ conteudoEmbalagem: "1", rotuloEmbalagem: "Frasco", embalagem: { conteudo: "1", unidadeConteudo: "L", rotulo: "Frasco" } }, "L");
    expect(equivalenciaEmbalagem(4, item)).toBe("equivalente a 4 frascos de 1 L");
    expect(embalagemDoItem({ conteudoEmbalagem: null }, "L")).toBeUndefined();
  });
});

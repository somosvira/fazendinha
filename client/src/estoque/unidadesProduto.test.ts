import { describe, expect, it } from "vitest";
import { custoMedioPrincipal, equivalenciaProduto, fatorEmbalagem, nomeEmbalagem, quantidadeBaseDeEmbalagens, quantidadePrincipal, usaEmbalagemPrincipal } from "./unidadesProduto";

const frasco = {
  unidade: "ML",
  unidadePrincipal: "EMBALAGEM",
  conteudoEmbalagem: "100",
  embalagem: { conteudo: "100", unidadeConteudo: "ML", rotulo: "Frasco" },
} as const;

describe("unidades de produto", () => {
  it("mostra o custo da embalagem pelo valor físico e preserva unidade base e valores ocultos", () => {
    const lote = { ...frasco, fatorCaixa: "1000", saldo: "2000", valor: "25.96", saldoDisponivel: 1000, custoMedio: "0.013" };
    expect(custoMedioPrincipal(lote)).toBeCloseTo(12.98, 8);
    expect(custoMedioPrincipal({ ...lote, unidadePrincipal: "BASE" })).toBe(0.013);
    expect(custoMedioPrincipal({ ...lote, custoMedio: null })).toBeNull();
    expect(custoMedioPrincipal({ ...lote, custoMedio: "0", valor: "0" })).toBe(0);
  });

  it("decompõe a quantidade em embalagens inteiras e saldo físico", () => {
    expect(quantidadePrincipal(frasco, "475")).toBe("4 frascos + 75 mL");
    expect(quantidadePrincipal(frasco, 75)).toBe("75 mL");
    expect(quantidadePrincipal(frasco, 100)).toBe("1 frasco");
    expect(quantidadePrincipal(frasco, 0)).toBe("0 frascos");
    expect(equivalenciaProduto(frasco, 475)).toBe("475 mL");
    expect(equivalenciaProduto(frasco, 75)).toBeNull();
  });

  it("mantém o sinal e conserva até três casas após separar o resto", () => {
    expect(quantidadePrincipal(frasco, "-475.125")).toBe("-4 frascos - 75,125 mL");
    expect(quantidadePrincipal(frasco, -100)).toBe("-1 frasco");
    expect(quantidadePrincipal(frasco, -75)).toBe("-75 mL");
    expect(equivalenciaProduto(frasco, "-475.125")).toBe("-475,125 mL");
    expect(quantidadePrincipal({ unidade: "KG", controlePorCaixa: true, fatorCaixa: "0.1" }, 0.3)).toBe("3 caixas");
  });

  it("converte o resto menor que litro para mililitros, conservando o total cadastrado", () => {
    const emLitros = { ...frasco, unidade: "L", conteudoEmbalagem: null } as const;
    expect(fatorEmbalagem(emLitros)).toBe(0.1);
    expect(quantidadePrincipal(emLitros, 0.475)).toBe("4 frascos + 75 mL");
    expect(equivalenciaProduto(emLitros, 0.475)).toBe("0,475 L");
  });

  it("usa a base principal explícita mesmo quando permite retirada por embalagem", () => {
    const produto = { ...frasco, unidadePrincipal: "BASE", controlePorCaixa: true } as const;
    expect(usaEmbalagemPrincipal(produto)).toBe(false);
    expect(quantidadePrincipal(produto, 475)).toBe("475 mL");
    expect(equivalenciaProduto(produto, 475)).toBe("4 frascos + 75 mL");
  });

  it("preserva caixas legadas, sacos nativos e a denominação sem conteúdo", () => {
    const luvas = { unidade: "UN", controlePorCaixa: true, fatorCaixa: "100", unidadePrincipal: null } as const;
    expect(usaEmbalagemPrincipal(luvas)).toBe(true);
    expect(quantidadePrincipal(luvas, 240)).toBe("2 caixas + 40 un");
    expect(quantidadePrincipal({ unidade: "CX" }, -1)).toBe("-1 caixa");
    expect(quantidadePrincipal({ unidade: "SC" }, 2)).toBe("2 sacos");
    expect(quantidadePrincipal({ unidade: "UN", unidadeContagem: "Frasco" }, 3)).toBe("3 frascos");
    expect(equivalenciaProduto({ unidade: "UN", unidadeContagem: "Frasco" }, 3)).toBeNull();
    expect(nomeEmbalagem({ unidade: "UN", unidadeContagem: "Cartela" }, 2)).toBe("cartelas");
  });

  it("usa a unidade física quando não há conversão válida", () => {
    const produto = { unidade: "DOSE", unidadePrincipal: "EMBALAGEM", fatorCaixa: "0" } as const;
    expect(fatorEmbalagem(produto)).toBe(0);
    expect(usaEmbalagemPrincipal(produto)).toBe(false);
    expect(quantidadePrincipal(produto, 1.125)).toBe("1,125 doses");
    expect(equivalenciaProduto(produto, 1.125)).toBeNull();
  });

  it("converte embalagens inteiras para a quantidade de entrada ou transferência", () => {
    const produto = { unidade: "L", fatorCaixa: "0.125" } as const;
    expect(quantidadeBaseDeEmbalagens(produto, "3")).toBe(0.375);
    expect(quantidadeBaseDeEmbalagens(produto, "0")).toBe(0);
    expect(quantidadeBaseDeEmbalagens(produto, "")).toBeNull();
    expect(quantidadeBaseDeEmbalagens(produto, "1.5")).toBeNull();
  });
});

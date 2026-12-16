import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { controleEmbalagemDTO, interpretarEmbalagem, quantidadeDaEmbalagem, resolverEmbalagemProduto, resolverEmbalagemRetirada } from "./embalagem.js";

describe("conteúdo das embalagens", () => {
  it("converte apresentação completa para unidade de consumo", () => {
    expect(interpretarEmbalagem("Frasco 100 ml")).toMatchObject({ unidade: "ML", conteudo: new Prisma.Decimal(100) });
    expect(interpretarEmbalagem("Balde 1,5 kg")?.conteudo.toString()).toBe("1500");
    expect(interpretarEmbalagem("Frasco 5 doses")?.unidade).toBe("DOSE");
  });
  it("deixa concentrações, kits e apresentações incompletas para conferência", () => {
    for (const texto of [null, "100 mg/ml", "Frasco 100 ml + diluente 10 ml", "Caixa 10 frascos", "Frasco 0 ml", "Frasco 1.000 mL"])
      expect(interpretarEmbalagem(texto)).toBeNull();
  });
  it.each([
    ["Embalagem 2 kg", "G", "2000"], ["Seringa 3 g", "G", "3"], ["Bombona 20 l", "ML", "20000"],
    ["Lata 2 kg", "G", "2000"], ["Tubo 500 ml", "ML", "500"], ["Cartucho 150 g", "G", "150"],
    ["Injetor 10 ml", "ML", "10"], ["Fr.50 ml", "ML", "50"], ["Fr, 2,5 l", "ML", "2500"],
    ["Envelope 10 g", "G", "10"], ["Fr. 10 mililitros", "ML", "10"], ["Barrica 10 quilogramas", "G", "10000"],
  ])("reconhece a apresentação completa %s", (texto, unidade, conteudo) => {
    expect(interpretarEmbalagem(texto)).toMatchObject({ unidade, conteudo: new Prisma.Decimal(conteudo) });
  });
  it("converte quantidade de compra e protege precisão", () => {
    expect(quantidadeDaEmbalagem(new Prisma.Decimal(2), 100).toString()).toBe("200");
    expect(() => quantidadeDaEmbalagem(new Prisma.Decimal("0.5"), 100)).toThrow("inteira");
    expect(() => quantidadeDaEmbalagem(new Prisma.Decimal(999999999), 100)).toThrow("precisão");
  });
  it.each([
    ["ML", "Frasco de 500 ml", "500"],
    ["G", "Sachê 500 g", "500"],
    ["L", "Frasco 500 ml", "0.5"],
    ["KG", "Saco 500 g", "0.5"],
  ] as const)("resolve apresentação da fazenda na unidade de estoque %s", (unidade, apresentacao, fator) => {
    expect(resolverEmbalagemProduto({ unidade, apresentacao })).toMatchObject({
      origem: "fazenda", unidadeEstoque: unidade, conteudoEstoque: new Prisma.Decimal(fator),
    });
  });
  it("permite conteúdo estruturado próprio sem depender do catálogo e prioriza a apresentação própria", () => {
    const produtoCatalogo = { unidadeSugerida: "ML" as const, conteudoEmbalagem: new Prisma.Decimal(500), rotuloEmbalagem: "Frasco" };
    expect(resolverEmbalagemProduto({
      unidade: "ML", conteudoEmbalagem: new Prisma.Decimal(1.25), unidadeConteudoEmbalagem: "L", rotuloEmbalagem: "Bombona", produtoCatalogo,
    })).toMatchObject({ conteudoEstoque: new Prisma.Decimal(1250), unidade: "L", rotulo: "Bombona", origem: "fazenda" });
    expect(resolverEmbalagemProduto({ unidade: "ML", apresentacao: "Frasco 100 mL + diluente 10 mL", produtoCatalogo })).toBeNull();
    expect(resolverEmbalagemProduto({ unidade: "ML", produtoCatalogo })).toMatchObject({ conteudoEstoque: new Prisma.Decimal(500), origem: "catalogo" });
  });
  it.each([
    ["G", "Frasco 500 mL"],
    ["ML", "Sachê 500 g"],
    ["UN", "Frasco 500 mL"],
    ["L", "Ampola 0,1 mL"],
  ] as const)("recusa unidade incompatível ou conversão sem precisão para %s e %s", (unidade, apresentacao) => {
    expect(resolverEmbalagemProduto({ unidade, apresentacao })).toBeNull();
  });
});

describe("embalagem para retirada", () => {
  it("usa conteúdo estruturado do catálogo, em unidade compatível e com rótulo próprio", () => {
    expect(resolverEmbalagemRetirada({
      unidade: "L",
      produtoCatalogo: { unidadeSugerida: "ML", conteudoEmbalagem: new Prisma.Decimal(500), rotuloEmbalagem: "Frasco" },
    })).toEqual({ fator: new Prisma.Decimal("0.5"), rotulo: "Frasco", somenteEmbalagem: false });
  });
  it("exige conteúdo estruturado e compatível para estabelecer o fator", () => {
    expect(resolverEmbalagemRetirada({ unidade: "ML", apresentacao: "Frasco 500 ml" })).toBeNull();
    expect(resolverEmbalagemRetirada({
      unidade: "UN", conteudoEmbalagem: new Prisma.Decimal(500), unidadeConteudoEmbalagem: "ML", rotuloEmbalagem: "Frasco",
    })).toBeNull();
  });
  it.each([["CX", "Caixa"], ["SC", "Saco"]] as const)("reconhece %s como contagem nativa e respeita a unidade principal legada", (unidade, rotulo) => {
    expect(resolverEmbalagemRetirada({ unidade })).toEqual({ fator: new Prisma.Decimal(1), rotulo, somenteEmbalagem: true });
    expect(controleEmbalagemDTO({ unidade, controlePorCaixa: true }).unidadePrincipal).toBe("EMBALAGEM");
    expect(controleEmbalagemDTO({ unidade }).unidadePrincipal).toBe("BASE");
  });
});

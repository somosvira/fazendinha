import { describe, expect, it } from "vitest";
import { Dna, Hand, Milk, Package, PillBottle, ShoppingBag, Syringe, TestTube, Wheat } from "lucide-react";
import { iconeDaEmbalagem, iconeDoProduto } from "./iconeProduto";

describe("ícone específico do item", () => {
  it("a embalagem cadastrada decide primeiro", () => {
    expect(iconeDaEmbalagem("Frasco")).toBe(Milk);
    expect(iconeDaEmbalagem("Fr.")).toBe(Milk);
    expect(iconeDaEmbalagem("Saco")).toBe(ShoppingBag);
    expect(iconeDaEmbalagem("Sachê")).toBe(Package);
    expect(iconeDaEmbalagem("Ampola")).toBe(TestTube);
    expect(iconeDaEmbalagem("Bujão")).toBeDefined();
    expect(iconeDaEmbalagem(null)).toBeUndefined();
    expect(iconeDoProduto({ nome: "Ração inicial", embalagem: { rotulo: "Saco" } })).toBe(ShoppingBag);
    expect(iconeDoProduto({ nome: "Soro fisiológico", rotuloEmbalagem: "Frasco" })).toBe(Milk);
  });

  it("sem embalagem, o nome indica o item", () => {
    expect(iconeDoProduto({ nome: "Seringas demonstrativas" })).toBe(Syringe);
    expect(iconeDoProduto({ nome: "Agulhas 40x12" })).toBe(Syringe);
    expect(iconeDoProduto({ nome: "Luvas de procedimento" })).toBe(Hand);
    expect(iconeDoProduto({ nome: "Sêmen sintético" })).toBe(Dna);
    expect(iconeDoProduto({ nome: "Milho moído" })).toBe(Wheat);
    expect(iconeDoProduto({ nome: "Soro glicosado" })).toBe(Milk);
  });

  it("sem pista no nome, usa o uso do produto e por fim a caixa genérica", () => {
    expect(iconeDoProduto({ nome: "Produto X", usoSanitario: true })).toBe(PillBottle);
    expect(iconeDoProduto({ nome: "Produto Y", usoNutricional: true })).toBe(Wheat);
    expect(iconeDoProduto({ nome: "Produto Z" })).toBe(Package);
  });
});

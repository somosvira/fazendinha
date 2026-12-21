import { describe, expect, it } from "vitest";
import type { ColunaTabela } from "../../financeiro/financeiro-ui";
import { aplicarColunas, chavesEscolhiveis, chavesVisiveis, type CatalogoColunas } from "./aplicarColunas";

const catalogo: CatalogoColunas = {
  tabela: "rebanho.animais", nome: "Rebanho › Animais", fixa: "brinco",
  padrao: ["brinco", "categoria", "sitio", "lote"],
  automaticasInicio: ["selecionar"], automaticasFim: ["acoes"],
  grupos: {},
};
const col = (chave: string): ColunaTabela<unknown> => ({ chave, titulo: chave, celula: () => chave });
const chaves = (colunas: ColunaTabela<unknown>[]) => colunas.map(c => c.chave);

describe("chavesVisiveis", () => {
  it("sem configuração usa o padrão filtrado pelo que existe", () => {
    expect(chavesVisiveis(catalogo, ["brinco", "categoria", "lote", "idade"], null)).toEqual(["brinco", "categoria", "lote"]);
  });
  it("usa a ordem salva", () => {
    expect(chavesVisiveis(catalogo, ["brinco", "categoria", "lote", "idade"], ["lote", "brinco", "idade"])).toEqual(["lote", "brinco", "idade"]);
  });
  it("ignora chave desconhecida", () => {
    expect(chavesVisiveis(catalogo, ["brinco", "lote"], ["brinco", "gmd_antigo", "lote"])).toEqual(["brinco", "lote"]);
  });
  it("fixa ausente entra na frente", () => {
    expect(chavesVisiveis(catalogo, ["brinco", "lote"], ["lote"])).toEqual(["brinco", "lote"]);
  });
  it("configuração só com chaves desconhecidas ainda mostra a fixa", () => {
    expect(chavesVisiveis(catalogo, ["brinco", "lote"], ["sumiu"])).toEqual(["brinco"]);
  });
  it("coluna nova do catálogo não entra em configuração salva", () => {
    expect(chavesVisiveis(catalogo, ["brinco", "novo"], ["brinco"])).toEqual(["brinco"]);
  });
  it("chaves automáticas salvas são descartadas", () => {
    expect(chavesVisiveis(catalogo, ["brinco", "lote"], ["acoes", "lote", "selecionar"])).toEqual(["brinco", "lote"]);
  });
});

describe("aplicarColunas", () => {
  const todas = ["selecionar", "brinco", "categoria", "lote", "idade", "acoes"].map(col);
  it("automáticas ficam nas pontas", () => {
    expect(chaves(aplicarColunas(catalogo, todas, ["idade", "brinco"]))).toEqual(["selecionar", "idade", "brinco", "acoes"]);
  });
  it("só entram automáticas que a tela entregou", () => {
    const semLancar = todas.filter(c => c.chave !== "selecionar" && c.chave !== "acoes");
    expect(chaves(aplicarColunas(catalogo, semLancar, ["acoes", "brinco"]))).toEqual(["brinco"]);
  });
  it("devolve os mesmos objetos de coluna", () => {
    expect(aplicarColunas(catalogo, todas, null)[1]).toBe(todas[1]);
  });
});

describe("colunas de contexto", () => {
  const comContexto: CatalogoColunas = { ...catalogo, padrao: ["brinco", "categoria", "lote"], contextuais: ["sitio"] };
  it("aparecem logo após a fixa quando a tela as oferece, mesmo com escolha salva sem elas", () => {
    expect(chavesVisiveis(comContexto, ["brinco", "categoria", "sitio", "lote"], ["lote", "brinco", "categoria"])).toEqual(["lote", "brinco", "sitio", "categoria"]);
  });
  it("somem quando a tela não as oferece e nunca vêm da escolha salva", () => {
    expect(chavesVisiveis(comContexto, ["brinco", "lote"], ["brinco", "sitio", "lote"])).toEqual(["brinco", "lote"]);
  });
  it("ficam fora do que o editor considera escolhível", () => {
    expect(chavesEscolhiveis(comContexto, ["selecionar", "brinco", "sitio", "lote", "acoes"])).toEqual(["brinco", "lote"]);
  });
});

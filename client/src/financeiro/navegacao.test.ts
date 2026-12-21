import { describe, expect, it } from "vitest";
import { linkOperacaoFinanceira, validarRetornoInterno } from "./navegacao";

describe("retorno financeiro", () => {
  it.each([
    "/financeiro/gastos-recorrentes?competencia=2026-11&propriedadeId=2",
    "/gestao/pessoas/pessoa-1?propriedadeId=2",
  ])("preserva a origem da operação de folha em %s", retorno => {
    const link = new URL(linkOperacaoFinanceira("op", retorno), "https://fazendinha.local");
    expect(link.searchParams.get("returnTo")).toBe(retorno);
  });
  it("preserva filtros, sítio e detalhe sanitário", () => {
    const retorno = "/pecuaria/rebanho/sanidade?aba=aplicacoes&buscaAnimal=Mimosa&propriedadeId=2&detalheTipo=aplicacao&detalheId=fato";
    const link = linkOperacaoFinanceira("op", retorno);
    expect(new URL(link, "https://fazendinha.local").searchParams.get("returnTo")).toBe(retorno);
    expect(validarRetornoInterno(retorno)).toBe(retorno);
  });
  it.each([
    ["lancamento=uuid", "uuid"],
    ["lancamento=uuid&linha=original", "original"],
    ["linha=uuid", "uuid"],
  ])("retorna à lista do Balanço com foco a partir de %s", (origem, linha) => {
    const consulta = "/financeiro/balanco?busca=leite&pagina=2&balancoOrdemCampo=valor";
    const retorno = `${consulta}&${origem}`;
    const lista = `${consulta}&linha=${linha}`;
    expect(validarRetornoInterno(retorno)).toBe(lista);
    expect(new URL(linkOperacaoFinanceira("op", retorno), "https://fazendinha.local").searchParams.get("returnTo")).toBe(lista);
  });
  it.each(["https://externo.test", "//externo.test", "/\\externo.test", "/login", "/estoque\n"]) ("recusa retorno %s", (valor) => {
    expect(validarRetornoInterno(valor)).toBeNull();
    expect(linkOperacaoFinanceira("op", valor)).toBe("/financeiro/operacoes/op");
  });

  it("aceita a ficha de um produto do Estoque e recusa subcaminhos dela", () => {
    expect(validarRetornoInterno("/estoque/produtos/abc-123?aba=historico")).toBe("/estoque/produtos/abc-123?aba=historico");
    expect(validarRetornoInterno("/estoque/produtos/abc/editar")).toBeNull();
    expect(validarRetornoInterno("/estoque/produtos/")).toBeNull();
  });
});

it("preserva o retorno do inventário para o recorte da ficha", () => {
  const retorno = "/estoque/produtos/p1?origem=reposicao&filtro=agora&sitioProduto=2";
  expect(validarRetornoInterno(retorno)).toBe(retorno);
  expect(new URL(linkOperacaoFinanceira("op", retorno), "https://fazendinha.local").searchParams.get("returnTo")).toBe(retorno);
});

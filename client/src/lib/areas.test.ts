import { describe, expect, it } from "vitest";
import type { Tab } from "../components/Shell";
import { areaDaTab, podeLancarPecuaria, areasDaBarraLateral, normalizarAreas, temAcessoArea, temAcessoEstoque } from "./areas";

describe("áreas de acesso", () => {
  it("separa a consulta da Pecuária do lançamento financeiro", () => {
    expect(podeLancarPecuaria({ flags: ["lancar", "pecuariaSomenteLeitura"] })).toBe(false);
    expect(podeLancarPecuaria({ flags: ["lancar"] })).toBe(true);
    expect(podeLancarPecuaria({ flags: [] })).toBe(false);
  });
  it("mapeia tabs para os domínios compartilhados", () => {
    expect(areaDaTab("pec-rebanho")).toBe("pecuaria");
    expect(areaDaTab("gastos")).toBe("financeiro");
  });

  it("respeita lista, dono e sessão legada", () => {
    expect(temAcessoArea(["pecuaria"], "pecuaria")).toBe(true);
    expect(temAcessoArea(["rebanho"], "pecuaria")).toBe(true);
    expect(temAcessoArea(["gado_corte"], "pecuaria")).toBe(true);
    expect(temAcessoArea(["pecuaria"], "financeiro")).toBe(false);
    expect(temAcessoArea([], "financeiro", true)).toBe(true);
    expect(temAcessoArea(undefined, "financeiro")).toBe(true);
  });

  it("libera Estoque só para pecuária e financeiro, rejeitando permissões retiradas", () => {
    expect(temAcessoEstoque(["pecuaria"])).toBe(true);
    expect(temAcessoEstoque(["agricultura"])).toBe(false);
    expect(temAcessoEstoque(["financeiro"])).toBe(true);
    expect(temAcessoEstoque(["equipe"])).toBe(false);
    expect(temAcessoEstoque([], true)).toBe(true);
    expect(temAcessoEstoque(undefined)).toBe(true);
  });

  it("Leilões é uma área própria, que não vem junto com Financeiro nem Pecuária", () => {
    expect(areaDaTab("lei-condominios" as Tab)).toBe("leiloes");
    expect(areaDaTab("lei-arremates" as Tab)).toBe("leiloes");
    expect(temAcessoArea(["leiloes"], "leiloes")).toBe(true);
    expect(temAcessoArea(["financeiro", "pecuaria"], "leiloes")).toBe(false);
    expect(temAcessoArea([], "leiloes", true)).toBe(true);
    expect(normalizarAreas(["leiloes", "rebanho"])).toEqual(["leiloes", "pecuaria"]);
  });

  it("o dono enxerga todas as áreas na barra lateral, mesmo com áreas antigas gravadas", () => {
    expect(areasDaBarraLateral(["financeiro", "pecuaria"], true)).toEqual(["financeiro", "pecuaria", "leiloes"]);
    expect(areasDaBarraLateral(["leiloes"], false)).toEqual(["leiloes"]);
    expect(areasDaBarraLateral(undefined, false)).toEqual(["financeiro", "pecuaria", "leiloes"]);
  });
});

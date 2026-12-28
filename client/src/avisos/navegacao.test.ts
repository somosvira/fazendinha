import { describe, expect, it } from "vitest";
import { pathToTab, tabToPath } from "../router";
import { caminhoEntreAvisos, eixoAvisos } from "./navegacao";

describe("navegação dos avisos", () => {
  it.each([
    ["avisos", "/avisos", "geral"],
    ["estoque-avisos", "/estoque/avisos", "estoque"],
    ["financeiro-avisos", "/financeiro/avisos", "financeiro"],
    ["pec-avisos", "/pecuaria/avisos", "pecuaria"],
  ] as const)("identifica %s nos dois sentidos", (tab, caminho, eixo) => {
    expect(tabToPath(tab)).toBe(caminho);
    expect(pathToTab(caminho + "/")).toBe(tab);
    expect(eixoAvisos(tab)).toBe(eixo);
  });

  it("conserva só a visualização e o dia ao trocar de eixo", () => {
    expect(caminhoEntreAvisos("pec-avisos", "?filtro=estoque&subeixo=Conferência&data=2026-12-24&visao=agenda&busca=racao"))
      .toBe("/pecuaria/avisos?visao=agenda&data=2026-12-24");
    expect(caminhoEntreAvisos("avisos", "?subeixo=Sanidade")).toBe("/avisos");
  });

  it("mantém a central operacional da Pecuária independente", () => {
    expect(pathToTab("/pecuaria/rebanho/alertas")).toBe("pec-alertas");
    expect(eixoAvisos("pec-alertas")).toBeUndefined();
  });
});

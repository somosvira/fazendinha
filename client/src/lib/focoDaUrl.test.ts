// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { focarItemDaUrl } from "./focoDaUrl";

function item(ancora: string): HTMLElement {
  const el = document.createElement("li");
  el.dataset.ancora = ancora;
  el.getClientRects = () => [{}] as unknown as DOMRectList;
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("focarItemDaUrl", () => {
  it("foca o item do aviso, marca o anel e tira o parâmetro da URL", () => {
    window.history.replaceState(null, "", "/financeiro/operacoes/abc?foco=compromisso-9&returnTo=x");
    item("compromisso-8");
    const alvo = item("compromisso-9");
    expect(focarItemDaUrl()).toBe(true);
    expect(document.activeElement).toBe(alvo);
    expect(alvo.hasAttribute("data-foco-aviso")).toBe(true);
    expect(window.location.search).toBe("?returnTo=x");
    alvo.blur();
    expect(alvo.hasAttribute("data-foco-aviso")).toBe(false);
  });

  it("espera o item aparecer e ignora âncora inválida", () => {
    window.history.replaceState(null, "", "/estoque/produtos/p1?foco=movimento-3");
    expect(focarItemDaUrl()).toBe(false);
    expect(window.location.search).toBe("?foco=movimento-3");
    window.history.replaceState(null, "", '/estoque/produtos/p1?foco=a"]');
    item('a"]');
    expect(focarItemDaUrl()).toBe(false);
  });
});

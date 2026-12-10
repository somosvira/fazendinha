// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { marcarTabelaEmCartoes } from "./tabelasEmCartoes";

function tabela(html: string): HTMLTableElement {
  const div = document.createElement("div");
  div.innerHTML = html; // fixture estática do teste
  return div.querySelector("table")!;
}

describe("tabelas em cartões do app", () => {
  it("rotula cada célula com o título da coluna, considerando colspan", () => {
    const t = tabela(`<table>
      <thead><tr><th>Data</th><th colspan="2">Operação</th><th> Valor <span>↓</span></th></tr></thead>
      <tbody><tr><td>01/12</td><td>Compra</td><td>OP-1</td><td>R$ 10</td></tr></tbody>
    </table>`);
    expect(marcarTabelaEmCartoes(t)).toBe(true);
    expect(t.hasAttribute("data-cartoes")).toBe(true);
    const rotulos = Array.from(t.tBodies[0].rows[0].cells).map((c) => c.getAttribute("data-rotulo"));
    expect(rotulos).toEqual(["Data", "Operação", "Operação", "Valor ↓"]);
  });

  it("não rotula a linha de estado que ocupa várias colunas", () => {
    const t = tabela(`<table><thead><tr><th>Produto</th><th>Saldo</th></tr></thead>
      <tbody><tr><td colspan="2">Nenhum produto</td></tr></tbody></table>`);
    marcarTabelaEmCartoes(t);
    expect(t.tBodies[0].rows[0].cells[0].hasAttribute("data-rotulo")).toBe(false);
  });

  it("ignora tabela sem cabeçalho", () => {
    const t = tabela("<table><tbody><tr><td>x</td></tr></tbody></table>");
    expect(marcarTabelaEmCartoes(t)).toBe(false);
    expect(t.hasAttribute("data-cartoes")).toBe(false);
  });
});

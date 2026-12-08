// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { blocosDoTexto, TextoResposta, textoSemMarcacao } from "./TextoResposta";

describe("TextoResposta", () => {
  it("separa frase, lista numerada e marcadores", () => {
    expect(blocosDoTexto("Foram 3 vacas abaixo de 20 L/dia:\n1. DEV-008 — 15 L/dia\n2. DEV-009 — 17 L/dia\n\n- Só dias com medição")).toEqual([
      { tipo: "paragrafo", linhas: ["Foram 3 vacas abaixo de 20 L/dia:"] },
      { tipo: "numerada", inicio: 1, itens: ["DEV-008 — 15 L/dia", "DEV-009 — 17 L/dia"] },
      { tipo: "marcadores", itens: ["Só dias com medição"] },
    ]);
  });

  it("destaca o nome no começo do item e o negrito, sem HTML nem asteriscos soltos", () => {
    const { container } = render(<TextoResposta texto={"Total **R$ 1.200,00** <b>x</b>\n1. DEV-008 — 15 L/dia\n2. Ração: 300 kg"} />);
    expect([...container.querySelectorAll("strong")].map((s) => s.textContent)).toEqual(["R$ 1.200,00", "DEV-008", "Ração"]);
    expect(container.querySelector("ol")?.children).toHaveLength(2);
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("<b>x</b>");
  });

  it("tira as marcações do título de uma linha", () => {
    expect(textoSemMarcacao("1. **DEV-008** — 15 L")).toBe("DEV-008 — 15 L");
  });
});

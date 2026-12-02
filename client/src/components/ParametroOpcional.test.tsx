// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { ParametroOpcional } from "./ParametroOpcional";

function Exemplo({ inicial = null as string | null }) {
  const [valor, setValor] = useState<string | null>(inicial);
  return <form aria-label="Critérios" onSubmit={(e) => e.preventDefault()}>
    <ParametroOpcional id="idade" rotulo="Idade mínima" unidade="meses" min={1} max={360} ativo={valor !== null} onAtivo={(ligado) => setValor(ligado ? "" : null)} valor={valor ?? ""} onValor={setValor} />
    <button type="submit">Salvar</button>
  </form>;
}

describe("ParametroOpcional (#413)", () => {
  afterEach(cleanup);

  it("desligado mostra 'Não aplicado' e nenhum campo", () => {
    render(<Exemplo />);
    expect((screen.getByRole("switch", { name: "Idade mínima" }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("Não aplicado")).toBeTruthy();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });

  it("ao ligar, o campo com a unidade aparece e recebe o foco", () => {
    render(<Exemplo />);
    fireEvent.click(screen.getByRole("switch", { name: "Idade mínima" }));
    const campo = screen.getByRole("spinbutton", { name: "Idade mínima" });
    expect(document.activeElement).toBe(campo);
    expect(screen.getByText("meses")).toBeTruthy();
    expect(screen.queryByText("Não aplicado")).toBeNull();
  });

  it("ligado e vazio bloqueia o envio e explica na linha; preencher limpa o erro", () => {
    render(<Exemplo inicial="" />);
    const form = screen.getByRole("form", { name: "Critérios" }) as HTMLFormElement;
    expect(form.checkValidity()).toBe(false);
    const campo = screen.getByRole("spinbutton", { name: "Idade mínima" });
    fireEvent.invalid(campo);
    expect(screen.getByRole("alert").textContent).toContain("Informe idade mínima ou desligue o critério.");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(campo, { target: { value: "24" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(form.checkValidity()).toBe(true);
  });

  it("desligar descarta o valor", () => {
    render(<Exemplo inicial="24" />);
    fireEvent.click(screen.getByRole("switch", { name: "Idade mínima" }));
    expect(screen.queryByRole("spinbutton")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Idade mínima" }));
    expect((screen.getByRole("spinbutton", { name: "Idade mínima" }) as HTMLInputElement).value).toBe("");
  });
});

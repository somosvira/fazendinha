// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Segmentado } from "./Segmentado";

afterEach(cleanup);
const opcoes = [["", "Não informado"], ["SIM", "Sim"], ["NAO", "Não"]] as const;

it("separa escolhas entre crias e distingue o valor vazio de ausência de resposta", () => {
  function Cria({ rotulo }: { rotulo: string }) {
    const [valor, mudar] = useState<string | null>(null);
    return <Segmentado rotulo={rotulo} valor={valor} onChange={mudar} obrigatorio opcoes={opcoes} />;
  }
  render(<form><Cria rotulo="Primeira" /><Cria rotulo="Segunda" /></form>);
  expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  const primeira = within(screen.getByRole("group", { name: "Primeira" }));
  const segunda = within(screen.getByRole("group", { name: "Segunda" }));
  const sim = primeira.getByRole<HTMLInputElement>("radio", { name: "Sim" });
  expect(sim.required).toBe(true);
  fireEvent.click(sim);
  fireEvent.click(segunda.getByRole("radio", { name: "Não informado" }));
  expect(sim.checked).toBe(true);
  expect(segunda.getByRole<HTMLInputElement>("radio", { checked: true }).value).toBe("");
});

it("preserva os campos complementares e a leitura sem edição", () => {
  const mudar = vi.fn();
  render(<Segmentado rotulo="Resultado" valor="NAO" opcoes={opcoes} onChange={mudar} aparencia="avaliacao" somenteLeitura>
    <input aria-label="Observação" />
  </Segmentado>);
  expect(screen.getByLabelText("Observação").matches(":disabled")).toBe(true);
  expect(screen.getByRole("radio", { name: "Não", checked: true }).matches(":disabled")).toBe(true);
  screen.getByRole<HTMLInputElement>("radio", { name: "Sim" }).click();
  expect(mudar).not.toHaveBeenCalled();
});

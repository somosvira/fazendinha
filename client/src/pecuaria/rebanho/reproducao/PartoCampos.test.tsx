// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import type { CriaInput } from "./api";
import { PartoCampos, camposPartoPayload, dadosPartoVazios, validarDadosParto, validarInicioParto } from "./PartoCampos";
afterEach(cleanup);

describe("ECC opcional no parto", () => {
  it("omite rascunho inválido quando desligado", () => {
    const dados = { ...dadosPartoVazios(), escoreValor: "inválido" };
    expect(validarDadosParto(dados)).toBeNull();
    expect(camposPartoPayload(dados, "2026-10-07")).not.toHaveProperty("escoreMatriz");
  });
  it.each([["0", 0], ["3,25", 3.25]])("aceita %s e envia somente valor", (valor, esperado) => {
    const dados = { ...dadosPartoVazios(), escoreAtivo: true, escoreValor: valor as string };
    expect(validarDadosParto(dados)).toBeNull();
    expect(camposPartoPayload(dados, "2026-10-07").escoreMatriz).toEqual({ acao: "REGISTRAR", valor: esperado });
  });
  it.each(["", " ", "1,2,3", "Infinity"])("rejeita valor inválido %s", valor => {
    expect(validarDadosParto({ ...dadosPartoVazios(), escoreAtivo: true, escoreValor: valor })).toMatch(/valor numérico/);
  });
});

describe("início do registro de parto na ficha", () => {
  it("exige desfecho explícito e preserva a validação de aborto", () => {
    const dados = dadosPartoVazios(true);
    expect(validarInicioParto(dados, [], false)).toBe("Escolha o desfecho do parto.");
    expect(validarInicioParto({ ...dados, desfechoEscolhido: true, desfecho: "ABORTO" }, [], false)).toMatch(/explicação do aborto/);
  });

  it("conserva as condições de cada cria, impedindo destino pendente e brincos duplicados", () => {
    const crias = [{ viva: true, sexo: "F", aptidao: "LEITE", brinco: " r-12 " }, { viva: false, sexo: "M", aptidao: "LEITE" }] as const;
    const dados = { ...dadosPartoVazios(), desfechoEscolhido: true };
    expect(validarInicioParto(dados, [...crias], true)).toMatch(/lote/);
    expect(validarInicioParto(dados, [...crias], false)).toBeNull();
    expect(validarInicioParto(dados, [crias[0], { ...crias[1], brinco: "R-12" }], false)).toMatch(/identificações diferentes/);
  });
});

it("seleciona crias individualmente e conserva nascimento, condições e rascunho ao voltar dos cuidados", () => {
  function Registro() {
    const [etapa, setEtapa] = useState<"parto" | "pos">("parto");
    const [valor, onChange] = useState(() => dadosPartoVazios(true));
    const [lactacao, setLactacao] = useState(false);
    const [crias, setCrias] = useState<CriaInput[]>([{ viva: true, sexo: "F", aptidao: "LEITE" }]);
    return <>
      <PartoCampos etapa={etapa} onEtapa={setEtapa} data="2026-10-07" valor={valor} onChange={onChange}
        crias={crias} setCrias={setCrias} lotes={[]} lactacao={lactacao} setLactacao={setLactacao} animalId="a" />
      <button onClick={() => setEtapa("parto")}>Voltar a parto</button>
      <button onClick={() => setEtapa("pos")}>Abrir cuidados</button>
    </>;
  }
  render(<Registro />);
  expect(screen.queryByRole("group", { name: "Cria 1" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Nascimento" }));
  fireEvent.change(within(screen.getByRole("group", { name: "Cria 1" })).getByLabelText("Brinco"), { target: { value: "R-45" } });
  fireEvent.click(screen.getByRole("button", { name: "Adicionar cria" }));
  fireEvent.click(within(screen.getByRole("group", { name: "Cria 2" })).getByRole("radio", { name: "Natimorta" }));
  fireEvent.click(screen.getByRole("button", { name: "Abrir cuidados" }));
  expect(screen.getByText(/Viva · Fêmea · R-45/)).toBeTruthy();
  expect(screen.getByText(/Natimorta · Fêmea/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Voltar a parto" }));
  fireEvent.click(screen.getByRole("button", { name: "Cria 1 · Viva" }));
  expect((within(screen.getByRole("group", { name: "Cria 1" })).getByLabelText("Brinco") as HTMLInputElement).value).toBe("R-45");
});

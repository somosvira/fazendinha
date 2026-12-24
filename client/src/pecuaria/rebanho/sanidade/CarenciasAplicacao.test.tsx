// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { alterarControle } from "@/lib/controles.fixture";
import { CarenciasAplicacao } from "./CarenciasAplicacao";

afterEach(cleanup);

it("mostra o zero cadastrado, explica a diferença para o prazo desconhecido e separa leite de carne", async () => {
  const leite = { estado: "INFORMADO" as const, prazo: "0", setEstado: vi.fn(), setPrazo: vi.fn() };
  const carne = { estado: "NAO_INFORMADO" as const, prazo: "", setEstado: vi.fn(), setPrazo: vi.fn() };
  render(<CarenciasAplicacao coletivo leite={leite} carne={carne} erros={{}} motivoCarne="" setMotivoCarne={vi.fn()} />);
  expect(screen.getByRole("spinbutton", { name: "Horas de carência para leite" })).toHaveProperty("value", "0");
  expect(screen.queryByRole("spinbutton", { name: "Horas de carência para abate/carne" })).toBeNull();
  expect(screen.queryByText("0 = sem carência")).toBeNull();
  const campo = screen.getByRole("combobox", { name: "Carência leite", description: /Use zero/ });
  await alterarControle(campo, { target: { value: "NAO_INFORMADO" } });
  expect(leite.setEstado).toHaveBeenCalledWith("NAO_INFORMADO");
  expect(carne.setEstado).not.toHaveBeenCalled();
});

it("associa a mensagem ao prazo que precisa de correção e exige a justificativa de abate quando não se aplica", () => {
  const leite = { estado: "INFORMADO" as const, prazo: "", setEstado: vi.fn(), setPrazo: vi.fn() };
  const carne = { estado: "NAO_APLICAVEL" as const, prazo: "", setEstado: vi.fn(), setPrazo: vi.fn() };
  const setMotivoCarne = vi.fn();
  render(<CarenciasAplicacao coletivo leite={leite} carne={carne} erros={{ "san-prazo-0": "Informe as horas." }}
    motivoCarne="" setMotivoCarne={setMotivoCarne} />);
  const campo = screen.getByRole("spinbutton", { description: "Informe as horas." });
  expect(campo.getAttribute("aria-invalid")).toBe("true");
  fireEvent.change(campo, { target: { value: "24" } });
  expect(leite.setPrazo).toHaveBeenCalledWith("24");
  const justificativa = screen.getByRole("textbox", { name: /Justificativa.*abate/ });
  expect(justificativa).toHaveProperty("required", true);
  fireEvent.change(justificativa, { target: { value: "Registro confirmado" } });
  expect(setMotivoCarne).toHaveBeenCalledWith("Registro confirmado");
});

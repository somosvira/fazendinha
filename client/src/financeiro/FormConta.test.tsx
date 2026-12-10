// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FormConta } from "./FormConta";
import { setPropriedadeAtiva } from "../propriedadeScope";
import { guardarPropriedadesConhecidas } from "../api/propriedadesConhecidas";

const sitios = [
  { id: 1, nome: "Sede", ativo: true, principal: true },
  { id: 2, nome: "Retiro", ativo: true, principal: false },
];

afterEach(() => { cleanup(); guardarPropriedadesConhecidas([]); setPropriedadeAtiva(null); });

describe("conta nova e o sítio", () => {
  it("em \"Todos os sítios\" pergunta o sítio antes dos campos e mostra o escolhido", () => {
    guardarPropriedadesConhecidas(sitios);
    setPropriedadeAtiva(null);
    render(<FormConta conta={null} aberto destinoNovo={1} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    expect(screen.getByText(/Em qual sítio fica esta conta/)).toBeTruthy();
    expect(screen.queryByLabelText("Nome de exibição")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retiro" }));
    expect(screen.getByLabelText("Nome de exibição")).toBeTruthy();
    expect(screen.getByTestId("sitio-conta").textContent).toContain("Retiro");
    expect(screen.getByRole("button", { name: "Criar conta · Retiro" })).toBeTruthy();
  });

  it("com um sítio ativo vai direto aos campos", () => {
    guardarPropriedadesConhecidas(sitios);
    setPropriedadeAtiva(2);
    render(<FormConta conta={null} aberto destinoNovo={2} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    expect(screen.queryByText(/Em qual sítio fica esta conta/)).toBeNull();
    expect(screen.getByTestId("sitio-conta").textContent).toContain("Retiro");
  });
});

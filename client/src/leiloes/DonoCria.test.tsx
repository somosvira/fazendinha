// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DecisaoDono } from "./api";
import { DonoCria, donoCriaPendente } from "./DonoCria";

afterEach(cleanup);
const origem = {
  titulo: "Herdado da prenhez", descricao: "Composição vigente em 28/11/2026",
  cotas: [{ nome: "Nós", parceiroId: null, percentual: "50", propria: true }, { nome: "João Batista", parceiroId: "joao", percentual: "50", propria: false }],
};
function Harness({ onChange }: { onChange: (d: DecisaoDono) => void }) {
  const [v, setV] = useState<DecisaoDono>({ modo: "HERDAR" });
  return <DonoCria origem={origem} valor={v} onChange={(d) => { setV(d); onChange(d); }} />;
}

describe("DonoCria", () => {
  it("vem herdado, mostra os sócios e avisa que não gera lançamento", () => {
    render(<Harness onChange={vi.fn()} />);
    expect(screen.getByText("Herdado da prenhez")).toBeTruthy();
    expect((screen.getByLabelText("Participação de João Batista") as HTMLInputElement).readOnly).toBe(true);
    expect(screen.getByText("Herdar não gera lançamento no Financeiro.")).toBeTruthy();
  });

  it("só nós esconde os outros sócios", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Só nós"));
    expect(onChange).toHaveBeenLastCalledWith({ modo: "NOS" });
    expect(screen.queryByLabelText("Participação de João Batista")).toBeNull();
  });

  it("ajustar libera os percentuais e exige motivo e 100%", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Ajustar"));
    fireEvent.change(screen.getByLabelText("Participação de Nós"), { target: { value: "0,0001" } });
    fireEvent.change(screen.getByLabelText("Participação de João Batista"), { target: { value: "99,9999" } });
    const ultimo = onChange.mock.lastCall![0] as DecisaoDono;
    expect(ultimo).toMatchObject({ modo: "AJUSTAR", cotas: [{ propria: true, percentual: "0,0001" }, { parceiroId: "joao", percentual: "99,9999" }] });
    expect(donoCriaPendente(ultimo)).toBe("Explique o motivo do ajuste.");
    fireEvent.change(screen.getByLabelText("Motivo do ajuste"), { target: { value: "Acordo: cria do João" } });
    expect(donoCriaPendente(onChange.mock.lastCall![0])).toBeNull();
    expect(donoCriaPendente({ modo: "AJUSTAR", motivo: "Acordo entre sócios", cotas: [{ propria: true, percentual: "50" }, { parceiroId: "joao", percentual: "40" }] })).toBe("Os percentuais precisam somar 100%.");
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import "../../../lib/controles.fixture";
import { CampoResponsavel, esquecerPessoasResponsaveis, RESPONSAVEL_VAZIO, responsavelIncompleto, responsavelParaPayload, type Responsavel } from "./CampoResponsavel";

vi.mock("./responsaveis-api", () => ({ listarResponsaveis: vi.fn().mockResolvedValue({ itens: [{ id: 3, nome: "Fellipe Martins" }, { id: 7, nome: "Rafael Toledo" }] }) }));
vi.mock("../../../lib/auth", () => ({ getUsuario: () => ({ id: 7, nome: "Rafael Toledo" }) }));

let ultimo: Responsavel = RESPONSAVEL_VAZIO;
function Exemplo({ inicial = RESPONSAVEL_VAZIO }: { inicial?: Responsavel }) {
  const [valor, setValor] = useState<Responsavel>(inicial);
  ultimo = valor;
  return <CampoResponsavel id="resp" rotulo="Responsável" valor={valor} onChange={setValor} />;
}

describe("CampoResponsavel (#404)", () => {
  beforeEach(() => esquecerPessoasResponsaveis());
  afterEach(cleanup);

  it("lista as pessoas da fazenda com você primeiro e a opção de pessoa de fora no fim", async () => {
    render(<Exemplo />);
    fireEvent.click(screen.getByRole("combobox", { name: "Responsável" }));
    await waitFor(() => expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Não informado", "Rafael Toledo (você)", "Fellipe Martins", "Pessoa de fora da fazenda…"]));
  });

  it("escolher uma pessoa grava o id e o nome; o envio leva só o id", async () => {
    render(<Exemplo />);
    fireEvent.click(screen.getByRole("combobox", { name: "Responsável" }));
    fireEvent.click(await screen.findByRole("option", { name: "Fellipe Martins" }));
    expect(ultimo).toEqual({ tipo: "usuario", id: 3, nome: "Fellipe Martins" });
    expect(responsavelParaPayload(ultimo)).toEqual({ responsavelUsuarioId: 3 });
  });

  it("pessoa de fora pede o nome e o envio leva só o texto", async () => {
    render(<Exemplo />);
    fireEvent.click(screen.getByRole("combobox", { name: "Responsável" }));
    fireEvent.click(await screen.findByRole("option", { name: "Pessoa de fora da fazenda…" }));
    expect(responsavelIncompleto(ultimo)).toBe(true);
    fireEvent.change(screen.getByLabelText("Nome do responsável"), { target: { value: " Dr. Paulo " } });
    expect(responsavelParaPayload(ultimo)).toEqual({ responsavel: "Dr. Paulo" });
  });

  it("sem escolha não envia nada", () => {
    expect(responsavelParaPayload(RESPONSAVEL_VAZIO)).toEqual({});
  });
});

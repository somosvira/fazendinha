// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listarResponsaveis } from "./responsaveis-api";
import { useState } from "react";
import "../../../lib/controles.fixture";
import { CampoResponsavel, esquecerPessoasResponsaveis, RESPONSAVEL_VAZIO, responsavelIncompleto, responsavelParaPayload, type Responsavel } from "./CampoResponsavel";

vi.mock("./responsaveis-api", () => ({ listarResponsaveis: vi.fn().mockResolvedValue({ itens: [{ id: 3, nome: "Fellipe Martins" }, { id: 7, nome: "Rafael Toledo" }] }) }));
const sessao = vi.hoisted(() => ({ usuario: { id: 7, nome: "Rafael Toledo", dono: true, flags: [] as string[] } }));
vi.mock("../../../lib/auth", () => ({ getUsuario: () => sessao.usuario }));

let ultimo: Responsavel = RESPONSAVEL_VAZIO;
function Exemplo({ inicial = RESPONSAVEL_VAZIO }: { inicial?: Responsavel }) {
  const [valor, setValor] = useState<Responsavel>(inicial);
  ultimo = valor;
  return <CampoResponsavel id="resp" rotulo="Responsável" valor={valor} onChange={setValor} />;
}

describe("CampoResponsavel (#404)", () => {
  beforeEach(() => { esquecerPessoasResponsaveis(); sessao.usuario = { id: 7, nome: "Rafael Toledo", dono: true, flags: [] }; });
  afterEach(cleanup);

  it("compartilha a tentativa entre campos e conserva o nome externo durante uma falha", async () => {
    const consulta = vi.mocked(listarResponsaveis).mockClear().mockRejectedValueOnce(new Error("Sem rede"));
    render(<><Exemplo inicial={{ tipo: "externo", nome: "Ana" }} />
      <CampoResponsavel id="outro" rotulo="Outro" valor={RESPONSAVEL_VAZIO} onChange={() => {}} /></>);
    expect(screen.getAllByRole("status")).toHaveLength(2);
    const tentar = await screen.findAllByRole("button", { name: "Tentar novamente" });
    expect(tentar).toHaveLength(2);
    expect(consulta).toHaveBeenCalledTimes(1);
    fireEvent.click(tentar[0]);
    await waitFor(() => expect(screen.queryAllByRole("status")).toHaveLength(0));
    expect(consulta).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByDisplayValue("Ana")).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Outro" }));
    expect(await screen.findByRole("option", { name: "Fellipe Martins" })).toBeTruthy();
  });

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

  it("quem não gerencia acessos vê o próprio nome travado; na correção, o responsável gravado", () => {
    sessao.usuario = { id: 9, nome: "Operador Silva", dono: false, flags: ["lancar"] };
    const { unmount } = render(<Exemplo />);
    const campo = screen.getByLabelText("Responsável") as HTMLInputElement;
    expect(campo.readOnly).toBe(true);
    expect(campo.value).toBe("Operador Silva");
    expect(screen.queryByRole("combobox", { name: "Responsável" })).toBeNull();
    unmount();
    render(<Exemplo inicial={{ tipo: "externo", nome: "Dr. Paulo" }} />);
    expect((screen.getByLabelText("Responsável") as HTMLInputElement).value).toBe("Dr. Paulo");
  });

  it("quem gerencia acessos escolhe livremente", () => {
    sessao.usuario = { id: 9, nome: "Gerente", dono: false, flags: ["lancar", "gerenciarAcessos"] };
    render(<Exemplo />);
    expect(screen.getByRole("combobox", { name: "Responsável" })).toBeTruthy();
  });
});

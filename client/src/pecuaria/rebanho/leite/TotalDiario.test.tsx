// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TotalDiario } from "./TotalDiario";
import { obterTotalDiario, salvarTotalDiario } from "./api";
vi.mock("./api", () => ({ obterTotalDiario: vi.fn(), salvarTotalDiario: vi.fn() }));
const registro = { propriedadeId: 3, data: "2026-01-01", litros: null, litrosBezerreiro: null, referencia: null, versao: 0,
  plantel: { vacasLactantes: 2, mediaPorLactante: null, emRevisao: false, horarioEstimado: false } };
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function montar(podeLancar = true) {
  render(<TotalDiario sitio={3} dataInicial={registro.data} podeLancar={podeLancar} />);
  expect(obterTotalDiario).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Total diário da planilha"));
}
describe("total da planilha", () => {
  it("envia o total uma só vez com a parcela incluída e exige justificativa para corrigir", async () => {
    vi.mocked(obterTotalDiario).mockResolvedValue(registro);
    vi.mocked(salvarTotalDiario).mockResolvedValue({ ...registro, litros: 40, litrosBezerreiro: 5, versao: 1,
      plantel: { ...registro.plantel, mediaPorLactante: 20 } });
    montar();
    fireEvent.change(await screen.findByLabelText("Total (L)"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText(/Bezerreiro já incluído/), { target: { value: "5" } });
    fireEvent.click(screen.getByText("Salvar total"));
    await screen.findByText(/20 L por lactante/);
    expect(salvarTotalDiario).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 3, data: registro.data,
      litros: 40, litrosBezerreiro: 5, versaoEsperada: 0 }));
    fireEvent.click(screen.getByText("Corrigir total"));
    expect(salvarTotalDiario).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText(/Motivo da correção/), { target: { value: "Planilha revisada" } });
    fireEvent.click(screen.getByText("Corrigir total"));
    await waitFor(() => expect(salvarTotalDiario).toHaveBeenLastCalledWith(expect.objectContaining({ motivo: "Planilha revisada", versaoEsperada: 1 })));
  });
  it("preserva zero e não permite gravar com perfil de consulta", async () => {
    vi.mocked(obterTotalDiario).mockResolvedValue({ ...registro, versao: 1, litros: 0,
      plantel: { ...registro.plantel, mediaPorLactante: 0 } });
    montar(false);
    await screen.findByText(/0 L por lactante/);
    expect(screen.queryByRole("button")).toBeNull();
    expect((screen.getByLabelText("Total (L)") as HTMLInputElement).value).toBe("0");
  });
});

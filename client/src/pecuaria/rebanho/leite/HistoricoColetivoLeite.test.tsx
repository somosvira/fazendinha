// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HistoricoColetivoLeite } from "./HistoricoColetivoLeite";
import { consultarLeite } from "./operacoes-api";

vi.mock("./operacoes-api", () => ({ consultarLeite: vi.fn() }));
vi.mock("./ControlesHistoricosLeite", () => ({ ControlesHistoricosLeite: ({ itens }: { itens: unknown[] }) => <p>{itens.length} agregados</p> }));
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("falha usa o erro padrão; reconsultar comunica o carregamento e atualiza o painel", async () => {
  vi.mocked(consultarLeite).mockRejectedValueOnce(new Error("Sítio não encontrado ou indisponível")).mockResolvedValueOnce({ itens: [{}], total: 1, pagina: 1, tamanho: 20 });
  render(<HistoricoColetivoLeite propriedadeId={1} inicio="2026-11-01" fim="2026-11-30" />);
  const alerta = await screen.findByRole("alert");
  expect(alerta.textContent).toBe("Sítio não encontrado ou indisponível");
  expect(alerta.className).toContain("fin-erro");
  fireEvent.click(screen.getByRole("button", { name: "Consultar agregados novamente" }));
  expect(screen.getByRole("status").textContent).toContain("Consultando agregados históricos");
  expect(await screen.findByText("1 agregados")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(consultarLeite).toHaveBeenCalledTimes(2);
});

it("se a falha persiste, o erro continua visível", async () => {
  vi.mocked(consultarLeite).mockRejectedValue(new Error("Falha na consulta"));
  render(<HistoricoColetivoLeite propriedadeId={1} inicio="2026-11-01" fim="2026-11-30" />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Consultar agregados novamente" }));
  await waitFor(() => expect(consultarLeite).toHaveBeenCalledTimes(2));
  expect((await screen.findByRole("alert")).textContent).toBe("Falha na consulta");
});

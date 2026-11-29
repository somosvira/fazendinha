// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuditoriaFatoAnimal, LastroFato } from "./AuditoriaFatoAnimal";
import { buscarAuditoriaAnimal } from "../api";
import { podeAcessarArea } from "../../../estoque/navegacao";
import type { LastroFatoAnimal } from "../types";

vi.mock("../api", async original => ({ ...await original<typeof import("../api")>(), buscarAuditoriaAnimal: vi.fn() }));
vi.mock("../../../estoque/navegacao", async original => ({ ...await original<typeof import("../../../estoque/navegacao")>(), podeAcessarArea: vi.fn() }));
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); vi.mocked(podeAcessarArea).mockReturnValue(true); window.history.replaceState(null, "", "/pecuaria/rebanho/animais/a1"); });

const inicial: LastroFatoAnimal = { autorNome: "Maria", dataFato: "2026-11-01", registradoEm: "2026-11-01T13:00:00.001Z", origem: "CADASTRO", compra: { operacaoId: "op-2", numero: 2, data: "2026-11-01", status: "CONFIRMADA", autorNome: "João" } };

it("efeito inicial mostra autor, data do fato e a compra de origem, que abre a operação exata", () => {
  render(<LastroFato fato={inicial} />);
  const lastro = screen.getByRole("region", { name: "Lastro do registro" });
  expect(lastro.textContent).toContain("Maria");
  expect(lastro.textContent).toContain("01/11/2026");
  expect(lastro.textContent).toContain("registrada por João");
  fireEvent.click(screen.getByRole("button", { name: "Abrir a operação #2" }));
  expect(window.location.pathname).toContain("op-2");
});

it("sem acesso ao Financeiro, a operação aparece sem link", () => {
  vi.mocked(podeAcessarArea).mockReturnValue(false);
  render(<LastroFato fato={inicial} />);
  expect(screen.queryByRole("button", { name: "Abrir a operação #2" })).toBeNull();
  expect(screen.getByText("Operação #2")).toBeTruthy();
});

it("alteração posterior conserva a própria autoria e não cita a compra", () => {
  render(<LastroFato fato={{ ...inicial, autorNome: "Ana", origem: "POSTERIOR", compra: null }} />);
  const lastro = screen.getByRole("region", { name: "Lastro do registro" });
  expect(lastro.textContent).toContain("Ana");
  expect(lastro.textContent).toContain("depois do cadastro do animal");
  expect(lastro.textContent).not.toContain("Operação");
});

it("sem autoria ou origem comprovadas, indica a informação indisponível", () => {
  render(<LastroFato fato={{ autorNome: null, dataFato: null, registradoEm: null, origem: "NAO_COMPROVADA", compra: null }} />);
  const lastro = screen.getByRole("region", { name: "Lastro do registro" });
  expect(lastro.textContent).toContain("Não informado");
  expect(lastro.textContent).toContain("Origem não comprovada");
});

it("o modal do fato mostra o lastro mesmo sem eventos de auditoria", async () => {
  vi.mocked(buscarAuditoriaAnimal).mockResolvedValue({ itens: [], total: 0, fato: inicial });
  render(<AuditoriaFatoAnimal animalId="a1" entidade="LocalizacaoAnimal" entidadeId="l1" onClose={vi.fn()} />);
  expect(await screen.findByRole("region", { name: "Lastro do registro" })).toBeTruthy();
  expect(screen.getByText("Nenhuma alteração posterior registrada para este fato.")).toBeTruthy();
  expect(screen.queryByText("Nenhum registro de auditoria disponível para este fato.")).toBeNull();
});

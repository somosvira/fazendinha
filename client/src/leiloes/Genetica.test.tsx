// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../lib/controles.fixture";
import type { AtivoGenetico, ContagemAtivos } from "./api";
import { GeneticaModulo } from "./Genetica";

afterEach(cleanup);
const base = (extra: Partial<AtivoGenetico>): AtivoGenetico => ({
  id: "at-1", tipo: "PRENHEZ", situacao: "PENDENTE", descricao: "Prenhez Imperatriz × Landau", doadora: "Imperatriz", touro: "Landau",
  origem: { leilao: "Três Rios", lote: "31", data: "2026-03-26" }, origemAtivo: null,
  local: { tipo: "FORA", nome: "João Batista" }, previsao: "2026-11-14", sexoPrevisto: "F",
  prazo: { atrasada: true, diasAtraso: 17, diasParaParto: -17 },
  condominioId: "cond-1", nossaParte: "50", socios: [{ nome: "Nós", parceiroId: null, percentual: "50", propria: true }, { nome: "João Batista", parceiroId: "joao", percentual: "50", propria: false }],
  cria: null, encerradoEm: null, motivoEncerramento: null, investido: "75600.00",
  ...extra,
});
const contagem: ContagemAtivos = { PRENHEZ: { total: 2, atrasadas: 1 }, ASPIRACAO: { total: 0 }, EMBRIOES: { total: 0, lotes: 0 } };

function montar() {
  const api = {
    listar: vi.fn().mockResolvedValue({ itens: [
      base({}),
      base({ id: "at-2", descricao: "Prenhez Aurora × Kayak", local: { tipo: "SITIO", nome: "Receptora R-204", receptoraId: "rec-1" }, previsao: "2027-06-12", prazo: { atrasada: false, diasAtraso: 0, diasParaParto: 193 } }),
    ], contagem }),
    nascimento: vi.fn().mockResolvedValue({ criaAnimalId: "c", criaGenitorExternoId: null, condominioId: "x" }),
    perda: vi.fn().mockResolvedValue({ ok: true }),
    opcoes: vi.fn().mockResolvedValue({ parceiros: [{ id: "joao", nome: "João Batista", papeis: ["SOCIO_CONDOMINIO"] }], centrosCusto: [], categorias: [] }),
  };
  render(<GeneticaModulo podeLancar verValores api={api} />);
  return api;
}

describe("GeneticaModulo", () => {
  it("abas com contagem e o aviso de atrasadas; prenhez atrasada destacada", async () => {
    montar();
    const aba = await screen.findByRole("tab", { name: /Prenhezes/ });
    expect(within(aba).getByText("2")).toBeTruthy();
    expect(within(aba).getByText("1 atrasada")).toBeTruthy();
    expect(await screen.findByText("Atrasada 17 dias")).toBeTruthy();
    expect(screen.getByText("Prenhez Imperatriz × Landau").closest("li")?.className).toContain("atrasado");
  });

  it("prenhez com receptora conosco leva à receptora em vez de registrar nascimento", async () => {
    montar();
    const cartao = (await screen.findByText("Prenhez Aurora × Kayak")).closest("li")!;
    expect(within(cartao).getByRole("button", { name: "Ver receptora R-204" })).toBeTruthy();
    expect(within(cartao).queryByRole("button", { name: "Registrar nascimento" })).toBeNull();
  });

  it("registrar nascimento envia o destino e a herança", async () => {
    const api = montar();
    const cartao = (await screen.findByText("Prenhez Imperatriz × Landau")).closest("li")!;
    fireEvent.click(within(cartao).getByRole("button", { name: "Registrar nascimento" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Brinco *"), { target: { value: "BV 0412" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar nascimento" }));
    await waitFor(() => expect(api.nascimento).toHaveBeenCalledWith("at-1", expect.objectContaining({ sexo: "F", destino: { onde: "SITIO", brinco: "BV 0412", registro: null }, dono: { modo: "HERDAR" } })));
  });

  it("registrar perda pede o motivo", async () => {
    const api = montar();
    const cartao = (await screen.findByText("Prenhez Imperatriz × Landau")).closest("li")!;
    fireEvent.click(within(cartao).getByRole("button", { name: "Registrar perda" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar perda" }));
    await waitFor(() => expect(api.perda).toHaveBeenCalledWith("at-1", expect.objectContaining({ motivo: "Aborto" })));
  });
});

it("prenhez concluída mostra a cria e não fala de sócios atuais", async () => {
  const api = {
    listar: vi.fn().mockResolvedValue({ itens: [base({ situacao: "CONCLUIDO", condominioId: null, nossaParte: "100", socios: [], prazo: null, encerradoEm: "2026-12-01", cria: { animalId: "c1", nome: "Animal SMK-CRIA1" } })], contagem }),
    nascimento: vi.fn(), perda: vi.fn(), opcoes: vi.fn(),
  };
  render(<GeneticaModulo podeLancar verValores api={api} />);
  fireEvent.click(await screen.findByRole("button", { name: /Concluídas/ }));
  const cartao = (await screen.findByText("Prenhez Imperatriz × Landau")).closest("li")!;
  expect(within(cartao).getByText("Animal SMK-CRIA1")).toBeTruthy();
  expect(within(cartao).queryByText("Só nós")).toBeNull();
  expect(within(cartao).getByText("Nascimento").closest("li")?.className).toBe("feito");
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../lib/controles.fixture";
import type { AtivoGenetico, ContagemAtivos } from "./api";
import { alterarControle } from "../lib/controles.fixture";
import { GeneticaModulo } from "./Genetica";

afterEach(cleanup);
const base = (extra: Partial<AtivoGenetico>): AtivoGenetico => ({
  id: "at-1", tipo: "PRENHEZ", situacao: "PENDENTE", descricao: "Prenhez Imperatriz × Landau", doadora: "Imperatriz", touro: "Landau",
  origem: { leilao: "Três Rios", lote: "31", data: "2026-03-26" }, origemAtivo: null,
  local: { tipo: "FORA", nome: "João Batista" }, previsao: "2026-11-14", sexoPrevisto: "F",
  prazo: { atrasada: true, diasAtraso: 17, diasParaParto: -17 },
  condominioId: "cond-1", nossaParte: "50", socios: [{ nome: "Nós", parceiroId: null, percentual: "50", propria: true }, { nome: "João Batista", parceiroId: "joao", percentual: "50", propria: false }],
  cria: null, encerradoEm: null, motivoEncerramento: null, investido: "75600.00",
  quantidade: 1, disponivel: 1, estadoEmbrioes: null, laboratorio: null, gerados: 0, material: null,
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
    resultado: vi.fn(), transferencia: vi.fn(), recebimento: vi.fn(),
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
    nascimento: vi.fn(), perda: vi.fn(), resultado: vi.fn(), transferencia: vi.fn(), recebimento: vi.fn(), opcoes: vi.fn(),
  };
  render(<GeneticaModulo podeLancar verValores api={api} />);
  fireEvent.click(await screen.findByRole("button", { name: /Concluídas/ }));
  const cartao = (await screen.findByText("Prenhez Imperatriz × Landau")).closest("li")!;
  expect(within(cartao).getByText("Animal SMK-CRIA1")).toBeTruthy();
  expect(within(cartao).queryByText("Só nós")).toBeNull();
  expect(within(cartao).getByText("Nascimento").closest("li")?.className).toBe("feito");
});

describe("aspirações e embriões", () => {
  const aspiracao = base({ id: "asp-1", tipo: "ASPIRACAO", descricao: "Aspiração Tiffany × livre acasalamento", touro: null, previsao: "2026-12-18", prazo: null, laboratorio: "In Vitro Brasil", local: { tipo: "FORA", nome: "In Vitro Brasil" } });
  const lote = base({ id: "lote-1", tipo: "EMBRIOES", descricao: "Embriões Greta × Landau", previsao: null, prazo: null, quantidade: 20, disponivel: 9, estadoEmbrioes: "VITRIFICADO", laboratorio: "Canto Porto", local: { tipo: "FORA", nome: "Canto Porto" } });
  function montarTipo(itens: AtivoGenetico[]) {
    const api = {
      listar: vi.fn().mockResolvedValue({ itens, contagem: { PRENHEZ: { total: 0, atrasadas: 0 }, ASPIRACAO: { total: 1 }, EMBRIOES: { total: 9, lotes: 1 } } }),
      nascimento: vi.fn(), perda: vi.fn(), resultado: vi.fn().mockResolvedValue({ prenhezes: ["p"], loteId: "l" }), transferencia: vi.fn().mockResolvedValue({ prenhezes: ["p"], disponivel: 5 }),
      recebimento: vi.fn().mockResolvedValue({ materialId: "m", produtoId: "p", quantidade: 9 }),
      opcoes: vi.fn().mockResolvedValue({ parceiros: [{ id: "joao", nome: "João Batista", papeis: ["SOCIO_CONDOMINIO"] }], centrosCusto: [], categorias: [{ id: "cat-insumo", nome: "Insumos", usoGenetico: false }, { id: "cat-emb", nome: "Sêmen e embriões", usoGenetico: false }] }),
    };
    render(<GeneticaModulo podeLancar verValores api={api} />);
    return api;
  }

  it("registrar resultado da aspiração: pede o touro no livre acasalamento e envia frescos e vitrificados", async () => {
    const api = montarTipo([aspiracao]);
    fireEvent.click(await screen.findByRole("tab", { name: /Aspirações/ }));
    const cartao = (await screen.findByText("Aspiração Tiffany × livre acasalamento")).closest("li")!;
    fireEvent.click(within(cartao).getByRole("button", { name: "Registrar resultado" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Touro usado *"), { target: { value: "Landau" } });
    fireEvent.change(within(dialogo).getByLabelText("Viáveis *"), { target: { value: "8" } });
    fireEvent.change(within(dialogo).getByLabelText("Transferidos a fresco"), { target: { value: "3" } });
    fireEvent.change(within(dialogo).getByLabelText("Vitrificados"), { target: { value: "5" } });
    await alterarControle(within(dialogo).getByRole("combobox", { name: "Com quem estão as receptoras" }), { target: { value: "joao" } });
    expect(within(dialogo).getByText(/3 prenhezes/)).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar resultado" }));
    await waitFor(() => expect(api.resultado).toHaveBeenCalledWith("asp-1", expect.objectContaining({
      touro: { novo: { nome: "Landau", registro: null } }, viaveis: 8,
      frescos: { quantidade: 3, custodianteId: "joao", previsaoParto: null }, vitrificados: { quantidade: 5, local: "In Vitro Brasil" }, dono: { modo: "HERDAR" },
    })));
  });

  it("transferir embriões do lote para receptoras de terceiros", async () => {
    const api = montarTipo([lote]);
    fireEvent.click(await screen.findByRole("tab", { name: /Embriões/ }));
    const cartao = (await screen.findByText("Embriões Greta × Landau")).closest("li")!;
    expect(within(cartao).getByText("9 de 20")).toBeTruthy();
    fireEvent.click(within(cartao).getByRole("button", { name: "Transferir" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Quantidade *"), { target: { value: "4" } });
    await alterarControle(within(dialogo).getByRole("combobox", { name: "Com quem estão as receptoras" }), { target: { value: "joao" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Transferir" }));
    await waitFor(() => expect(api.transferencia).toHaveBeenCalledWith("lote-1", expect.objectContaining({ quantidade: 4, custodianteId: "joao", dono: { modo: "HERDAR" } })));
  });

  it("receber o lote no sítio: explica a entrada sem valor e envia a data e a categoria de material genético", async () => {
    const api = montarTipo([lote]);
    fireEvent.click(await screen.findByRole("tab", { name: /Embriões/ }));
    const cartao = (await screen.findByText("Embriões Greta × Landau")).closest("li")!;
    fireEvent.click(within(cartao).getByRole("button", { name: "Receber no sítio" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText(/sem valor/)).toBeTruthy();
    expect(within(dialogo).getByText(/9 embriões/)).toBeTruthy();
    await waitFor(() => expect((within(dialogo).getByRole("combobox", { name: "Categoria do produto" }) as HTMLSelectElement).value).toBe("cat-emb"));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Receber no sítio" }));
    await waitFor(() => expect(api.recebimento).toHaveBeenCalledWith("lote-1", expect.objectContaining({ categoriaId: "cat-emb" })));
    expect(await screen.findByText(/estoque do sítio/i, { selector: "[role=status]" })).toBeTruthy();
  });

  it("lote recebido e todo usado na TE sai dos pendentes", async () => {
    montarTipo([{ ...lote, quantidade: 3, disponivel: 0, local: { tipo: "SITIO", nome: "Estoque do sítio", receptoraId: null }, material: { id: "mat-1", nome: "Embrião Greta × Landau" } }]);
    fireEvent.click(await screen.findByRole("tab", { name: /Embriões/ }));
    expect(await screen.findByText("Nenhum lote com embriões disponíveis.")).toBeTruthy();
  });

  it("lote com um embrião usado e um disponível: singular", async () => {
    montarTipo([{ ...lote, quantidade: 2, disponivel: 1, local: { tipo: "SITIO", nome: "Estoque do sítio", receptoraId: null }, material: { id: "mat-1", nome: "Embrião Greta × Landau" } }]);
    fireEvent.click(await screen.findByRole("tab", { name: /Embriões/ }));
    const cartao = (await screen.findByText("Embriões Greta × Landau")).closest("li")!;
    expect(within(cartao).getByText("1 disponível")).toBeTruthy();
    expect(within(cartao).getByText("1 usado")).toBeTruthy();
  });

  it("lote no estoque do sítio: sem transferir nem receber de novo; a TE é em Pecuária", async () => {
    montarTipo([{ ...lote, local: { tipo: "SITIO", nome: "Estoque do sítio", receptoraId: null }, laboratorio: "Estoque do sítio", disponivel: 7, material: { id: "mat-1", nome: "Embrião Greta × Landau" } }]);
    fireEvent.click(await screen.findByRole("tab", { name: /Embriões/ }));
    const cartao = (await screen.findByText("Embriões Greta × Landau")).closest("li")!;
    expect(within(cartao).getByText("No estoque do sítio")).toBeTruthy();
    expect(within(cartao).getByText("Para usar numa receptora nossa, registre a TE em Pecuária e escolha “Embrião Greta × Landau”. A cria herda os sócios do lote.")).toBeTruthy();
    expect(within(cartao).getByText("7 disponíveis")).toBeTruthy();
    expect(within(cartao).getByText("13 usados")).toBeTruthy();
    expect(within(cartao).queryByRole("button", { name: "Transferir" })).toBeNull();
    expect(within(cartao).queryByRole("button", { name: "Receber no sítio" })).toBeNull();
  });
});

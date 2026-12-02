// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormMaterialGenetico } from "./FormMaterialGenetico";
import { criarMaterialGenetico, editarMaterialGenetico, listarGenitores } from "../api";
import type { GenitorDTO, MaterialGeneticoDTO } from "../types";

vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  criarMaterialGenetico: vi.fn(), editarMaterialGenetico: vi.fn(), listarGenitores: vi.fn(),
}));
const material: MaterialGeneticoDTO = {
  id: "m1", nome: "Embrião da central", ativo: true, tipo: "EMBRIAO", tipoSemen: null,
  touro: null, doadora: null, observacao: null, produto: null, produtos: [], saldo: 0,
};
const doadora: GenitorDTO = { id: "doadora-ext", sexo: "F", nome: "Estrela", codigo: null, fornecedor: null, fornecedorId: null, observacao: null, ativo: true, composicao: [], composicaoRotulo: "", filhos: 0 };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarGenitores).mockResolvedValue([doadora]);
  vi.mocked(criarMaterialGenetico).mockResolvedValue(material);
  vi.mocked(editarMaterialGenetico).mockResolvedValue(material);
});
afterEach(cleanup);

describe("Catálogo de material genético", () => {
  it("cadastra sêmen sexado com nome próprio e filiação desconhecida", async () => {
    const onSalvo = vi.fn();
    render(<FormMaterialGenetico material={null} propriedadeId={3} onSalvo={onSalvo} onFechar={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome do material genético/), { target: { value: "Lote da central" } });
    fireEvent.click(screen.getByRole("radio", { name: "Sexado para fêmea" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar no catálogo" }));
    await waitFor(() => expect(criarMaterialGenetico).toHaveBeenCalledWith({
      nome: "Lote da central", tipo: "SEMEN", tipoSemen: "SEXADO_FEMEA", touro: null, doadora: null, observacao: null,
    }, 3));
    expect(onSalvo).toHaveBeenCalledWith(material);
  });

  it("preserva a sexagem desconhecida ao editar a observação", async () => {
    render(<FormMaterialGenetico material={{ ...material, tipo: "SEMEN", tipoSemen: null }} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Observação"), { target: { value: "Documento conferido" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(editarMaterialGenetico).toHaveBeenCalledWith(material.id, expect.objectContaining({ tipoSemen: null, observacao: "Documento conferido" })));
  });

  it("permite completar uma filiação usando o seletor do registro animal", async () => {
    render(<FormMaterialGenetico material={material} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Selecionar doadora/ }));
    fireEvent.click(screen.getByRole("button", { name: "Genitores externos" }));
    fireEvent.click(await screen.findByRole("radio", { name: /Estrela/ }));
    fireEvent.click(screen.getByRole("button", { name: "Usar como doadora" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(editarMaterialGenetico).toHaveBeenCalledWith(material.id, expect.objectContaining({
      nome: material.nome, doadora: { tipo: "EXTERNO", id: doadora.id },
    })));
  });
});

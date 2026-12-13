// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MovimentoEstoqueModal } from "./MovimentoEstoqueModal";

const listar = vi.hoisted(() => vi.fn());
const estornar = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ listarMovimentos: listar, estornarBaixaEstoque: estornar }));
vi.mock("./navegacao", async original => ({ ...(await original<typeof import("./navegacao")>()), podeDarBaixaEstoque: () => true }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("detalhe do movimento de estoque", () => {
  it("mostra quantidade, custo, origem e lotes de estoque sem sair da tela", async () => {
    listar.mockResolvedValue({ total: 1, itens: [{ id: "m1", seq: 472, produtoId: "p1", produto: "Bicarbonato", tipo: "ENTRADA", origem: "COMPRA", status: "CONFIRMADO", data: "2026-11-04", quantidade: 3000, custoUnitario: 3, valorTotal: 9000, fornecedor: "Cooperativa", observacao: null, centrosCusto: [{ id: "c", nome: "Produção leiteira" }], partidas: [{ partidaId: "l1", codigo: "LOTE-1", validade: "2027-01-10", quantidade: "3000" }], operacaoId: "o1", operacaoNumero: 12, reversaoDeId: null, materialGeneticoId: null, vinculo: null }] });
    render(<MovimentoEstoqueModal movimentoId="m1" propriedadeId={1} unidade="kg" onFechar={() => {}} />);
    expect(await screen.findByText("Entrada #472 · Bicarbonato")).toBeTruthy();
    expect(screen.getByText("+3.000 kg")).toBeTruthy();
    expect(screen.getByText("Compra · operação #12")).toBeTruthy();
    expect(screen.getByText("LOTE-1")).toBeTruthy();
    expect(screen.getByText("Validade 10/01/2027")).toBeTruthy();
    expect(listar).toHaveBeenCalledWith({ movimentoId: "m1", propriedadeId: 1 });
  });

  it("preserva nome canônico do lote, dados da baixa e autoria separada da pessoa vinculada após estorno", async () => {
    const movimento = {
      id: "m1", seq: 472, produtoId: "p1", produto: "Bicarbonato", tipo: "SAIDA", origem: "PERDA", status: "CONFIRMADO",
      propriedadeId: 1, data: "2026-11-04", quantidade: 3, custoUnitario: null, valorTotal: null, centrosCusto: [],
      partidas: [{ partidaId: "l1", nome: "Armário A", codigo: "LOTE-7853fea9-bd2b-407f-9851-ae8dac7c8dca", validade: null, quantidade: "3" }],
      baixaManual: { modo: "POR_SITIO", tipo: "PERDA", justificativa: "Embalagens danificadas", unidadeInformada: "BASE", unidadeEstoque: "KG",
        quantidadeInformada: "3", saldoApos: "13", motivoPerda: "AVARIA", pessoaVinculada: "Maria Lima", registradoPor: { id: 2, nome: "Ana Souza" },
        registradoEm: "2026-11-04T14:33:00Z" },
    };
    listar.mockResolvedValueOnce({ total: 1, itens: [movimento] })
      .mockResolvedValue({ total: 1, itens: [{ ...movimento, estorno: { id: "m2" }, status: "REVERTIDO" }] });
    estornar.mockResolvedValue({ id: "m2" });
    const onEstornado = vi.fn();
    render(<MovimentoEstoqueModal movimentoId="m1" propriedadeId={1} nomeSitio={() => "Rio Novo"} onEstornado={onEstornado} onFechar={() => {}} />);
    expect(await screen.findByText("Armário A")).toBeTruthy();
    expect(screen.getByText("Validade não informada")).toBeTruthy();
    for (const valor of ["13 kg", "Avaria", "Rio Novo", "Embalagens danificadas", "Maria Lima", "Ana Souza"]) expect(screen.getByText(valor)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Estornar baixa" }));
    fireEvent.change(screen.getByLabelText("Motivo do estorno"), { target: { value: "  Registro em duplicidade  " } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar estorno" }));
    await waitFor(() => expect(onEstornado).toHaveBeenCalledOnce());
    expect(estornar).toHaveBeenCalledWith("m1", "Registro em duplicidade", 1);
    expect(await screen.findByText("Estornado")).toBeTruthy();
    expect(screen.getByText("Maria Lima")).toBeTruthy();
  });
});

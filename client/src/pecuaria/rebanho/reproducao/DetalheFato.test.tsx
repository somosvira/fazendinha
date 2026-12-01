// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DetalheFato } from "./DetalheFato";
afterEach(cleanup);

it.each(["DOCUMENTADA", "SERVICO", "ESTOQUE"])("interpreta o nome comercial no retrato anterior do material de origem %s", origemMaterial => {
  render(<DetalheFato fato={{
    id: "t", animalId: "receptora", data: "2026-12-01", grupo: "Tentativa", tipo: "TE", origemMaterial,
    geneticaSnapshot: { material: { id: "m", tipo: "EMBRIAO", produtoId: "p", nomeProduto: "Embrião da central" },
      pai: { id: "touro", nome: null, externo: false }, receptoraId: "receptora" },
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("Embrião da central")).toBeTruthy();
  expect(screen.getByText("Animal da fazenda")).toBeTruthy();
  expect(Boolean(screen.queryByText("Produto utilizado"))).toBe(origemMaterial === "ESTOQUE");
  expect(Boolean(screen.queryByText("Material no estoque"))).toBe(origemMaterial === "ESTOQUE");
});

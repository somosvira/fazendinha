// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { UsoProdutoDietas } from "./UsoProdutoDietas";

const mocks = vi.hoisted(() => ({ visao: vi.fn(), dietas: vi.fn(), estoqueLeite: vi.fn() }));
vi.mock("./api", () => ({ consultarVisaoNutricional: mocks.visao, listarDietas: mocks.dietas, consultarEstoqueLeiteNutricional: mocks.estoqueLeite }));
afterEach(cleanup);

const lote = (id: string, sitio: number, animais: number, dietaId: string | null) => ({ lote: { id, nome: id, propriedadeId: sitio, animaisAtivos: animais, propriedade: { id: sitio, nome: `Sítio ${sitio}` } }, vigente: dietaId ? { id: `v-${id}`, desde: "2026-10-01", ate: null, dieta: { id: dietaId, nome: dietaId, versao: 2 } } : null });

describe("uso do produto nas dietas", () => {
  it("soma o consumo dos lotes do sítio que usam o produto e diz para quantos dias o saldo dá", async () => {
    mocks.visao.mockResolvedValue({ verValores: true, lotes: [lote("Lactantes", 1, 10, "lactacao"), lote("Secas", 1, 5, null), lote("Outro sítio", 2, 50, "lactacao"), lote("Novilhas", 1, 4, "crescimento")] });
    mocks.dietas.mockResolvedValue([{ id: "lactacao", itens: [{ produtoId: "silagem", quantidadeCabecaDia: "10", unidade: "KG" }] }, { id: "crescimento", itens: [{ produtoId: "racao", quantidadeCabecaDia: "2", unidade: "KG" }] }]);
    render(<UsoProdutoDietas produtoId="silagem" propriedadeId={1} saldo={1000} unidade="kg" />);
    expect(await screen.findAllByText("Lactantes")).toBeTruthy();
    // Só Lactantes no sítio 1 usa a silagem: 10 × 10 = 100 kg/dia; 1.000 kg dão 10 dias.
    expect(screen.getByText("100 kg/dia")).toBeTruthy();
    expect(screen.getByText("10 dias")).toBeTruthy();
    expect(screen.queryByText("Outro sítio")).toBeNull();
    expect(screen.queryByText("Novilhas")).toBeNull();
  });
  it("não aparece quando nenhuma dieta usa o produto", async () => {
    mocks.visao.mockResolvedValue({ verValores: true, lotes: [lote("Lactantes", 1, 10, "lactacao")] });
    mocks.dietas.mockResolvedValue([{ id: "lactacao", itens: [] }]);
    const { container } = render(<UsoProdutoDietas produtoId="silagem" saldo={10} unidade="kg" />);
    await vi.waitFor(() => expect(container.querySelector(".produto-ficha-dietas")).toBeNull());
  });
});

it("usa todas as dietas com acesso ao saldo compartilhado e abre cada lote no sítio de origem", async () => {
  mocks.visao.mockResolvedValue({ verValores: false, lotes: [lote("Lactantes", 1, 10, "lactacao"), lote("Recria", 2, 10, "lactacao")] });
  mocks.dietas.mockResolvedValue([{ id: "lactacao", itens: [{ produtoId: "silagem", quantidadeCabecaDia: "10", unidade: "KG" }] }]);
  render(<UsoProdutoDietas produtoId="silagem" propriedadeId={null} saldo={1000} unidade="kg" />);
  expect(await screen.findByText("200 kg/dia")).toBeTruthy();
  expect(screen.getByText("5 dias")).toBeTruthy();
  expect(mocks.visao).toHaveBeenCalledWith(true);
  expect(screen.getByRole("link", { name: "Recria" }).getAttribute("href")).toContain("propriedadeId=2");
});

it("mostra leite elegível local sem atribuir o saldo físico da fazenda ao sítio sem origem", async () => {
  mocks.visao.mockResolvedValue({ verValores: false, lotes: [lote("Lactantes", 1, 10, "lactacao"), lote("Recria", 2, 10, "lactacao")] });
  mocks.dietas.mockResolvedValue([{ id: "lactacao", usaLeiteProprio: true, itens: [{ produtoId: "leite", quantidadeCabecaDia: "2", unidade: "L" }] }]);
  mocks.estoqueLeite.mockResolvedValue({
    produtoIds: ["leite"], itens: [{ produtoId: "leite", propriedadeId: 1, saldo: 100, valor: null }],
    produtosPorSitio: [{ propriedadeId: 1, produtoIds: ["leite"] }],
    saldosPorSitio: [{ propriedadeId: 1, saldo: 100, valor: null }],
  });
  render(<UsoProdutoDietas produtoId="leite" propriedadeId={null} saldo={500} unidade="L" />);
  const lista = within(await screen.findByRole("list", { name: "Cobertura pelo leite elegível no sítio" }));
  expect(lista.getByText("5 dias")).toBeTruthy();
  expect(lista.getByText("Sem origem V5 no sítio")).toBeTruthy();
  expect(lista.getByText("Sítio 2").closest("li")?.textContent).toContain("0 L elegíveis");
  expect(screen.queryByText("25 dias")).toBeNull();
});

it("mostra o saldo e o consumo de todos os leites elegíveis no sítio, mantendo a ficha no produto escolhido", async () => {
  mocks.visao.mockResolvedValue({ verValores: false, lotes: [lote("Lactantes", 1, 10, "d1"), lote("Recria", 1, 5, "d2")] });
  mocks.dietas.mockResolvedValue([
    { id: "d1", usaLeiteProprio: true, itens: [{ produtoId: "leite-A", quantidadeCabecaDia: "2", unidade: "L" }] },
    { id: "d2", usaLeiteProprio: true, itens: [{ produtoId: "leite-B", quantidadeCabecaDia: "2", unidade: "L" }] },
  ]);
  mocks.estoqueLeite.mockResolvedValue({
    produtoIds: ["leite-A", "leite-B"],
    itens: [
      { produtoId: "leite-A", propriedadeId: 1, saldo: 0, valor: null },
      { produtoId: "leite-B", propriedadeId: 1, saldo: 90, valor: null },
    ],
    produtosPorSitio: [{ propriedadeId: 1, produtoIds: ["leite-A", "leite-B"] }],
    saldosPorSitio: [{ propriedadeId: 1, saldo: 90, valor: null }],
  });
  render(<UsoProdutoDietas produtoId="leite-A" propriedadeId={null} saldo={0} unidade="L" />);
  const lista = within(await screen.findByRole("list", { name: "Cobertura pelo leite elegível no sítio" }));
  expect(lista.getByText("3 dias")).toBeTruthy();
  expect(lista.getByText("Sítio 1").closest("li")?.textContent).toContain("90 L elegíveis · 30 L/dia");
  expect(screen.getByText("20 L/dia")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Lactantes" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Recria" })).toBeNull();
});

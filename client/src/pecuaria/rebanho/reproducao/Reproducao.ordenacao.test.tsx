// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Reproducao } from "./Reproducao";
// Transforma a rotina antes de medir as interações do teste com o DOM.
import "./ConteudoReproducao";
import { obterReproducao, type AnimalReprodutivo, type PainelReprodutivo } from "./api";
import { setPropriedadeAtiva } from "../../../propriedadeScope";

vi.mock("./api", () => ({ obterReproducao: vi.fn() }));
vi.mock("./AcoesReprodutivas", () => ({ AcoesReprodutivas: () => null }));
vi.mock("./Exposicoes", () => ({ Exposicoes: () => null }));
vi.mock("./DetalheFato", () => ({ DetalheFato: ({ fato }: { fato: { id: string } }) => <p>Origem de {fato.id}</p> }));
vi.mock("./FormReproducao", () => ({ FormReproducao: ({ animalInicial }: { animalInicial: string }) => <p>Avaliação de {animalInicial}</p> }));

function matriz(id: string, alteracoes: Partial<AnimalReprodutivo> = {}): AnimalReprodutivo {
  return { animalId: id, brinco: `M-${id}`, nome: `Matriz ${id}`, situacao: "VAZIA", partos: Number(id), tentativasCiclo: 0, gestacao: null, restricoes: [], ...alteracoes };
}
const painel: PainelReprodutivo = {
  animais: [
    matriz("3", { partos: 10, situacao: "GESTANTE", gestacao: { id: "g3", status: "VALIDO", previsaoParto: "2027-02-01" } }),
    matriz("2", { restricoes: [{ id: "r2", animalId: "2", tipo: "SANITARIA", motivo: "Zoonose" }] }),
    matriz("1", { situacao: "GESTANTE", gestacao: { id: "g1", status: "VALIDO", previsaoParto: "2026-12-31" } }),
  ],
  tentativas: [{ id: "t1", animalId: "1", data: "2026-12-31", observacao: "Ágata" }],
  avaliacoes: [{ id: "a3", animalId: "3", data: "2027-02-01", resultado: "POSITIVO", observacao: "Zebra" }],
  partos: [{ id: "p2", animalId: "2", data: "2027-01-15", observacao: "Égua" }],
  restricoes: [{ id: "r2", animalId: "2", tipo: "SANITARIA", motivo: "Bloqueio" }],
};
const ciclos = () => within(screen.getByRole("table", { name: "Animais e ciclos reprodutivos" }));
const historico = () => within(screen.getByRole("table", { name: "Histórico reprodutivo" }));
function valores(tabela: ReturnType<typeof ciclos>, coluna: number) {
  return tabela.getAllByRole("row").slice(1).map(linha => within(linha).getAllByRole("cell")[coluna].textContent?.trim());
}

beforeEach(() => {
  vi.clearAllMocks();
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=ciclos&visao=historico&sitio=7");
  vi.mocked(obterReproducao).mockResolvedValue(painel);
});
afterEach(() => { cleanup(); setPropriedadeAtiva(null); });

it("ordena ciclos e previsões cronologicamente, conserva filtro e ação de avaliação", async () => {
  render(<Reproducao podeLancar />);
  fireEvent.click(await screen.findByRole("button", { name: "Ciclos e registros por animal" }));
  await screen.findByRole("table", { name: "Animais e ciclos reprodutivos" });
  expect(valores(ciclos(), 0)).toEqual(["M-3 Matriz 3", "M-2 Matriz 2", "M-1 Matriz 1"]);
  expect(ciclos().getByRole("columnheader", { name: "Animal" }).getAttribute("aria-sort")).toBeNull();
  fireEvent.click(ciclos().getByRole("columnheader", { name: "Ciclo" }));
  expect(valores(ciclos(), 0)).toEqual(["M-1 Matriz 1", "M-2 Matriz 2", "M-3 Matriz 3"]);
  fireEvent.click(ciclos().getByRole("columnheader", { name: "Gestação" }));
  expect(valores(ciclos(), 0)).toEqual(["M-1 Matriz 1", "M-3 Matriz 3", "M-2 Matriz 2"]);
  fireEvent.click(ciclos().getByRole("columnheader", { name: "Gestação" }));
  expect(valores(ciclos(), 0)).toEqual(["M-3 Matriz 3", "M-1 Matriz 1", "M-2 Matriz 2"]);
  expect(ciclos().getByRole("columnheader", { name: "Gestação" }).getAttribute("aria-sort")).toBe("descending");
  fireEvent.click(ciclos().getByRole("button", { name: "Filtrar por situação" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Gestante" }));
  fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
  expect(valores(ciclos(), 0)).toEqual(["M-3 Matriz 3", "M-1 Matriz 1"]);
  expect(ciclos().getByRole("columnheader", { name: "Gestação" }).getAttribute("aria-sort")).toBe("descending");
  expect(new URLSearchParams(location.search).get("situacao")).toBe("GESTANTE");
  expect(new URLSearchParams(location.search).get("reproCiclosOrdemCampo")).toBe("gestacao");
  fireEvent.click(within(ciclos().getByRole("row", { name: /M-1 Matriz 1/ })).getByRole("button", {name: "Avaliar"}));
  expect(await screen.findByText("Avaliação de 1")).toBeTruthy();
});

it("mantém a ordem padrão do histórico até clicar, ordena datas e registros e abre o evento correto", async () => {
  render(<Reproducao podeLancar={false} />);
  await screen.findByRole("table", { name: "Histórico reprodutivo" });
  expect(valores(historico(), 0)).toEqual(["01/02/2027", "15/01/2027", "31/12/2026", "—"]);
  fireEvent.click(historico().getByRole("columnheader", { name: "Data" }));
  expect(valores(historico(), 0)).toEqual(["31/12/2026", "15/01/2027", "01/02/2027", "—"]);
  fireEvent.click(historico().getByRole("columnheader", { name: "Data" }));
  expect(historico().getByRole("columnheader", { name: "Data" }).getAttribute("aria-sort")).toBe("descending");
  expect(valores(historico(), 0)).toEqual(["01/02/2027", "15/01/2027", "31/12/2026", "—"]);
  fireEvent.click(historico().getByRole("columnheader", { name: "Registro" }));
  expect(valores(historico(), 3)).toEqual(["Ágata", "Bloqueio", "Égua", "Zebra"]);
  expect(new URLSearchParams(location.search).get("reproHistoricoOrdemCampo")).toBe("observacao");
  expect(new URLSearchParams(location.search).get("reproCiclosOrdemCampo")).toBeNull();
  expect(screen.queryByRole("table", { name: "Animais e ciclos reprodutivos" })).toBeNull();
  fireEvent.click(historico().getByRole("row", { name: /31\/12\/2026.*Ágata/ }));
  expect(await screen.findByText("Origem de t1")).toBeTruthy();
});

it("abre nas últimas movimentações, busca em todas as páginas e preserva a consulta dos animais", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=historico&sitio=7&q=outro&situacao=VAZIA");
  vi.mocked(obterReproducao).mockResolvedValue({
    ...painel, restricoes: [],
    tentativas: Array.from({ length: 30 }, (_, i) => ({
      id: "t" + i, animalId: "1", data: "2026-11-" + String(i + 1).padStart(2, "0"), tipo: "IA", observacao: "Serviço " + (i + 1)
    })),
  });
  render(<Reproducao podeLancar={false} />);
  await screen.findByRole("table", { name: "Histórico reprodutivo" });
  expect(screen.getByRole("tab", { name: "Histórico" }).getAttribute("aria-selected")).toBe("true");
  expect(historico().getByRole("columnheader", { name: "Data" }).getAttribute("aria-sort")).toBe("descending");
  expect(valores(historico(), 0)).toHaveLength(25);
  expect(valores(historico(), 0)[0]).toBe("01/02/2027");
  const busca = screen.getByRole("searchbox", { name: "Buscar movimentações" });
  fireEvent.change(busca, { target: { value: "servico 2" } });
  expect(valores(historico(), 0)).toHaveLength(11);
  expect(valores(historico(), 0).at(-1)).toBe("02/11/2026");
  expect(new URLSearchParams(location.search).get("q")).toBe("outro");
  fireEvent.change(busca, { target: { value: "Matriz 3" } });
  expect(valores(historico(), 0)).toEqual(["01/02/2027"]);
  fireEvent.change(busca, { target: { value: "Inseminação" } });
  expect(valores(historico(), 0)).toHaveLength(25);
});

it("localiza o parto avulso pelo brinco e nome da matriz transferida", async () => {
  vi.mocked(obterReproducao).mockResolvedValue({
    ...painel, animais: [matriz("1")], avaliacoes: [], restricoes: [], gestacoes: [],
    identidadesHistoricas: [{ id: "2", brinco: "B-140", nome: "Dália" }],
  });
  render(<Reproducao podeLancar={false} />);
  await screen.findByRole("table", { name: "Histórico reprodutivo" });
  expect(valores(historico(), 1)[0]).toContain("B-140");
  expect(valores(historico(), 1)[0]).toContain("Dália");
  const busca = screen.getByRole("searchbox", { name: "Buscar movimentações" });
  for (const value of ["b-140", "dalia"]) {
    fireEvent.change(busca, { target: { value } });
    expect(valores(historico(), 2)).toEqual(["Parto"]);
  }
});

it("desempata pela inclusão, sinaliza anulação e não duplica encerramento documentado pelo parto", async () => {
  vi.mocked(obterReproducao).mockResolvedValue({
    ...painel, restricoes: [], avaliacoes: [],
    tentativas: [{ id: "t1", tipo: "TE", data: "2027-01-15", animalId: "1", status: "ANULADO", criadoEm: "2027-01-15T14:00:00Z" }],
    partos: [{ ...painel.partos[0], status: "VALIDO", gestacaoId: "g", criadoEm: "2027-01-15T16:00:00Z" }],
    gestacoes: [{ id: "g", animalId: "2", status: "VALIDO", confirmadaEm: "2026-06-22", encerradaEm: "2027-01-15", tipoEncerramento: "PARTO" }],
  });
  render(<Reproducao podeLancar={false} />);
  await screen.findByRole("table", { name: "Histórico reprodutivo" });
  expect(valores(historico(), 0)).toEqual(["15/01/2027", "15/01/2027", "22/06/2026"]);
  expect(valores(historico(), 2)[0]).toBe("Parto");
  expect(historico().getByText("Anulado")).toBeTruthy();
  expect(historico().getByText("Gestação confirmada")).toBeTruthy();
});

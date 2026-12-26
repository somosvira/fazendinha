// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PlanilhaPartoColetivo } from "./ModalPartoManejo";
import { listarPartosDeclarados } from "./maternidade-api";

vi.mock("./maternidade-api", async importar => ({
  ...(await importar<typeof import("./maternidade-api")>()),
  consultarContextoParto: async () => ({ situacao: "DESCONHECIDA", tentativas: [] }),
  listarPartosDeclarados: vi.fn(async () => []),
}));
vi.mock("../api", async importar => ({ ...(await importar<typeof import("../api")>()), listarLotes: async () => [] }));
vi.mock("../../../api/propriedadesConhecidas", () => ({ usePropriedadesConhecidas: () => [] }));
vi.mock("../components/CampoResponsavel", async importar => ({ ...(await importar<typeof import("../components/CampoResponsavel")>()), CampoResponsavel: () => null }));
vi.mock("../bezerreiro/useSugestaoBezerreiro", () => ({ useSugestaoBezerreiro: () => ({ perfis: [], carregando: false, erro: "" }), AjudaDestinoBezerreiro: () => null }));
vi.mock("../../../lib/hoje", async importar => ({ ...(await importar<typeof import("../../../lib/hoje")>()), getHojeISO: () => "2026-12-19" }));

afterEach(cleanup);
const mudar = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const colar = (el: HTMLElement, texto: string) => fireEvent.paste(el, { clipboardData: { getData: () => texto } });

async function abrir() {
  const animais = [{ animalId: "a", brinco: "A-01" }, { animalId: "b", brinco: "B-02" }];
  await act(async () => { render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>); });
  const [a, b] = animais.map(a => within(screen.getByRole("rowgroup", { name: a.brinco })));
  return { a, b, quantidade: a.getByLabelText("Quantidade de crias") as HTMLSelectElement };
}

it("começa em 1 sem iniciar o parto e inclui até 10 crias antes de informar o desfecho", async () => {
  const { a, b, quantidade } = await abrir();
  expect(quantidade.value).toBe("1");
  expect(quantidade.options).toHaveLength(10);
  expect(a.getByText("Sem lançamento")).toBeTruthy();
  expect(a.getByLabelText("Retirar A-01 da seleção").textContent).toBe("");
  const cabecalhos = screen.getAllByRole("columnheader");
  expect(cabecalhos.slice(0, 4).map(c => c.textContent?.trim())).toEqual(["Matriz", "Status", "Crias", "Desfecho do parto *"]);
  expect(cabecalhos[2].hasAttribute("data-inicio")).toBe(true);
  mudar(quantidade, "10");
  expect(a.getAllByLabelText("Desfecho do parto")).toHaveLength(10);
  expect(a.queryByLabelText("Adicionar cria")).toBeNull();
  expect(a.getByLabelText("Limpar").getAttribute("title")).toBe("Limpar linha");
  for (const campo of a.getAllByLabelText("Desfecho do parto")) {
    expect(campo.closest("td")?.cellIndex).toBe(3);
    expect(Array.from(campo.closest("tr")!.cells).reduce((n, td) => n + td.colSpan, 0)).toBe(cabecalhos.length);
  }
  expect(b.getByLabelText("Quantidade de crias")).toHaveProperty("value", "1");
  mudar(quantidade, "1");
  expect(a.getByText("Sem lançamento")).toBeTruthy();
  mudar(a.getByLabelText("Desfecho do parto"), "ABORTO");
  expect(quantidade.disabled).toBe(true);
  mudar(a.getByLabelText("Desfecho do parto"), "F_VIVA");
  expect(quantidade.disabled).toBe(false);
  expect(quantidade.value).toBe("1");
});

it("protege dados ao reduzir ou excluir uma cria e preserva as demais", async () => {
  const { a, quantidade } = await abrir();
  mudar(quantidade, "3");
  mudar(a.getAllByLabelText("Brinco")[1], "CR-02");
  mudar(a.getAllByLabelText("Desfecho do parto")[2], "M_VIVO");
  mudar(quantidade, "1");
  expect(quantidade.value).toBe("3");
  fireEvent.click(await screen.findByRole("button", { name: "Manter dados" }));
  expect(a.getAllByLabelText("Brinco")[1]).toHaveProperty("value", "CR-02");
  fireEvent.click(a.getByLabelText("Remover cria 2"));
  fireEvent.click(await screen.findByRole("button", { name: "Remover cria" }));
  expect(quantidade.value).toBe("2");
  expect(a.getAllByLabelText("Desfecho do parto")[1]).toHaveProperty("value", "M_VIVO");
  colar(quantidade, "1");
  expect(screen.getByRole("alert").textContent).toContain("confirmar a remoção");
  expect(quantidade.value).toBe("2");
  mudar(quantidade, "1");
  fireEvent.click(await screen.findByRole("button", { name: "Remover cria" }));
  expect(quantidade.value).toBe("1");
});

function declarar(...brincos: string[]) {
  vi.mocked(listarPartosDeclarados).mockResolvedValueOnce([{
    id: "declaracao", versao: 1, propriedadeId: 1, referencia: "2026-12-19", saldoAnterior: "ADICIONAL",
    nascimentoEstimado: false, criadoEm: "2026-12-19", fonteData: "DECLARADA",
    crias: brincos.map(id => ({ animalId: id, cria: {
      id, sexo: "F", brinco: id, nome: null, dataNascimento: "2026-12-19", nascimentoEstimado: false,
    } })),
  }]);
}

it("mantém a segunda cria pendente ao escolher Sem conciliação com a primeira já preenchida", async () => {
  declarar("CR1");
  const { a, quantidade } = await abrir();
  mudar(quantidade, "2");
  mudar(a.getAllByLabelText("Desfecho do parto")[0], "M_VIVO");
  mudar(a.getAllByLabelText("Brinco")[0], "CR-A");
  const declaracao = a.getByLabelText("Declaração do mesmo parto");
  mudar(declaracao, "sem-declaracao");
  expect(quantidade.value).toBe("2");
  expect(a.getAllByLabelText("Desfecho do parto")[1]).toHaveProperty("value", "");
  expect(a.getByText("Escolha o desfecho de cada cria ou remova a linha extra.")).toBeTruthy();
  mudar(declaracao, "declaracao");
  expect(quantidade.value).toBe("2");
  expect(a.getAllByLabelText("Brinco").map(c => (c as HTMLInputElement).value)).toEqual(["CR1", "CR-A"]);
  mudar(declaracao, "sem-declaracao");
  expect(a.getAllByLabelText("Brinco").map(c => (c as HTMLInputElement).value)).toEqual(["CR-A", ""]);
});

it("uma cria conciliada ocupa só uma das duas vagas e recupera o peso ao refazer o vínculo", async () => {
  declarar("CR1");
  const { a, quantidade } = await abrir();
  mudar(quantidade, "2");
  const declaracao = a.getByLabelText("Declaração do mesmo parto");
  mudar(declaracao, "declaracao");
  expect(quantidade.value).toBe("2");
  mudar(a.getAllByLabelText("Peso ao nascer (kg)")[0], "31");
  mudar(declaracao, "");
  expect(a.getAllByLabelText("Desfecho do parto")).toHaveLength(2);
  mudar(declaracao, "declaracao");
  expect(a.getAllByLabelText("Brinco").map(c => (c as HTMLInputElement).value)).toEqual(["CR1", ""]);
  expect(a.getAllByLabelText("Peso ao nascer (kg)")[0]).toHaveProperty("value", "31");
  expect(a.getByLabelText("Desfecho do parto")).toHaveProperty("value", "");
});

it("mantém o aborto sem crias vinculadas e sem liberar a quantidade", async () => {
  declarar("CR1");
  const { a, quantidade } = await abrir();
  mudar(a.getByLabelText("Desfecho do parto"), "ABORTO");
  const declaracao = a.getByLabelText("Declaração do mesmo parto") as HTMLSelectElement;
  expect(declaracao.querySelector('option[value="declaracao"]')).toHaveProperty("disabled", true);
  mudar(declaracao, "sem-declaracao");
  expect(quantidade.disabled).toBe(true);
  expect(a.getByLabelText("Desfecho do parto")).toHaveProperty("value", "ABORTO");
  expect(a.queryByLabelText("Brinco")).toBeNull();
});

it("preserva as crias já conciliadas e permite adicionar uma cria livre", async () => {
  declarar("CR1", "CR2");
  const { a, quantidade } = await abrir();
  mudar(a.getByLabelText("Declaração do mesmo parto"), "declaracao");
  expect(quantidade.value).toBe("2");
  expect(quantidade.options[0].disabled).toBe(true);
  expect(a.queryByLabelText("Remover cria 2")).toBeNull();
  mudar(quantidade, "3");
  expect(a.getByLabelText("Remover cria 3")).toBeTruthy();
  mudar(quantidade, "2");
  expect(a.getAllByLabelText("Brinco").map(c => (c as HTMLInputElement).value)).toEqual(["CR1", "CR2"]);
});

it("cola quantidade e desfecho em bloco, copia, arrasta e desfaz somente na linha principal", async () => {
  const { a, b, quantidade } = await abrir();
  colar(quantidade, "2\tFêmea viva\n1\tMacho vivo");
  expect(a.getAllByLabelText("Desfecho do parto")).toHaveLength(2);
  expect(b.getByLabelText("Desfecho do parto")).toHaveProperty("value", "M_VIVO");
  const setData = vi.fn();
  fireEvent.copy(quantidade, { clipboardData: { setData } });
  expect(setData).toHaveBeenCalledWith("text/plain", "2");
  act(() => quantidade.focus());
  const alca = screen.getByRole("button", { name: "Arrastar para preencher" });
  Object.assign(alca, { setPointerCapture: vi.fn() });
  screen.getAllByLabelText("Brinco").forEach((el, i) => {
    vi.spyOn(el.closest("tr")!, "getBoundingClientRect").mockReturnValue({ bottom: (i + 1) * 50 } as DOMRect);
  });
  fireEvent(alca, new MouseEvent("pointerdown", { bubbles: true, clientY: 48 }));
  fireEvent(alca, new MouseEvent("pointerup", { bubbles: true, clientY: 130 }));
  expect(b.getAllByLabelText("Desfecho do parto")).toHaveLength(2);
  expect(b.getAllByLabelText("Desfecho do parto")[1]).toHaveProperty("value", "");
  fireEvent.keyDown(quantidade, { key: "z", ctrlKey: true });
  expect(b.getByLabelText("Desfecho do parto")).toHaveProperty("value", "M_VIVO");
  expect(quantidade.value).toBe("2");
});

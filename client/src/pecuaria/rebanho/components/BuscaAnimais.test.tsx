// @vitest-environment jsdom
import { useState } from "react";
import { alterarControle } from "../../../lib/controles.fixture";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AnimalResumo } from "../types";
import { BuscaAnimais } from "./BuscaAnimais";
import { BuscaAnimal, type AnimalSelecionado } from "./BuscaAnimal";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { obterCatalogos } from "../api";
import { campos, type ItemBusca, type ResultadoBusca } from "./busca-contrato";
import { setPropriedadeAtiva } from "../../../propriedadeScope";
const { consultar, ficha } = vi.hoisted(() => ({ consultar: vi.fn(), ficha: vi.fn() }));
vi.mock("../api", () => ({
  consultarBusca: consultar,
  buscarFichaAnimal: ficha,
  obterCatalogos: vi.fn().mockResolvedValue({ propriedades: [] }),
}));
vi.mock("./ResumoAnimalBusca", () => ({
  ResumoAnimalBusca: ({
    animal,
    onVoltar,
    onVerMais,
  }: {
    animal: AnimalResumo;
    onVoltar: () => void;
    onVerMais: () => void;
  }) => (
    <section aria-label={`Resumo de ${animal.brinco}`}>
      <button onClick={onVoltar}>Voltar à busca</button>
      <button onClick={onVerMais}>Ver ficha completa</button>
    </section>
  ),
}));
const animal: ItemBusca = {
  id: "a1",
  brinco: "DEV-019",
  nome: "Estrela",
  sexo: "F",
  situacao: "ATIVO",
  categoria: { id: "c1", nome: "Vaca" },
  propriedade: { id: 7, nome: "Sede" },
  lote: null,
  categoriaOrigem: "AUTOMATICA",
  categoriaCalculada: { id: "c1", nome: "Vaca" },
  idadeMeses: 30,
  idadeNaBaixa: false,
  dataNascimento: "2023-01-01",
  dataEntrada: "2023-01-01",
  origem: "NASCIDO",
  aptidao: "LEITE",
  papelReprodutivo: "NENHUM",
  composicaoRotulo: "",
  ultimoPeso: null,
  gmdRecente: null,
  noLocalDesde: null,
  baixa: null,
  valores: { cat: "Vaca", rep: "Gestante", prod: "Lactante", del: 40, dpp: 42 },
};
const segundo = { ...animal, id: "a2", brinco: "DEV-020", nome: "Lua" };
const resultado = (itens = [animal], total = itens.length) =>
  ({
    itens,
    total,
    painel: { totalAtivos: 0, porCategoria: [], porSitio: [], femeasAtivas: 0, receptorasAtivas: 0 },
    opcoes: { status: ["Ativo", "Baixado"], sex: ["Fêmea", "Macho"] },
  }) satisfies ResultadoBusca;
const props = () => ({ aberto: true, onFechar: vi.fn(), onAbrir: vi.fn(), podeConsultar: true, escopo: "Consolidado" });
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  consultar.mockResolvedValue(resultado());
  setPropriedadeAtiva(null);
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setPropriedadeAtiva(null);
});
it("consulta somente ativos inicialmente, foca a busca e abre a ficha no sítio exato pelo resumo", async () => {
  const p = props();
  render(<BuscaAnimais {...p} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  expect(consultar).toHaveBeenCalledWith(
    expect.objectContaining({ filtros: { status: ["Ativo"] }, page: 1, pageSize: 20 }),
    expect.any(AbortSignal),
  );
  const input = screen.getByRole("searchbox", { name: "Buscar animal" });
  expect(document.activeElement).toBe(input);
  fireEvent.keyDown(input, { key: "Enter" });
  expect(p.onAbrir).not.toHaveBeenCalled();
  expect(await screen.findByRole("region", { name: "Resumo de DEV-019" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver ficha completa" }));
  expect(p.onAbrir).toHaveBeenCalledWith("a1", expect.stringContaining("propriedadeId=7"));
});
it("filtra por situação reprodutiva nos básicos e conserva o valor nos avançados", async () => {
  consultar.mockResolvedValue({ ...resultado(), opcoes: { rep: ["Gestante", "Vazia"] } });
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  const nome = "Situação reprodutiva";
  fireEvent.click(screen.getByRole("combobox", { name: nome }));
  fireEvent.click(await screen.findByRole("option", { name: "Gestante" }));
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtros: { status: ["Ativo"], rep: ["Gestante"] } }),
      expect.any(AbortSignal),
    ),
  );
  expect(screen.getByRole("button", { name: nome + " · Gestante" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  fireEvent.click(screen.getByRole("button", { name: "Reprodução" }));
  expect(screen.getByRole("button", { name: nome }).textContent).toBe("Gestante");
  fireEvent.click(screen.getByRole("button", { name: "Limpar " + nome }));
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  expect(screen.getByRole("combobox", { name: nome }).textContent).toContain("Todos");
});
it("aplica a situação no dropdown e reinicia a paginação", async () => {
  consultar.mockResolvedValue(resultado([animal], 41));
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: /Próxima/i }));
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), expect.any(AbortSignal)),
  );
  fireEvent.click(screen.getByRole("combobox", { name: "Situação" }));
  fireEvent.click(await screen.findByRole("option", { name: "Baixado" }));
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, filtros: { status: ["Baixado"] } }),
      expect.any(AbortSignal),
    ),
  );
});
it("busca após debounce e impede abrir resultados antigos durante digitação", async () => {
  const p = props();
  render(<BuscaAnimais {...p} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  vi.useFakeTimers();
  const input = screen.getByRole("searchbox", { name: "Buscar animal" });
  fireEvent.change(input, { target: { value: "Lua" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.queryByRole("button", { name: "Ver resumo de DEV-019" })).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
  expect(consultar).toHaveBeenLastCalledWith(
    expect.objectContaining({ busca: "Lua", page: 1 }),
    expect.any(AbortSignal),
  );
});
it("distingue falha de ausência e permite tentar novamente", async () => {
  consultar.mockRejectedValueOnce(new Error("rede"));
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("alert");
  expect(screen.queryByText("Nenhum animal encontrado")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
});
it("não consulta sem acesso", async () => {
  render(<BuscaAnimais {...props()} podeConsultar={false} />);
  expect(screen.getByText("Acesso restrito ao Rebanho")).toBeTruthy();
  expect(consultar).not.toHaveBeenCalled();
});

it("sobrepõe o formulário de origem e devolve o foco ao fechar cada camada com Esc", async () => {
  const fechar = vi.fn(), selecionar = vi.fn();
  render(
    <DialogFinanceiro titulo="Novo animal" onClose={fechar}>
      <BuscaAnimal sexo="F" valor={null} onSelecionar={selecionar} ariaLabel="Mãe" />
    </DialogFinanceiro>,
  );
  const abrir = (botao: HTMLElement) => {
    act(() => botao.focus());
    fireEvent.click(botao);
  };
  const esc = (elemento: HTMLElement) => fireEvent.keyDown(elemento, { key: "Escape" });
  const origem = screen.getByRole("button", { name: "Busca avançada · Mãe" });
  abrir(origem);
  const busca = await screen.findByRole("dialog", { name: "Mãe" });
  expect(busca.classList.contains("z-[1420]")).toBe(true);
  expect(busca.previousElementSibling?.classList.contains("z-[1410]")).toBe(true);
  expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Buscar animal" }));
  const avancados = screen.getByRole("button", { name: "Filtros avançados" });
  abrir(avancados);
  const filtros = await screen.findByRole("dialog", { name: "Filtros avançados" });
  expect(filtros.classList.contains("z-[1440]")).toBe(true);
  expect(filtros.previousElementSibling?.classList.contains("z-[1430]")).toBe(true);
  const situacao = screen.getByRole("button", { name: "Situação" });
  abrir(situacao);
  const menu = await screen.findByRole("listbox", { name: "Situação" });
  expect(menu.closest("[data-slot=popover-content]")?.classList.contains("z-[1450]")).toBe(true);
  esc(menu);
  await waitFor(() => expect(document.activeElement).toBe(situacao));
  esc(situacao);
  await waitFor(() => expect(document.activeElement).toBe(avancados));
  esc(avancados);
  await waitFor(() => expect(document.activeElement).toBe(origem));
  expect(fechar).not.toHaveBeenCalled();
  expect(selecionar).not.toHaveBeenCalled();
});

it.each(["Mãe", "Pai"])("devolve o foco ao botão de %s mesmo se o primeiro quadro ocorrer antes da montagem", async (origem) => {
  const mae = origem === "Mãe";
  consultar.mockResolvedValue(resultado([{ ...animal, sexo: mae ? "F" : "M" }]));
  function Filiacao() {
    const [materno, setMaterno] = useState<AnimalSelecionado | null>(mae ? null : segundo);
    const [paterno, setPaterno] = useState<AnimalSelecionado | null>(mae ? segundo : null);
    return (
      <DialogFinanceiro titulo="Filiação" onClose={vi.fn()}>
        <BuscaAnimal sexo="F" valor={materno} onSelecionar={setMaterno} ariaLabel="Mãe" />
        <BuscaAnimal sexo="M" valor={paterno} onSelecionar={setPaterno} ariaLabel="Pai" />
      </DialogFinanceiro>
    );
  }
  render(<Filiacao />);
  const abrir = screen.getByRole("button", { name: "Busca avançada · " + origem });
  act(() => abrir.focus());
  fireEvent.click(abrir);
  fireEvent.click((await screen.findAllByRole("checkbox", { name: "Selecionar DEV-019 Estrela" }))[0]);
  const quadro = vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
    callback(performance.now());
    return 1;
  });
  try {
    fireEvent.click(screen.getByRole("button", { name: "Usar animal (1)" }));
    await screen.findByText("DEV-019");
    const botoes = screen.getAllByRole("button", { name: "Trocar animal selecionado" });
    expect(botoes).toHaveLength(2);
    await waitFor(() => expect(document.activeElement).toBe(botoes[mae ? 0 : 1]));
  } finally {
    quadro.mockRestore();
  }
});
it("descarta resposta anterior ao trocar filtro", async () => {
  let resolver: (r: ResultadoBusca) => void = () => {};
  consultar.mockImplementationOnce(
    () =>
      new Promise<ResultadoBusca>((r) => {
        resolver = r;
      }),
  );
  render(<BuscaAnimais {...props()} />);
  await waitFor(() => expect(consultar).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("combobox", { name: "Sexo" }));
  fireEvent.click(await screen.findByRole("option", { name: "Macho" }));
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  await act(async () => resolver(resultado([{ ...animal, id: "antigo", brinco: "RESPOSTA-ANTIGA" }])));
  expect(screen.queryByText("RESPOSTA-ANTIGA")).toBeNull();
});
it("navega com setas entre os resultados e abre o segundo", async () => {
  consultar.mockResolvedValue(resultado([animal, segundo]));
  render(<BuscaAnimais {...props()} />);
  const primeiro = await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  const prox = screen.getByRole("button", { name: "Ver resumo de DEV-020" });
  act(() => primeiro.focus());
  fireEvent.keyDown(primeiro, { key: "ArrowDown" });
  expect(document.activeElement).toBe(prox);
  fireEvent.click(prox);
  expect(screen.getByRole("region", { name: "Resumo de DEV-020" })).toBeTruthy();
});
it("mantém os seis eixos disponíveis e troca somente a lista de campos", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  const barra = screen.getByRole("navigation", { name: "Eixos de filtros" });
  const eixo = (name: string) => screen.getByRole("button", { name });
  expect(barra.querySelectorAll("button")).toHaveLength(6);
  expect(eixo("Rebanho").getAttribute("aria-pressed")).toBe("true");
  screen.getByRole("region", { name: "Filtros de Rebanho" }).scrollTop = 400;
  fireEvent.click(eixo("Reprodução"));
  expect(screen.getByRole("navigation", { name: "Eixos de filtros" })).toBe(barra);
  expect(screen.getByRole("region", { name: "Filtros de Reprodução" }).scrollTop).toBe(0);
  expect(screen.queryByRole("region", { name: "Filtros de Rebanho" })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox", { name: "Procurar filtro" }), { target: { value: "gordura" } });
  expect(eixo("Produção").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("region", { name: "Filtros de Produção" })).toBeTruthy();
});
it("revela exatamente 68 campos nos seis eixos", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  expect(campos.length).toBe(68);
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
  const rotulos: string[] = [];
  for (const eixo of new Set(campos.map((c) => c.eixo))) {
    fireEvent.click(screen.getByRole("button", { name: eixo }));
    rotulos.push(
      ...screen.getAllByRole("button", { name: /^Exibir / }).map((c) => c.getAttribute("aria-label")!.slice(7)),
    );
  }
  expect(rotulos).toEqual(campos.map((c) => c.rotulo));
});
it("valida intervalo e aplica os dias pós-parto", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getAllByRole("button", { name: "Dias pós-parto" })[0]);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Mínimo (dias)" }), { target: { value: "50" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Máximo (dias)" }), { target: { value: "10" } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtro" }));
  expect(screen.getByRole("alert").textContent).toContain("máximo");
  fireEvent.change(screen.getByRole("spinbutton", { name: "Máximo (dias)" }), { target: { value: "80" } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtro" }));
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtros: { status: ["Ativo"], dpp: { op: "range", a: 50, b: 80 } } }),
      expect.any(AbortSignal),
    ),
  );
});
it("confirma somente um animal, mantém sexo/situação fixos e aguarda o chamador", async () => {
  consultar.mockResolvedValue(resultado([animal, segundo]));
  const p = props();
  const onConfirmar = vi.fn();
  render(
    <BuscaAnimais
      {...p}
      selecao={{ modo: "unica", restricoes: { somenteAtivos: true, sexo: "F", propriedadeId: 7 }, onConfirmar }}
    />,
  );
  expect((screen.getByRole("combobox", { name: "Sexo" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("combobox", { name: "Situação" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click((await screen.findAllByRole("checkbox", { name: "Selecionar DEV-019 Estrela" }))[0]);
  fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar DEV-020 Lua" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Usar animais (1)" }));
  await waitFor(() => expect(onConfirmar).toHaveBeenCalledWith([segundo]));
  expect(p.onFechar).not.toHaveBeenCalled();
});
it("desmarcar a página mantém os animais que já estavam selecionados fora dela", async () => {
  consultar.mockResolvedValue(resultado([segundo]));
  const onConfirmar = vi.fn();
  render(<BuscaAnimais {...props()} selecao={{ modo: "multipla", inicial: [animal], onConfirmar }} />);
  fireEvent.click(await screen.findByRole("button", { name: "Selecionar página" }));
  expect(screen.getByRole("button", { name: "Usar animais (2)" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Desmarcar página" }));
  fireEvent.click(screen.getByRole("button", { name: "Usar animais (1)" }));
  await waitFor(() => expect(onConfirmar).toHaveBeenCalledWith([animal]));
});

it("permite voltar quando uma página chega vazia e o servidor ainda indica resultados", async () => {
  consultar.mockImplementation(({ page }) => Promise.resolve(resultado(page === 2 ? [] : [animal], 21)));
  render(<BuscaAnimais {...props()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Próxima" }));
  await screen.findByText("Nenhum animal encontrado");
  fireEvent.click(within(screen.getByRole("navigation", { name: "Paginação dos animais" })).getByRole("button", { name: "Anterior" }));
  expect(await screen.findByRole("button", { name: "Ver resumo de DEV-019" })).toBeTruthy();
});

it("mantém a seleção entre páginas e confirma IDs", async () => {
  consultar.mockImplementation(({ page }) => Promise.resolve(resultado(page === 2 ? [segundo] : [animal], 41)));
  const onConfirmar = vi.fn();
  render(<BuscaAnimais {...props()} selecao={{ modo: "multipla", onConfirmar }} />);
  fireEvent.click((await screen.findAllByRole("checkbox", { name: "Selecionar DEV-019 Estrela" }))[0]);
  fireEvent.click(screen.getByRole("button", { name: /Próxima/i }));
  fireEvent.click((await screen.findAllByRole("checkbox", { name: "Selecionar DEV-020 Lua" }))[0]);
  fireEvent.click(screen.getByRole("button", { name: "Usar animais (2)" }));
  await waitFor(() => expect(onConfirmar).toHaveBeenCalledWith([animal, segundo]));
});
it("descarta personalização ao cancelar e mantém os filtros ativos", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
  fireEvent.click(screen.getByRole("button", { name: "Rebanho" }));
  fireEvent.click(screen.getByRole("button", { name: "Exibir Situação" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.getByRole("combobox", { name: "Situação" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
  fireEvent.click(screen.getByRole("button", { name: "Rebanho" }));
  expect(screen.getByRole("button", { name: "Exibir Situação" }).getAttribute("aria-pressed")).toBe("true");
});
it("não aplica busca salva com critério oculto", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
  fireEvent.click(screen.getByRole("button", { name: "Reprodução" }));
  fireEvent.click(screen.getByRole("button", { name: "Exibir Dias pós-parto" }));
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  fireEvent.click(screen.getByRole("button", { name: "Buscas salvas" }));
  expect((screen.getByRole("button", { name: "Pós-parto até 30 dias" }) as HTMLButtonElement).disabled).toBe(true);
});
it("mantém o modal aberto e exibe o erro de confirmação", async () => {
  const p = props();
  const onConfirmar = vi.fn().mockRejectedValue(new Error("Animal indisponível"));
  render(<BuscaAnimais {...p} selecao={{ modo: "unica", onConfirmar }} />);
  fireEvent.click((await screen.findAllByRole("checkbox", { name: "Selecionar DEV-019 Estrela" }))[0]);
  fireEvent.click(screen.getByRole("button", { name: "Usar animais (1)" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Animal indisponível");
  expect(p.onFechar).not.toHaveBeenCalled();
});

it("volta ao recorte anterior ao remover o último item de Ver seleção", async () => {
  render(<BuscaAnimais {...props()} selecao={{ modo: "multipla", inicial: [animal], onConfirmar: vi.fn() }} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: "Ver seleção" }));
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar DEV-019 Estrela" })[0]);
  await waitFor(() => expect(consultar.mock.calls.at(-1)?.[0]).toMatchObject({ filtros: { status: ["Ativo"] } }));
  expect(consultar.mock.calls.at(-1)?.[0].animalIds).toBeUndefined();
  expect(screen.queryByRole("button", { name: "Voltar à busca" })).toBeNull();
});

it("troca de sítio preserva termo e filtros visíveis, reinicia página e retira lote e seleção", async () => {
  vi.mocked(obterCatalogos).mockResolvedValueOnce({
    propriedades: [{ id: 7, nome: "Sede", apelido: null }],
    racas: [], lotes: [], motivosBaixa: [],
  });
  const lote = "Lote A\u001fl1";
  consultar.mockResolvedValue({ ...resultado([animal], 41), opcoes: { lot: [lote], sex: ["Fêmea"] } });
  localStorage.setItem("terrano.busca.v1.local.7.colunas", JSON.stringify(["rep"]));
  render(<BuscaAnimais {...props()} selecao={{ modo: "multipla", inicial: [animal], onConfirmar: vi.fn() }} />);
  const escolher = async (campo: string, nome: string) => {
    fireEvent.click(screen.getByRole("combobox", { name: campo }));
    fireEvent.click(await screen.findByRole("option", { name: nome }));
  };
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  await escolher("Lote", "Lote A");
  await escolher("Sexo", "Fêmea");
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar animal" }), { target: { value: "DEV" } });
  fireEvent.click(await screen.findByRole("button", { name: /Próxima/i }));
  await waitFor(() => expect(consultar.mock.calls.at(-1)?.[0]).toMatchObject({ page: 2, filtros: { lot: [lote] } }));
  fireEvent.change(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "7" } });
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  expect(consultar).toHaveBeenLastCalledWith(
    expect.objectContaining({
      propriedadeId: 7, busca: "DEV", filtros: { status: ["Ativo"], sex: ["Fêmea"] }, colunas: ["rep"], page: 1,
    }),
    expect.any(AbortSignal),
  );
  expect(screen.getByRole("button", { name: "Usar animais (0)" })).toHaveProperty("disabled", true);
  fireEvent.change(screen.getByRole("combobox", { name: "Sítio" }), { target: { value: "" } });
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  expect(screen.getByRole("button", { name: "Usar animais (0)" })).toHaveProperty("disabled", true);
});

it("consulta as opções e a prévia dos filtros rápidos fora do recorte de Ver seleção", async () => {
  render(<BuscaAnimais {...props()} selecao={{ modo: "multipla", inicial: [animal], onConfirmar: vi.fn() }} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: "Ver seleção" }));
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  expect(consultar.mock.calls.at(-1)?.[0].animalIds).toEqual(["a1"]);
  fireEvent.click(screen.getByRole("combobox", { name: "Sexo" }));
  const opcao = await screen.findByRole("option", { name: "Fêmea" });
  expect(consultar.mock.calls.at(-1)?.[0].animalIds).toBeUndefined();
  fireEvent.keyDown(opcao, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Sexo" })));
  fireEvent.click(screen.getByRole("button", { name: "DEL", expanded: false }));
  fireEvent.change(screen.getByRole("spinbutton", { name: "Mínimo (dias)" }), { target: { value: "0" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Máximo (dias)" }), { target: { value: "50" } });
  await screen.findByText("1 animal corresponde", {}, { timeout: 3000 });
  const previa = consultar.mock.calls.at(-1)?.[0];
  expect(previa.animalIds).toBeUndefined();
  expect(previa.filtros).toEqual({ status: ["Ativo"], del: { op: "range", a: 0, b: 50 } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtro" }));
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  expect(consultar.mock.calls.at(-1)?.[0].filtros).toEqual(previa.filtros);
});

it("mantém os eixos no segundo diálogo e devolve o filtro à busca como chip editável", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  expect(screen.queryByRole("button", { name: "Personalizar" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reprodução" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  const modal = screen.getByRole("dialog", { name: "Filtros avançados" });
  expect(modal).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reprodução" }));
  expect(screen.getByText("Partos e crias")).toBeTruthy();
  const condicao = (nome: string) => screen.getByRole("combobox", { name: nome + " · Condição" });
  await alterarControle(condicao("Dias de gestação"), { target: { value: "has" } });
  fireEvent.click(screen.getByRole("button", { name: "Produção" }));
  await alterarControle(condicao("DEL"), { target: { value: "has" } });
  fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
  expect(condicao("DEL").textContent).toBe("Com informação");
  expect(screen.getByRole("dialog", { name: "Filtros avançados" })).toBe(modal);
  fireEvent.click(screen.getByRole("button", { name: "Reprodução" }));
  expect(condicao("Dias de gestação").textContent).toBe("Com informação");
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  expect(screen.queryByRole("dialog", { name: "Filtros avançados" })).toBeNull();
  expect(await screen.findByRole("button", { name: "Ver resumo de DEV-019" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "DEL · Com informação" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Dias de gestação · Com informação" }));
  expect(condicao("Dias de gestação").textContent).toBe("Com informação");
  await alterarControle(condicao("Dias de gestação"), { target: { value: "none" } });
  fireEvent.click(screen.getByRole("button", { name: "Fechar filtros avançados" }));
  expect(screen.getByRole("button", { name: "Dias de gestação · Com informação" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Remover filtro DEL" }));
  fireEvent.click(screen.getByRole("button", { name: "Remover filtro Dias de gestação" }));
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtros: { status: ["Ativo"] } }),
      expect.any(AbortSignal),
    ),
  );
});

it("filtra uma categoria pelo menu pesquisável sem abrir o editor e mantém o identificador", async () => {
  const opcao = "Novilha · Fêmea\u001fc2";
  consultar.mockResolvedValue({ ...resultado(), opcoes: { cat: [opcao] } });
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("combobox", { name: "Categoria" }));
  fireEvent.change(await screen.findByRole("searchbox", { name: "Buscar opções" }), { target: { value: "novilha" } });
  expect(screen.queryByRole("button", { name: "Aplicar filtro" })).toBeNull();
  fireEvent.click(await screen.findByRole("option", { name: "Novilha · Fêmea" }));
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtros: { status: ["Ativo"], cat: [opcao] } }),
      expect.any(AbortSignal),
    ),
  );
});

it("preserva o intervalo incompleto entre eixos e impede aplicar até a correção", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  const clicar = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  clicar("Filtros avançados");
  clicar("Produção");
  fireEvent.change(screen.getByRole("spinbutton", { name: "DEL · Mínimo (dias)" }), { target: { value: "0" } });
  clicar("Reprodução");
  const aplicar = screen.getByRole("button", { name: "Aplicar filtros" }) as HTMLButtonElement;
  expect(aplicar.disabled).toBe(true);
  clicar("Revisar DEL");
  fireEvent.change(screen.getByRole("spinbutton", { name: "DEL · Máximo (dias)" }), { target: { value: "30" } });
  expect(aplicar.disabled).toBe(false);
  fireEvent.click(aplicar);
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(
      expect.objectContaining({
        filtros: { status: ["Ativo"], del: { op: "range", a: 0, b: 30 } },
      }),
      expect.any(AbortSignal),
    ),
  );
});

it("abre o menu sobre a lista e fecha só o menu no primeiro Escape", async () => {
  const p = props();
  render(<BuscaAnimais {...p} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  const dialogo = screen.getByRole("dialog", { name: "Filtros avançados" });
  fireEvent.click(screen.getByRole("button", { name: "Rebanho" }));
  fireEvent.click(screen.getByRole("button", { name: "Sexo" }));
  const menu = await screen.findByRole("listbox", { name: "Sexo" });
  expect(dialogo.contains(menu)).toBe(false);
  expect(screen.queryByRole("checkbox")).toBeNull();
  const femea = screen.getByRole("option", { name: "Fêmea" });
  fireEvent.click(femea);
  expect(femea.getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(femea, { key: "ArrowDown" });
  expect(document.activeElement).toBe(screen.getByRole("option", { name: "Macho" }));
  fireEvent.keyDown(menu, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(screen.getByRole("button", { name: "Sexo" }).textContent).toContain("Fêmea");
  expect(screen.getByRole("dialog", { name: "Filtros avançados" })).toBe(dialogo);
  fireEvent.keyDown(dialogo, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Filtros avançados" })).toBeNull();
  expect(p.onFechar).not.toHaveBeenCalled();
  expect(screen.getByRole("combobox", { name: "Sexo" }).textContent).toContain("Todos");
});

it("combina opções do menu, limpa com Todos e aplica o conjunto final", async () => {
  render(<BuscaAnimais {...props()} />);
  await screen.findByRole("button", { name: "Ver resumo de DEV-019" });
  fireEvent.click(screen.getByRole("button", { name: "Filtros avançados" }));
  const sexo = screen.getByRole("button", { name: "Sexo" });
  fireEvent.click(sexo);
  const escolher = async (name: string) => fireEvent.click(await screen.findByRole("option", { name }));
  await escolher("Fêmea");
  await escolher("Macho");
  expect(sexo.textContent).toBe("Fêmea ou Macho");
  await escolher("Todos");
  expect(sexo.textContent).toBe("Todos");
  await escolher("Fêmea");
  await escolher("Sem informação");
  fireEvent.click(sexo);
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  await waitFor(() =>
    expect(consultar).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtros: { status: ["Ativo"], sex: ["Fêmea", "Sem informação"] } }),
      expect.any(AbortSignal),
    ),
  );
});

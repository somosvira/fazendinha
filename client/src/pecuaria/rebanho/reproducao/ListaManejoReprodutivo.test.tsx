// @vitest-environment jsdom
import { alterarControle } from "@/lib/controles.fixture";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setPropriedadeAtiva } from "../../../propriedadeScope";
import { Reproducao } from "./Reproducao";
// Transforma a rotina antes de medir as interações do teste com o DOM.
import "./ConteudoReproducao";
import { ListaManejoReprodutivo } from "./ListaManejoReprodutivo";
import { listarAnimais, listarLotes } from "../api";
import { obterSugestoesVisita } from "./visitas-api";
import type { AnimalResumo } from "../types";

vi.mock("../api", () => ({ listarAnimais: vi.fn(), listarLotes: vi.fn() }));
vi.mock("./api", async original => ({
  ...await original<typeof import("./api")>(),
  obterReproducao: vi.fn().mockResolvedValue({ animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [] }),
}));
vi.mock("./Iatf", () => ({ Iatf: ({ onCancelarProgramacao }: { onCancelarProgramacao?: () => void }) =>
  <button onClick={onCancelarProgramacao}>Voltar da programação</button> }));
vi.mock("./visitas-api", () => ({ obterSugestoesVisita: vi.fn() }));
vi.mock("./ModalPartoManejo", () => {
  type Props = { onRetirar?: (id: string) => void; animais: { animalId: string; brinco: string }[]; onFechar: () => void; onSalvo: (ids: string[]) => void };
  return {
    ModalPartoManejo: ({ animais, onFechar }: Props) => <div role="dialog" aria-label="Parto de manejo">
      <p>{animais.map(a => a.brinco).join(", ")}</p>
      <button onClick={onFechar}>Cancelar parto</button>
    </div>,
    // Aqui o contrato da lista é receber apenas os IDs confirmados. O fluxo real de revisão fica em ModalPartoManejo.test.
    PlanilhaPartoColetivo: ({ animais, onFechar, onSalvo, onRetirar }: Props) => <section aria-label="Registrar partos" className="pm-pagina pm-parto-coletivo">
      <p>{animais.map(a => a.brinco).join(", ")}</p>
      <button onClick={onFechar}>Voltar aos animais</button>
      <button onClick={() => onSalvo([animais[0].animalId])}>Simular confirmação de {animais[0].brinco}</button>
      {animais.map(a => <button key={a.animalId} onClick={() => onRetirar?.(a.animalId)}>Retirar {a.brinco} da seleção</button>)}
    </section>,
  };
});

function animal(i: number): AnimalResumo {
  const brinco = `M-${String(i).padStart(3,"0")}`;
  return { id: String(i), brinco, nome: `Matriz ${i}`, sexo: "F", categoria: null, categoriaOrigem: "SEM_CATEGORIA", categoriaCalculada: null, idadeMeses: 36, idadeNaBaixa: false, dataNascimento: "2023-01-01", dataEntrada: "2023-01-01", origem: "NASCIDO", propriedade: { id: 7, nome: "Escola" }, lote: { id: i <= 5 ? "pre" : "outro", nome: i <= 5 ? "Pré-parto" : "Outro" }, aptidao: "LEITE", papelReprodutivo: null, composicaoRotulo: "", ultimoPeso: null, situacao: "ATIVO", gmdRecente: null, noLocalDesde: null, baixa: null };
}
let animais: AnimalResumo[];
let previsoes: Record<string, string>;
let contextoAusente: string[];
const planilha = () => screen.findByRole("region", { name: "Registrar partos" });
const dialogo = () => screen.findByRole("dialog", { name: "Parto de manejo" });
const tabela = () => within(screen.getByRole("table", { name: "Fêmeas ativas" }));
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null,"","/pecuaria/reproducao?rotina=ciclos&porPagina=4&sitio=7");
  animais = Array.from({ length: 7 }, (_,i) => animal(i+1));
  previsoes = {};
  contextoAusente = [];
  vi.mocked(listarLotes).mockResolvedValue(["pre", "outro"].map((id,i) => ({ id, nome: i ? "Outro" : "Pré-parto", propriedadeId: 7, propriedade:{id:7,nome:"Escola"}, ativo:true, observacao:null, animaisAtivos:i?2:5 })));
  vi.mocked(obterSugestoesVisita).mockImplementation(async () => ({
    animais: animais.filter(a => !contextoAusente.includes(a.id)).map(a => ({ animalId: a.id, brinco: a.brinco, nome: a.nome, situacao: "VAZIA",
      partos: 0, tentativasCiclo: 0, gestacao: previsoes[a.id] ? {id: `g${a.id}`, status: "VALIDO", previsaoParto: previsoes[a.id]} : a.id === "4" ? {id: "g4", status: "VALIDO", previsaoParto: "2026-12-01", encerradaEm: "2026-12-02"} : null, restricoes: [] })),
    participantesIatf: [{ id: "participacao", programacaoId: "programacao", animalId: "1", inicioPrevisto: "2026-12-18", inicioEfetivo: null }],
    protocolosIatf: [], tarefasSanitarias: [], tarefasIatf: [], protocolosSanitarios: [],
  }));
  vi.mocked(listarAnimais).mockImplementation(async filtros => {
    const itens = animais.filter(a => (!filtros.busca || `${a.brinco} ${a.nome}`.toLowerCase().includes(filtros.busca.toLowerCase())) && (!filtros.loteId || a.lote?.id === filtros.loteId) && (!filtros.brincos || filtros.brincos.includes(a.brinco)) && (!filtros.situacoesReprodutivas || filtros.situacoesReprodutivas.some(s => s === a.contextoCartao?.situacaoReprodutiva)) && (!filtros.situacoesProdutivas || filtros.situacoesProdutivas.some(s => s === a.contextoCartao?.produtivo?.situacaoProdutiva)));
    const tamanho = filtros.pageSize ?? 25, pagina = filtros.page ?? 1;
    if (filtros.ordenar === "previsaoParto") {
      itens.sort((a, b) => {
        const dataA = previsoes[a.id], dataB = previsoes[b.id];
        if (!dataA || !dataB) return dataA ? -1 : dataB ? 1 : 0;
        return (filtros.direcao === "desc" ? -1 : 1) * dataA.localeCompare(dataB);
      });
    } else if (filtros.direcao === "desc") itens.reverse();
    return { itens: itens.slice((pagina-1)*tamanho, pagina*tamanho), total: itens.length, painel: { totalAtivos: itens.length, porCategoria: [], porSitio: [], femeasAtivas: itens.length, receptorasAtivas: 0 } };
  });
});
afterEach(() => { cleanup(); setPropriedadeAtiva(null); });

it("preserva marcações entre páginas e filtros e usa somente a matriz da linha no lançamento individual", async () => {
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-001" }));
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await screen.findByText("5–7 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-005" }));
  fireEvent.change(screen.getByLabelText("Buscar animal"), { target: { value:"M-007" } });
  await waitFor(() => expect(tabela().getByText("M-007")).toBeTruthy());
  expect(screen.getByText("2 marcadas · 2 fora do filtro")).toBeTruthy();
  const linha = tabela().getByRole("button", { name: "Registrar parto de M-007" });
  linha.focus(); fireEvent.click(linha);
  expect((await dialogo()).textContent).toContain("M-007");
  expect((await dialogo()).textContent).not.toContain("M-001");
  fireEvent.click(screen.getByRole("button", { name: "Cancelar parto" }));
  await waitFor(() => expect(document.activeElement).toBe(linha));
  expect(screen.getByLabelText("Buscar animal")).toHaveProperty("value","M-007");
  expect(new URLSearchParams(location.search).get("porPagina")).toBe("4");
  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  expect(tabela().getByText("M-001")).toBeTruthy();
  expect(tabela().getByText("M-005")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Parto" }));
  expect((await planilha()).textContent).toContain("M-001, M-005");
  fireEvent.click(within(await planilha()).getByRole("button", { name: "Simular confirmação de M-001" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("table", { name: "Fêmeas ativas" })).toBeNull();
  expect((await planilha()).textContent).toContain("M-001, M-005");
  fireEvent.click(within(await planilha()).getByRole("button", { name: "Voltar aos animais" }));
  expect(screen.getByText(/1 marcada/)).toBeTruthy();
  expect(screen.getByLabelText("Buscar animal")).toHaveProperty("value", "M-007");
  expect(tabela().getByText("M-005")).toBeTruthy();
  expect(tabela().queryByText("M-001")).toBeNull();
  const recibo = within(screen.getByRole("region", { name: "Partos registrados" }));
  expect(recibo.getByText("1 parto registrado")).toBeTruthy();
  expect(recibo.getByRole("link", { name: /M-001/ }).getAttribute("href")).toContain("/pecuaria/rebanho/animais/1");
}, 20000);

it("só oferece a ação coletiva quando há seleção explícita, mesmo após filtrar", async () => {
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  expect(screen.queryByRole("button", { name: "Parto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Começar protocolo" })).toBeNull();
  expect(screen.queryByText(/Filas de manejo|Lista completa/)).toBeNull();
  expect(screen.queryByRole("link", { name: "Histórico" })).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Lote" })).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Situação reprodutiva" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  const painel = within(await screen.findByRole("dialog", { name: "Filtros" }));
  await alterarControle(painel.getByRole("combobox", { name: "Filtrar lote" }), { target: { value: "pre" } });
  fireEvent.click(painel.getByRole("button", { name: "Aplicar filtros" }));
  await screen.findByText("1–4 de 5 animais");
  expect(screen.queryByRole("button", { name: "Parto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Começar protocolo" })).toBeNull();
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-001" }));
  expect(screen.getByRole("button", { name: "Parto" })).toBeTruthy();
  const pagina = tabela().getByRole("checkbox", { name: "Marcar animais da página" });
  expect(pagina.getAttribute("aria-checked")).toBe("mixed");
  expect(screen.queryByRole("button", { name: "Desmarcar" })).toBeNull();
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-001" }));
  expect(screen.queryByRole("button", { name: "Parto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Começar protocolo" })).toBeNull();
  expect(pagina.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(pagina);
  expect(pagina.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("4 marcadas")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Parto" }));
  expect((await planilha()).textContent).toContain("M-001, M-002, M-003, M-004");
  expect((await planilha()).textContent).not.toContain("M-005");
}, 20000);

it.each([{ propriedadeId: 7, podeLancar:false }, { propriedadeId: null, podeLancar:true }])("consulta sem permitir lançamentos ou seleção em $propriedadeId", async props => {
  render(<ListaManejoReprodutivo {...props}/>);
  await screen.findByText("1–4 de 7 animais");
  expect(screen.queryByRole("button", { name: "Parto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Começar protocolo" })).toBeNull();
  expect(screen.queryByRole("checkbox", { name: "Marcar M-001" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Registrar parto de M-001" })).toBeNull();
});

it("distingue a situação da matriz da participação em protocolo e mantém o parto individual", async () => {
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  const cabecalhos = tabela().getAllByRole("columnheader").map(c => c.textContent);
  expect(cabecalhos).toEqual(["Marcar animais da página", "Animal", "Lote", "Situação reprodutiva", "Em protocolo", "Tentativa", "Parto previsto", "Ação"]);
  expect(tabela().getByRole("row", { name: /M-001.*Vazia.*Sim/ })).toBeTruthy();
  expect(tabela().getByRole("row", { name: /M-002.*Vazia.*Não/ })).toBeTruthy();
  fireEvent.click(tabela().getByRole("button", { name: "Registrar parto de M-002" }));
  expect((await dialogo()).textContent).toContain("M-002");
});

it("mantém o grupo estável enquanto a abertura aguarda a resposta do sítio", async () => {
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  const caixa = tabela().getByRole("checkbox", { name: "Marcar M-001" });
  fireEvent.click(caixa);
  fireEvent.click(screen.getByRole("button", { name: "Parto" }));
  expect(caixa).toHaveProperty("disabled", true);
  expect(tabela().getByRole("checkbox", { name: "Marcar animais da página" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Começar protocolo" })).toHaveProperty("disabled", true);
  expect((await planilha()).textContent).toContain("M-001");
  expect(screen.queryByRole("dialog")).toBeNull();
  window.history.pushState(null, "", "/pecuaria/reproducao");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.queryByRole("region", { name: "Registrar partos" })).toBeNull();
  expect(screen.getByRole("button", { name: "Parto" })).toBeTruthy();
});

function brincosVisiveis() {
  return tabela().getAllByRole("link").map(link => link.textContent?.match(/M-\d{3}/)?.[0]);
}

it("ordena parto previsto em toda a consulta e no grupo marcado, sincroniza o menu e conserva a URL", async () => {
  previsoes = { "2": "2027-02-07", "3": "2027-01-15", "5": "2027-01-01", "6": "2027-02-01", "7": "2026-12-31" };
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar animais da página" }));
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await screen.findByText("5–7 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar animais da página" }));
  fireEvent.click(tabela().getByRole("columnheader", { name: "Parto previsto" }));
  await screen.findByText("1–4 de 7 animais");
  expect(listarAnimais).toHaveBeenLastCalledWith(expect.objectContaining({ ordenar: "previsaoParto", direcao: "asc", page: 1, pageSize: 4 }), 7, expect.any(AbortSignal));
  expect(brincosVisiveis()).toEqual(["M-007", "M-005", "M-003", "M-006"]);
  expect(tabela().getByRole("columnheader", { name: /Parto previsto/ }).getAttribute("aria-sort")).toBe("ascending");
  expect(screen.getByRole("button", { name: "Ordenar: Parto previsto · mais antiga" })).toBeTruthy();
  expect(screen.getByText("7 marcadas")).toBeTruthy();
  expect(Object.fromEntries(new URLSearchParams(location.search))).toMatchObject({ ordem: "previsao", pagina: "1", porPagina: "4", sitio: "7", rotina: "ciclos" });

  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  expect(brincosVisiveis()).toEqual(["M-007", "M-005", "M-003", "M-006"]);
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(brincosVisiveis()).toEqual(["M-002", "M-001", "M-004"]);
  fireEvent.click(tabela().getByRole("button", { name: /Ordenar por Parto previsto/ }));
  expect(brincosVisiveis()).toEqual(["M-002", "M-006", "M-003", "M-005"]);
  expect(tabela().getByRole("columnheader", { name: /Parto previsto/ }).getAttribute("aria-sort")).toBe("descending");
  expect(new URLSearchParams(location.search).get("ordem")).toBe("previsao-desc");
  expect(screen.getByRole("button", { name: "Ordenar: Parto previsto · mais recente" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(brincosVisiveis()).toEqual(["M-007", "M-001", "M-004"]);
  fireEvent.click(screen.getByRole("button", { name: "Ver lista" }));
  await screen.findByText("1–4 de 7 animais");
  expect(brincosVisiveis()).toEqual(["M-002", "M-006", "M-003", "M-005"]);
  fireEvent.click(screen.getByRole("button", { name: "Ordenar: Parto previsto · mais recente" }));
  fireEvent.click(await screen.findByRole("button", { name: "Restaurar padrão" }));
  await waitFor(() => expect(listarAnimais).toHaveBeenLastCalledWith(expect.objectContaining({ ordenar: "brinco", direcao: "asc", page: 1 }), 7, expect.any(AbortSignal)));
  expect(screen.getByRole("button", { name: "Ordenar: Animal · a–z" })).toBeTruthy();
}, 20000);

it("restaura a ordenação da URL e liga todos os títulos de dados aos campos da API no consolidado", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=ciclos&ordem=animal-desc&porPagina=4");
  render(<ListaManejoReprodutivo propriedadeId={null} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  expect(listarAnimais).toHaveBeenLastCalledWith(expect.objectContaining({ ordenar: "brinco", direcao: "desc" }), null, expect.any(AbortSignal));
  expect(tabela().getByRole("columnheader", { name: /Animal/ }).getAttribute("aria-sort")).toBe("descending");
  for (const [titulo, campo] of [["Sítio", "propriedade"], ["Lote", "lote"], ["Situação reprodutiva", "situacaoReprodutiva"], ["Em protocolo", "emProtocolo"], ["Tentativa", "ultimaTentativa"], ["Animal", "brinco"]]) {
    fireEvent.click(tabela().getByRole("button", { name: new RegExp(`Ordenar por ${titulo}:`) }));
    await screen.findByText("1–4 de 7 animais");
    expect(listarAnimais).toHaveBeenLastCalledWith(expect.objectContaining({ ordenar: campo, page: 1 }), null, expect.any(AbortSignal));
  }
});


it("ordena todo o grupo por lote com acentos e ausências e por participação em protocolo", async () => {
  contextoAusente = ["7"];
  const nomes = ["Égua", "Abacate", null, "Ágata", "Zebra", "Abacate", null];
  animais.forEach((a, i) => { a.lote = nomes[i] ? { id: String(i), nome: nomes[i]! } : null; });
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar animais da página" }));
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await screen.findByText("5–7 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar animais da página" }));
  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  fireEvent.click(tabela().getByRole("columnheader", { name: "Lote" }));
  expect(brincosVisiveis()).toEqual(["M-002", "M-006", "M-004", "M-001"]);
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(brincosVisiveis()).toEqual(["M-005", "M-003", "M-007"]);
  fireEvent.click(tabela().getByRole("columnheader", { name: "Lote" }));
  expect(brincosVisiveis()).toEqual(["M-005", "M-001", "M-004", "M-002"]);
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(brincosVisiveis()).toEqual(["M-006", "M-003", "M-007"]);
  fireEvent.click(tabela().getByRole("columnheader", { name: "Em protocolo" }));
  expect(brincosVisiveis()).toEqual(["M-002", "M-003", "M-004", "M-005"]);
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(brincosVisiveis()).toEqual(["M-006", "M-001", "M-007"]);
  fireEvent.click(screen.getByRole("button", { name: "Ordenar: Em protocolo · a–z" }));
  fireEvent.click(await screen.findByRole("button", { name: "Z–A" }));
  expect(brincosVisiveis()).toEqual(["M-001", "M-002", "M-003", "M-004"]);
  expect(tabela().getByRole("columnheader", { name: "Em protocolo" }).getAttribute("aria-sort")).toBe("descending");
  fireEvent.click(screen.getByRole("button", { name: "Fechar ordenação" }));
  expect(screen.getByText("7 marcadas")).toBeTruthy();
}, 20000);


it("reúne todos os critérios no painel, mostra chips aplicados e mantém busca, ordenação e seleção", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=ciclos&sitio=7&porPagina=4&q=Matriz&ordem=animal-desc");
  animais.forEach(a => {
    a.contextoCartao = {
      situacaoReprodutiva: a.id === "2" ? "VAZIA" : "GESTANTE", ocorrencias: [],
      produtivo: { dataReferencia: "2026-12-17", situacaoProdutiva: a.id === "1" ? "SECA" : "LACTANTE", del: null, diasPosParto: null, diasDesdeConfirmacao: null, idadeGestacionalDias: null, partosRealizados: 0, pendencias: [] },
    };
  });
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  expect(screen.queryByLabelText("Filtros ativos")).toBeNull();
  expect(screen.queryByRole("combobox", { name: /Filtrar lote|Filtrar situação/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Ordenar: Animal · z–a" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await screen.findByText("5–7 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-001" }));
  fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
  const filtros = within(await screen.findByRole("dialog", { name: "Filtros" }));
  await alterarControle(filtros.getByRole("combobox", { name: "Filtrar lote" }), { target: { value: "pre" } });
  await alterarControle(filtros.getByRole("combobox", { name: "Filtrar situação reprodutiva" }), { target: { value: "GESTANTE" } });
  await alterarControle(filtros.getByRole("combobox", { name: "Filtrar situação produtiva" }), { target: { value: "LACTANTE" } });
  expect(new URLSearchParams(location.search).has("lote")).toBe(false);
  fireEvent.click(filtros.getByRole("button", { name: "Aplicar filtros" }));
  await waitFor(() => expect(brincosVisiveis()).toEqual(["M-005", "M-004", "M-003"]));
  expect(listarAnimais).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, loteId: "pre", situacoesReprodutivas: ["GESTANTE"], situacoesProdutivas: ["LACTANTE"], busca: "Matriz", ordenar: "brinco", direcao: "desc" }), 7, expect.any(AbortSignal));
  expect(Object.fromEntries(new URLSearchParams(location.search))).toMatchObject({ pagina: "1", lote: "pre", situacao: "GESTANTE", producao: "LACTANTE", q: "Matriz", ordem: "animal-desc" });
  const chips = () => within(screen.getByLabelText("Filtros ativos"));
  expect(chips().getByRole("button", { name: "Remover filtro: Lote: Pré-parto" })).toBeTruthy();
  expect(chips().getByRole("button", { name: "Remover filtro: Gestante" })).toBeTruthy();
  expect(chips().getByRole("button", { name: "Remover filtro: Lactante" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Filtros\s*\(3\)/ })).toBeTruthy();
  expect(screen.getByText("1 marcada · 1 fora do filtro")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  expect(brincosVisiveis()).toEqual(["M-001"]);
  expect(screen.getByRole("button", { name: "Parto" })).toBeTruthy();
  fireEvent.click(chips().getByRole("button", { name: "Remover filtro: Lactante" }));
  expect(new URLSearchParams(location.search).has("producao")).toBe(false);
  expect(screen.getByText("1 marcada")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver lista" }));
  await waitFor(() => expect(brincosVisiveis()).toEqual(["M-005", "M-004", "M-003", "M-001"]));
  fireEvent.click(chips().getByRole("button", { name: "Limpar filtros" }));
  await screen.findByText("1–4 de 7 animais");
  expect(screen.queryByLabelText("Filtros ativos")).toBeNull();
  expect(screen.getByLabelText("Buscar animal")).toHaveProperty("value", "Matriz");
  expect(screen.getByRole("button", { name: "Ordenar: Animal · z–a" })).toBeTruthy();
  expect(screen.getByText("1 marcada")).toBeTruthy();
}, 20000);

it("abre o parto na ordem conferida pelo usuário mesmo com a marcação em ordem inversa", async () => {
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  for (const brinco of ["M-003", "M-001", "M-002"]) {
    fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar " + brinco }));
  }
  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  fireEvent.click(screen.getByRole("button", { name: "Parto" }));
  expect((await planilha()).textContent).toContain("M-001, M-002, M-003");
});

it("leva o grupo marcado entre páginas na ordem de Ver grupo e preserva a consulta para o retorno", async () => {
  setPropriedadeAtiva(7);
  render(<Reproducao podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-003" }));
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-001" }));
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await screen.findByText("5–7 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-006" }));
  fireEvent.change(screen.getByLabelText("Buscar animal"), { target: { value: "M-007" } });
  await screen.findByText("3 marcadas · 3 fora do filtro");
  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  expect(brincosVisiveis()).toEqual(["M-001", "M-003", "M-006"]);
  const origem = location.pathname + location.search;
  fireEvent.click(screen.getByRole("button", { name: "Começar protocolo" }));
  await waitFor(() => expect(location.pathname).toBe("/pecuaria/reproducao/programacoes/nova"));
  const parametros = new URLSearchParams(location.search);
  expect(parametros.getAll("animalIndicado")).toEqual(["1", "3", "6"]);
  expect(parametros.get("sitio")).toBe("7");
  expect(parametros.get("acao")).toBe("prepararIatf");
  expect(parametros.get("retorno")).toBe(origem);
  expect(listarAnimais).toHaveBeenCalledWith(expect.objectContaining({ brincos: ["M-001", "M-003", "M-006"] }), 7, expect.any(AbortSignal));
  fireEvent.click(await screen.findByRole("button", { name: "Voltar da programação" }));
  expect(location.pathname + location.search).toBe(origem);
  expect(await screen.findByText("3 marcadas · 3 fora do filtro")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  expect(brincosVisiveis()).toEqual(["M-001", "M-003", "M-006"]);
  fireEvent.click(screen.getByRole("button", { name: "Programar protocolo" }));
  await screen.findByRole("button", { name: "Voltar da programação" });
  expect(new URLSearchParams(location.search).getAll("animalIndicado")).toEqual([]);
});

it("exige revisar o grupo antes de programar se uma matriz saiu do sítio", async () => {
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-001" }));
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-002" }));
  animais[1] = { ...animais[1], propriedade: { id: 8, nome: "Destino" } };
  fireEvent.click(screen.getByRole("button", { name: "Começar protocolo" }));
  await screen.findByText(/A consulta mudou/);
  expect(screen.getByText("1 marcada")).toBeTruthy();
  expect(location.pathname).toBe("/pecuaria/reproducao");
});

it("estende a área de seleção igualmente no cabeçalho e nas linhas sem alargar a tabela", async () => {
  render(<ListaManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 7 animais");
  const lista = screen.getByRole("table", { name: "Fêmeas ativas" });
  expect(parseInt(lista.style.minWidth)).toBeLessThanOrEqual(910);
  const caixas = tabela().getAllByRole("checkbox");
  expect(caixas).toHaveLength(5);
  for (const caixa of caixas) expect(caixa.closest("label.repro-selecao")).toBeTruthy();
  fireEvent.click(caixas[0].closest("label")!);
  expect(screen.getByText("4 marcadas")).toBeTruthy();
  fireEvent.click(caixas[1].closest("label")!);
  expect(screen.getByText("3 marcadas")).toBeTruthy();
  expect(caixas[0].getAttribute("aria-checked")).toBe("mixed");
});

it("retira só a matriz pedida, conserva a consulta e fecha a planilha ao retirar a última", async () => {
  setPropriedadeAtiva(7);
  const { container } = render(<main className="app-main"><Reproducao podeLancar/></main>);
  await screen.findByText("1–4 de 7 animais");
  const titulo = screen.getByRole("heading", { name: "Reprodução" });
  const abas = screen.getByRole("tablist", { name: "Rotinas da reprodução" });
  const busca = screen.getByLabelText("Buscar animal");
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-004" }));
  fireEvent.click(tabela().getByRole("checkbox", { name: "Marcar M-001" }));
  fireEvent.change(busca, { target: { value: "M-007" } });
  await screen.findByText("2 marcadas · 2 fora do filtro");
  const origem = location.href;
  fireEvent.click(screen.getByRole("button", { name: "Parto" }));
  const aberta = await planilha();
  const raiz = container.querySelector(".reproducao-v4:has(.pm-parto-coletivo)")!;
  expect(raiz.querySelector(":scope > .fin-cabecalho-pagina")?.contains(titulo)).toBe(true);
  expect(raiz.querySelector(":scope > .abas-navegacao")?.contains(abas)).toBe(true);
  expect(screen.queryByRole("table", { name: "Fêmeas ativas" })).toBeNull();
  fireEvent.click(within(aberta).getByRole("button", { name: "Retirar M-001 da seleção" }));
  expect(await planilha()).toBe(aberta);
  expect(aberta.textContent).not.toContain("M-001");
  expect(aberta.textContent).toContain("M-004");
  fireEvent.click(within(await planilha()).getByRole("button", { name: "Voltar aos animais" }));
  expect(screen.getByText("1 marcada · 1 fora do filtro")).toBeTruthy();
  expect(screen.getByLabelText("Buscar animal")).toBe(busca);
  expect(busca).toHaveProperty("value", "M-007");
  expect(location.href).toBe(origem);
  fireEvent.click(screen.getByRole("button", { name: "Ver grupo" }));
  expect(brincosVisiveis()).toEqual(["M-004"]);
  fireEvent.click(screen.getByRole("button", { name: "Parto" }));
  fireEvent.click(within(await planilha()).getByRole("button", { name: "Retirar M-004 da seleção" }));
  expect(screen.queryByRole("region", { name: "Registrar partos" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Parto" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Reprodução" })).toBe(titulo);
  expect(screen.getByRole("tablist", { name: "Rotinas da reprodução" })).toBe(abas);
  expect(brincosVisiveis()).toEqual(["M-007"]);
  expect(location.href).toBe(origem);
});

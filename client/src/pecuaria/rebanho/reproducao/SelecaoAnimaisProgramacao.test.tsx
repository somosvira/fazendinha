// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SelecaoAnimaisProgramacao } from "./SelecaoAnimaisProgramacao";
import { obterOpcoesSelecao, previaGrupo, type PreviaPlanner, type AnimalPlanner } from "./planner-api";
import { revalidarSelecao, type PropsSeletor } from "../components/SeletorAnimais";
import type { AnimalResumo } from "../types";
const seletor = vi.hoisted(() => ({ props: null as PropsSeletor | null }));
vi.mock("../components/SeletorAnimais", () => ({
  revalidarSelecao: vi.fn(),
  SeletorAnimais: (props: PropsSeletor) => {
    seletor.props = props;
    return <div role="dialog" aria-label="Busca 68 filtros">
      <button onClick={() => props.onCancelar()}>Cancelar busca rebanho</button>
    </div>;
  },
}));
import { criteriosVazios } from "./EditorSelecaoVisita";
const previa = (animais: AnimalPlanner[], total: number): PreviaPlanner => ({ animais, total, pagina: 1, tamanhoPagina: 10, fingerprint: "teste", grupo: { grupo: { origem: "LIVRE", nome: "Seleção", criterios: criteriosVazios(), tipo: "INICIAR_IATF", incluidosManualmente: [] }, nome: "Seleção", secao: "REPRODUCAO", janela: "EXTRA", tipo: "INICIAR_IATF", protocolo: null, turma: null, etapa: null, previstaPara: null, precisaoTemporal: null, criterios: criteriosVazios(), totalAnimais: total, totalProcedimentos: total, emVisitaAberta: 0 } });
vi.mock("./planner-api", async original => ({ ...await original<typeof import("./planner-api")>(), obterOpcoesSelecao: vi.fn(), previaGrupo: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function abrirBusca() {
  const botao = screen.getByRole("button", { name: "Selecionar animais" });
  botao.focus();
  fireEvent.click(botao);
  return botao;
}

it("consulta critérios no servidor e conserva a seleção ao mudar a busca", async () => {
  vi.mocked(obterOpcoesSelecao).mockResolvedValue({ lotes: [], categorias: [], racas: [], protocolos: [], tiposExame: [] });
  vi.mocked(previaGrupo).mockResolvedValue(previa([{ animalId: "a", brinco: "123", nome: "Aurora", motivos: [], tarefaId: null, visitasAbertas: [] }], 1));
  const selecionar = vi.fn(), identificar = vi.fn();
  render(<SelecaoAnimaisProgramacao propriedadeId={1} data="2026-11-07" selecionados={["fora-do-filtro"]} onSelecionados={selecionar} onIdentificados={identificar} />);
  expect(previaGrupo).not.toHaveBeenCalled();
  const gatilho = abrirBusca();
  await screen.findAllByText("123");
  expect(document.activeElement).toBe(screen.getByRole("searchbox"));
  expect(screen.getByRole("columnheader", {name:"Categoria"})).toBeTruthy();
  expect(screen.getByRole("columnheader", {name:"Situação reprodutiva"})).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Aurora" } });
  await waitFor(() => expect(previaGrupo).toHaveBeenLastCalledWith(1, "2026-11-07", expect.objectContaining({ criterios: expect.objectContaining({ todas: expect.arrayContaining([{ tipo: "VALORES", campo: "BUSCA", valores: ["Aurora"] }]) }) }), 1, 10));
  expect(selecionar).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  expect(screen.getByText("2/100 selecionados")).toBeTruthy();
  expect(selecionar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Aplicar seleção" }));
  expect(selecionar).toHaveBeenCalledWith(["fora-do-filtro", "a"]);
  expect(identificar).toHaveBeenCalledWith([expect.objectContaining({ animalId: "a", nome: "Aurora" })]);
  await waitFor(() => expect(document.activeElement).toBe(gatilho));
});
it("volta à primeira página ao mudar a data preservando os IDs selecionados", async () => {
  vi.mocked(obterOpcoesSelecao).mockResolvedValue({ lotes: [], categorias: [], racas: [], protocolos: [], tiposExame: [] });
  vi.mocked(previaGrupo).mockImplementation(async (_sitio, data, _grupo, pagina) => previa([{ animalId: `a-${pagina}`, brinco: `Animal ${pagina}`, nome: null, motivos: [], tarefaId: null, visitasAbertas: [] }], data === "2026-11-07" ? 201 : 1));
  const selecionar = vi.fn(), identificar = vi.fn();
  const view = render(<SelecaoAnimaisProgramacao propriedadeId={1} data="2026-11-07" selecionados={["conservar"]} onSelecionados={selecionar} onIdentificados={identificar} />);
  abrirBusca();
  await screen.findAllByText(/Animal 1/);
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await screen.findAllByText(/Animal 2/);
  view.rerender(<SelecaoAnimaisProgramacao propriedadeId={1} data="2026-11-08" selecionados={["conservar"]} onSelecionados={selecionar} onIdentificados={identificar} />);
  await waitFor(() => expect(previaGrupo).toHaveBeenLastCalledWith(1, "2026-11-08", expect.anything(), 1, 10));
  await screen.findAllByText(/Animal 1/);
  expect(selecionar).not.toHaveBeenCalled();
  expect(screen.getByText("1/100 selecionados")).toBeTruthy();
});

it("permite selecionar com aviso de aptidão", async () => {
  vi.mocked(obterOpcoesSelecao).mockResolvedValue({ lotes: [], categorias: [], racas: [], protocolos: [], tiposExame: [] });
  vi.mocked(previaGrupo).mockResolvedValue(previa([{
    animalId: "a", brinco: "DEV-001", nome: "Aurora", motivos: [], tarefaId: null, visitasAbertas: [],
    impedimentoProgramacao: "Animal sem aptidão confirmada nesta data: EXAME_APTIDAO_NECESSARIO; CONDICAO_IMPEDITIVA_VIGENTE. Bloqueios vigentes: Condição sanitária: Retenção de placenta",
  }], 1));
  const selecionar = vi.fn();
  render(<SelecaoAnimaisProgramacao propriedadeId={1} data="2026-11-07" inicio="2026-11-07"
    selecionados={[]} onSelecionados={selecionar} onIdentificados={vi.fn()} />);
  abrirBusca();
  const checkbox = await screen.findByRole("checkbox", { name: "Selecionar DEV-001" });
  expect(checkbox).toHaveProperty("disabled", false);
  const linha = within(screen.getByRole("row", { name: /DEV-001/ }));
  const motivo = linha.getByRole("button", { name: "Aviso de aptidão de DEV-001" });
  expect(linha.queryByText(/Aguarda exame para definir aptidão/)).toBeNull();
  fireEvent.click(motivo);
  expect(screen.getByText(/Aguarda exame para definir aptidão/)).toBeTruthy();
  expect(screen.getByText(/Condição sanitária: Retenção de placenta/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Ver condição" }).getAttribute("href"))
    .toBe("/pecuaria/rebanho/animais/a?sitio=1#sanidade");
  expect(screen.queryByText(/Há restrição ou condição sanitária impeditiva/)).toBeNull();
  expect(selecionar).not.toHaveBeenCalled();
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole("button", { name: "Aplicar seleção" }));
  expect(selecionar).toHaveBeenCalledWith(["a"]);
});

it("descarta as alterações do diálogo ao cancelar", async () => {
  vi.mocked(obterOpcoesSelecao).mockResolvedValue({ lotes: [], categorias: [], racas: [], protocolos: [], tiposExame: [] });
  vi.mocked(previaGrupo).mockResolvedValue(previa([{ animalId: "a", brinco: "123", nome: null, motivos: [], tarefaId: null, visitasAbertas: [] }], 1));
  const selecionar = vi.fn(), identificar = vi.fn();
  render(<SelecaoAnimaisProgramacao propriedadeId={1} data="2026-11-07" selecionados={["a"]} onSelecionados={selecionar} onIdentificados={identificar} />);
  abrirBusca();
  fireEvent.click(await screen.findByRole("checkbox", { name: "Selecionar 123" }));
  expect(screen.getByText("0/100 selecionados")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(selecionar).not.toHaveBeenCalled();
  expect(identificar).not.toHaveBeenCalled();
  abrirBusca();
  expect((await screen.findByRole("checkbox", { name: "Selecionar 123" })).getAttribute("aria-checked")).toBe("true");
});

it("hidrata seleção no buscador de 68 filtros e revalida apenas os IDs escolhidos na programação", async () => {
  const resumo = (id: string) => ({ id, brinco: id } as AnimalResumo);
  const antigo = resumo("anterior"), novo = resumo("novo");
  vi.mocked(revalidarSelecao).mockResolvedValue([antigo]);
  const identificados: AnimalPlanner[] = [{ animalId: "novo", brinco: "novo", motivos: [], tarefaId: null, visitasAbertas: [],
    impedimentoProgramacao: "Aguarda exame de aptidão" }];
  vi.mocked(previaGrupo).mockResolvedValue(previa(identificados, 1));
  const selecionar = vi.fn(), identificar = vi.fn();
  render(<SelecaoAnimaisProgramacao propriedadeId={1} data="2026-11-07" inicio="2026-11-07T08:00"
    selecionados={["anterior"]} onSelecionados={selecionar} onIdentificados={identificar} />);
  expect(screen.getByRole("button", { name: "Selecionar animais" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Buscar no rebanho" }));
  await screen.findByRole("dialog", { name: "Busca 68 filtros" });
  expect(revalidarSelecao).toHaveBeenCalledWith(["anterior"], {
    propriedadeId: 1, sexo: "F", data: "2026-11-07", somenteAtivos: true,
  });
  expect(seletor.props).toMatchObject({ propriedadeId: 1, sexo: "F", data: "2026-11-07", limite: 100, inicial: [antigo] });
  expect(previaGrupo).not.toHaveBeenCalled();
  await act(async () => { await seletor.props!.onConfirmar([novo]); });
  expect(previaGrupo).toHaveBeenCalledWith(1, "2026-11-07", expect.objectContaining({
    tipo: "INICIAR_IATF", incluidosManualmente: ["novo"],
  }), 1, 100, "2026-11-07T11:00:00.000Z", true);
  expect(identificar).toHaveBeenCalledWith(identificados);
  expect(selecionar).toHaveBeenCalledWith(["novo"]);
});

it("preserva a seleção se a consulta restrita devolver um animal ausente", async () => {
  vi.mocked(revalidarSelecao).mockResolvedValue([]);
  vi.mocked(previaGrupo).mockResolvedValue(previa([], 0));
  const selecionar = vi.fn(), identificar = vi.fn();
  render(<SelecaoAnimaisProgramacao propriedadeId={1} data="2026-11-07" selecionados={[]}
    onSelecionados={selecionar} onIdentificados={identificar} />);
  fireEvent.click(screen.getByRole("button", { name: "Buscar no rebanho" }));
  await screen.findByRole("dialog", { name: "Busca 68 filtros" });
  await expect(seletor.props!.onConfirmar([{ id: "novo" } as AnimalResumo])).rejects.toThrow(/seleção mudou/);
  expect(selecionar).not.toHaveBeenCalled();
  expect(identificar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar busca rebanho" }));
  expect(screen.queryByRole("dialog", { name: "Busca 68 filtros" })).toBeNull();
});


it("descarta a hidratação anterior quando muda o contexto da programação", async () => {
  let hidratar: (animais: AnimalResumo[]) => void = () => undefined;
  vi.mocked(revalidarSelecao).mockImplementationOnce(() => new Promise(resolve => { hidratar = resolve; }));
  const selecionar = vi.fn(), identificar = vi.fn();
  const props = { propriedadeId: 1, data: "2026-11-07", selecionados: ["a"], onSelecionados: selecionar, onIdentificados: identificar };
  const view = render(<SelecaoAnimaisProgramacao {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Buscar no rebanho" }));
  expect(screen.getByRole("status").textContent).toContain("Consultando seleção");
  view.rerender(<SelecaoAnimaisProgramacao {...props} propriedadeId={2} />);
  await act(async () => { hidratar([{ id: "a" } as AnimalResumo]); });
  expect(screen.queryByRole("dialog", { name: "Busca 68 filtros" })).toBeNull();
  expect(selecionar).not.toHaveBeenCalled();
  expect(identificar).not.toHaveBeenCalled();
});

it("permite tentar novamente após falha ao recuperar o grupo inicial", async () => {
  vi.mocked(revalidarSelecao).mockRejectedValueOnce(new Error("Falha na consulta"));
  const props = { propriedadeId: 1, data: "2026-11-07", selecionados: ["a"], onSelecionados: vi.fn(), onIdentificados: vi.fn() };
  render(<SelecaoAnimaisProgramacao {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Buscar no rebanho" }));
  await screen.findByText("Falha na consulta");
  expect(screen.queryByRole("dialog", { name: "Busca 68 filtros" })).toBeNull();
  expect(props.onSelecionados).not.toHaveBeenCalled();
  const animal = { id: "a" } as AnimalResumo;
  vi.mocked(revalidarSelecao).mockResolvedValueOnce([animal]);
  fireEvent.click(screen.getByRole("button", { name: "Buscar no rebanho" }));
  await screen.findByRole("dialog", { name: "Busca 68 filtros" });
  expect(seletor.props?.inicial).toEqual([animal]);
  expect(screen.queryByText("Falha na consulta")).toBeNull();
});

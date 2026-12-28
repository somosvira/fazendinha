// @vitest-environment jsdom
import "../../../lib/controles.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SeletorAnimais, revalidarSelecao } from "./SeletorAnimais";
import { obterCatalogos, consultarBusca } from "../api";
import type { AnimalResumo, Catalogos } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  consultarBusca: vi.fn(),
  obterCatalogos: vi.fn(),
}));

const catalogos: Catalogos = {
  racas: [],
  motivosBaixa: [],
  propriedades: [{ id: 1, nome: "Sede", apelido: "Apelido antigo" }],
  lotes: [{ id: "lote-1", nome: "Lote A", propriedadeId: 1 }, { id: "lote-2", nome: "Lote B", propriedadeId: 1 }],
};

const catVaca = { id: "cat-vaca", nome: "Vaca" };

function criarAnimal(overrides: Partial<AnimalResumo>): AnimalResumo {
  return {
    id: "a1", brinco: "0001", nome: null, sexo: "F", categoria: catVaca, categoriaOrigem: "AUTOMATICA", categoriaCalculada: catVaca, idadeMeses: 30, idadeNaBaixa: false,
    dataNascimento: "2023-01-01", dataEntrada: "2023-01-01", origem: "NASCIDO",
    propriedade: { id: 1, nome: "Sede" }, lote: null, aptidao: "LEITE", papelReprodutivo: "NENHUM",
    composicaoRotulo: "", ultimoPeso: null, situacao: "ATIVO",
    gmdRecente: null, noLocalDesde: null, baixa: null,
    ...overrides,
  };
}

const painelVazio = { totalAtivos: 0, porCategoria: [], porSitio: [], femeasAtivas: 0, receptorasAtivas: 0 };

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.HTMLElement.prototype.scrollIntoView=vi.fn();
  vi.mocked(obterCatalogos).mockResolvedValue(catalogos);
});

describe("SeletorAnimais integrado à busca", () => {
  const animal = criarAnimal({ id: "a1", brinco: "0001", nome: "Lua" });
  const atualizado = { ...animal, nome: "Lua nova", valores: {} };
  const resultado = (itens: AnimalResumo[]) => ({ itens: itens.map(a=>({...a,valores:{}})), total: itens.length, painel:painelVazio, opcoes:{} });

  it("envia as restrições fixas, revalida os IDs e entrega os registros atuais ao formulário", async () => {
    vi.mocked(consultarBusca).mockImplementation(async (consulta) =>
      resultado("animalIds" in consulta ? [atualizado] : [animal]) as never);
    const onConfirmar=vi.fn(), onCancelar=vi.fn();
    render(<SeletorAnimais propriedadeId={1} sexo="F" excluirLoteId="lote-2" excluirAnimalId="a3" data="2026-12-21" unica
      titulo="Selecionar matriz" onConfirmar={onConfirmar} onCancelar={onCancelar}/>);
    expect(await screen.findByRole("dialog",{name:"Selecionar matriz"})).toBeTruthy();
    expect((screen.getByRole("combobox",{name:"Situação"}) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("combobox",{name:"Sexo"}) as HTMLButtonElement).disabled).toBe(true);
    const restricoes={propriedadeId:1,sexo:"F",excluirLoteId:"lote-2",excluirAnimalId:"a3",data:"2026-12-21",somenteAtivos:true};
    fireEvent.click((await screen.findAllByRole("checkbox",{name:"Selecionar 0001 Lua"}))[0]);
    expect(consultarBusca).toHaveBeenCalledWith(expect.objectContaining(restricoes),expect.any(AbortSignal));
    fireEvent.click(screen.getByRole("button",{name:"Usar animal (1)"}));
    await waitFor(()=>expect(onConfirmar).toHaveBeenCalledWith([atualizado]));
    expect(consultarBusca).toHaveBeenCalledWith(expect.objectContaining({...restricoes,animalIds:["a1"],filtros:{},colunas:[],page:1,pageSize:200}),expect.any(AbortSignal));
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it("revalida pelo sítio escolhido em Consolidado e rejeita um animal que mudou de sítio", async () => {
    const transferido = { ...animal, propriedade: { id: 2, nome: "Outro" } };
    vi.mocked(consultarBusca).mockImplementation(async consulta =>
      resultado(consulta.animalIds ? [transferido] : [animal]) as never);
    const onConfirmar = vi.fn();
    render(<SeletorAnimais onConfirmar={onConfirmar} onCancelar={vi.fn()} />);
    fireEvent.change(await screen.findByRole("combobox", { name: "Sítio" }), { target: { value: "1" } });
    fireEvent.click((await screen.findAllByRole("checkbox", { name: "Selecionar 0001 Lua" }))[0]);
    fireEvent.click(screen.getByRole("button", { name: "Continuar (1)" }));
    expect((await screen.findByRole("alert")).textContent).toContain("A seleção mudou");
    expect(consultarBusca).toHaveBeenLastCalledWith(
      expect.objectContaining({ propriedadeId: 1, animalIds: ["a1"] }), expect.any(AbortSignal),
    );
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it("descarta uma confirmação pendente se o formulário trocar o sítio", async () => {
    let liberar!: () => void;
    const pendente = new Promise<void>(resolver => { liberar = resolver; });
    vi.mocked(consultarBusca).mockImplementation(async consulta => {
      if (consulta.animalIds) await pendente;
      return resultado([animal]) as never;
    });
    const props = { onConfirmar: vi.fn(), onCancelar: vi.fn(), inicial: [animal] };
    const { rerender } = render(<SeletorAnimais {...props} propriedadeId={1} />);
    await screen.findAllByRole("checkbox", { name: "Selecionar 0001 Lua" });
    fireEvent.click(screen.getByRole("button", { name: "Continuar (1)" }));
    const sinal = vi.mocked(consultarBusca).mock.calls.at(-1)?.[1];
    expect(sinal?.aborted).toBe(false);
    rerender(<SeletorAnimais {...props} propriedadeId={2} />);
    expect(sinal?.aborted).toBe(true);
    await act(async () => liberar());
    expect(props.onConfirmar).not.toHaveBeenCalled();
  });

  it("preserva a seleção inicial, mas cancelar não revalida nem confirma",async()=>{
    vi.mocked(consultarBusca).mockResolvedValue(resultado([animal]));
    const onConfirmar=vi.fn(),onCancelar=vi.fn();
    render(<SeletorAnimais animaisIniciais={[animal]} onConfirmar={onConfirmar} onCancelar={onCancelar}/>);
    expect((await screen.findAllByRole("checkbox",{name:"Selecionar 0001 Lua"}))[0]).toHaveProperty("checked",true);
    fireEvent.click(screen.getByRole("button",{name:"Cancelar"}));
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(vi.mocked(consultarBusca).mock.calls.some(([consulta])=>"animalIds" in consulta)).toBe(false);
  });

  it("mantém o formulário intacto se a revalidação não encontrar animal selecionado",async()=>{
    vi.mocked(consultarBusca).mockImplementation(async consulta=>resultado("animalIds" in consulta?[]:[animal]) as never);
    const onConfirmar=vi.fn(),onCancelar=vi.fn();
    render(<SeletorAnimais inicial={[animal]} onConfirmar={onConfirmar} onCancelar={onCancelar}/>);
    await screen.findAllByRole("checkbox",{name:"Selecionar 0001 Lua"});
    fireEvent.click(screen.getByRole("button",{name:"Continuar (1)"}));
    expect((await screen.findByRole("alert")).textContent).toContain("A seleção mudou");
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it("permite genitores históricos, enviados com a restrição de baixados desativada",async()=>{
    vi.mocked(consultarBusca).mockResolvedValue(resultado([animal]));
    render(<SeletorAnimais unica incluirBaixados sexo="F" onConfirmar={vi.fn()} onCancelar={vi.fn()}/>);
    await screen.findAllByRole("checkbox",{name:"Selecionar 0001 Lua"});
    expect((screen.getByRole("combobox",{name:"Situação"}) as HTMLButtonElement).disabled).toBe(false);
    expect(consultarBusca).toHaveBeenCalledWith(expect.objectContaining({sexo:"F",somenteAtivos:false,filtros:{}}),expect.any(AbortSignal));
  });

  it("seleciona todos os resultados das páginas da consulta, conserva os IDs anteriores e só confirma explicitamente", async () => {
    const encontrados = Array.from({ length: 205 }, (_, i) => criarAnimal({ id: `a${i + 10}`, brinco: `BR-${i}` }));
    const todos = [animal, ...encontrados];
    vi.mocked(consultarBusca).mockImplementation(async consulta => {
      const ids = consulta.animalIds;
      if (ids) return resultado(todos.filter(a => ids.includes(a.id))) as never;
      const inicio = (consulta.page - 1) * consulta.pageSize;
      const itens = encontrados.slice(inicio, inicio + consulta.pageSize);
      return { ...resultado(itens), total: encontrados.length } as never;
    });
    const onConfirmar = vi.fn();
    render(<SeletorAnimais propriedadeId={1} excluirLoteId="lote-2" inicial={[animal]} onConfirmar={onConfirmar} onCancelar={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar os 205 encontrados" }));
    await screen.findByRole("button", { name: "Continuar (206)" });
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(consultarBusca).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 1, excluirLoteId: "lote-2", somenteAtivos: true, page: 1, pageSize: 200, filtros: { status: ["Ativo"] } }), expect.any(AbortSignal));
    expect(consultarBusca).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 1, excluirLoteId: "lote-2", somenteAtivos: true, page: 2, pageSize: 200, filtros: { status: ["Ativo"] } }), expect.any(AbortSignal));
    fireEvent.click(screen.getByRole("button", { name: "Continuar (206)" }));
    await waitFor(() => expect(onConfirmar).toHaveBeenCalledWith(todos.map(a => ({ ...a, valores: {} }))));
  });

  it("desabilita selecionar todos quando a consulta excede o limite do formulário", async () => {
    vi.mocked(consultarBusca).mockResolvedValue({ ...resultado([animal]), total: 101 });
    render(<SeletorAnimais limite={100} onConfirmar={vi.fn()} onCancelar={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Selecionar os 101 encontrados" })).toHaveProperty("disabled", true);
    expect(vi.mocked(consultarBusca).mock.calls.some(([consulta]) => consulta.pageSize === 200)).toBe(false);
  });

  it("conserva o grupo anterior se o conjunto inteiro não cabe no limite", async () => {
    const encontrados = Array.from({ length: 21 }, (_, i) => criarAnimal({ id: `a${i + 10}`, brinco: `BR-${i}` }));
    vi.mocked(consultarBusca).mockImplementation(async consulta => ({ ...resultado(encontrados.slice(0, consulta.pageSize)), total: encontrados.length }) as never);
    render(<SeletorAnimais limite={21} inicial={[animal]} onConfirmar={vi.fn()} onCancelar={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar os 21 encontrados" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Limite de 21 animais");
    expect(screen.getByRole("button", { name: "Continuar (1)" })).toBeTruthy();
  });

  it("não adiciona uma seleção parcial quando os resultados mudam durante a paginação", async () => {
    const encontrados = Array.from({ length: 205 }, (_, i) => criarAnimal({ id: `a${i + 10}`, brinco: `BR-${i}` }));
    vi.mocked(consultarBusca).mockImplementation(async consulta => ({
      ...resultado(encontrados.slice(0, consulta.pageSize)), total: consulta.page === 2 ? 206 : encontrados.length,
    }) as never);
    render(<SeletorAnimais inicial={[animal]} onConfirmar={vi.fn()} onCancelar={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar os 205 encontrados" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Os resultados mudaram");
    expect(screen.getByRole("button", { name: "Continuar (1)" })).toBeTruthy();
  });

  it("ignora o conjunto anterior ao mudar os critérios durante a seleção em lote", async () => {
    const encontrados = Array.from({ length: 21 }, (_, i) => criarAnimal({ id: `a${i + 10}`, brinco: `BR-${i}` }));
    let liberar!: () => void;
    const pendente = new Promise<void>(resolver => { liberar = resolver; });
    vi.mocked(consultarBusca).mockImplementation(async consulta => {
      if (consulta.pageSize === 200) await pendente;
      if (consulta.busca) return resultado([animal]) as never;
      return { ...resultado(encontrados.slice(0, consulta.pageSize)), total: encontrados.length } as never;
    });
    render(<SeletorAnimais inicial={[animal]} onConfirmar={vi.fn()} onCancelar={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar os 21 encontrados" }));
    const sinal = vi.mocked(consultarBusca).mock.calls.at(-1)?.[1];
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar animal" }), { target: { value: "outro" } });
    await waitFor(() => expect(sinal?.aborted).toBe(true));
    await act(async () => liberar());
    expect(screen.getByRole("button", { name: "Continuar (1)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continuar (22)" })).toBeNull();
  });

  it("revalida mais de 200 identificações em lotes e conserva a ordem de entrada",async()=>{
    const ids=Array.from({length:201},(_,i)=>`a${i}`);
    vi.mocked(consultarBusca).mockImplementation(async consulta=>{
      const lote = consulta.animalIds ?? [];
      return resultado([...lote].reverse().map(id=>({...animal,id}))) as never;
    });
    const animais=await revalidarSelecao(ids,{propriedadeId:1,somenteAtivos:true});
    expect(animais.map(a=>a.id)).toEqual(ids);
    expect(consultarBusca).toHaveBeenCalledTimes(2);
    expect(consultarBusca).toHaveBeenNthCalledWith(1,expect.objectContaining({animalIds:ids.slice(0,200),propriedadeId:1,somenteAtivos:true}),undefined);
    expect(consultarBusca).toHaveBeenNthCalledWith(2,expect.objectContaining({animalIds:ids.slice(200)}),undefined);
  });
});

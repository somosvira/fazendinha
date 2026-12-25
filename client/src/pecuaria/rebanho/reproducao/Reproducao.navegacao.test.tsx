// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Reproducao } from "./Reproducao";
// Transforma a rotina antes de medir as interações do teste com o DOM.
import "./ConteudoReproducao";
import { ReproducaoIndividual } from "./ReproducaoIndividual";
import { obterMatrizesProgramacao, obterReproducao } from "./api";
import { setPropriedadeAtiva } from "../../../propriedadeScope";
import { Iatf } from "./Iatf";
import { ElegibilidadeAnimal } from "./ElegibilidadeAnimal";
vi.mock("./IndicadoresReprodutivos", () => ({ IndicadoresReprodutivos: ({ propriedadeId }: { propriedadeId: number }) => <p>Indicadores do sítio {propriedadeId}</p> }));
vi.mock("./ConfiguracaoReprodutiva", () => ({ ConfiguracaoReprodutiva: ({ propriedadeId }: { propriedadeId: number }) => <p>Política do sítio {propriedadeId}</p> }));
vi.mock("./PartosPosParto", () => ({ PartosPosParto: ({ propriedadeId }: { propriedadeId: number; podeLancar: boolean }) => <p>Partos do sítio {propriedadeId}</p> }));
vi.mock("../../../api/propriedades", () => ({ listarPropriedades: vi.fn().mockResolvedValue([{ id: 7, nome: "Escola" }, { id: 8, nome: "Destino" }]) }));
vi.mock("./ElegibilidadeAnimal", () => ({ ElegibilidadeAnimal: vi.fn(({ propriedadeId }: { propriedadeId: number }) => <p>Elegibilidade no sítio {propriedadeId}</p>) }));
vi.mock("./api", () => ({obterMatrizesProgramacao:vi.fn().mockResolvedValue([]),obterReproducao:vi.fn(),reqV4:vi.fn().mockImplementation(async (path: string) => path.startsWith("/reproducao/acompanhamento?") ? { itens: [], total: 0, pagina: 1, porPagina: 10, resumo: { total: 0, pendentes: 0, resolvidas: 0, encerradas: 0, semData: 0 } } : [])}));
vi.mock("./ListaManejoReprodutivo", () => ({ ListaManejoReprodutivo: ({ propriedadeId }: { propriedadeId: number }) => <p>Animais e acompanhamentos do sítio {propriedadeId}</p> }));
vi.mock("./VisaoGeralReprodutiva",()=>({VisaoGeralReprodutiva:({propriedadeId}:{propriedadeId:number})=><p>Visão geral operacional do sítio {propriedadeId}</p>}));
vi.mock("./Iatf", () => ({Iatf:vi.fn(()=>null)}));
vi.mock("./Exposicoes", () => ({Exposicoes:()=>null}));
vi.mock("./RegrasSanitarias", () => ({RegrasSanitarias:()=>null}));
vi.mock("./AcompanhamentoReprodutivo", () => ({AcompanhamentoReprodutivo:()=>null}));
vi.mock("./FormReproducao", () => ({FormReproducao:({animalInicial,acao}:{animalInicial:string;acao:string})=><p>Formulário {acao} {animalInicial}</p>}));
vi.mock("./DetalheFato", () => ({DetalheFato:({fato}:{fato:{id:string}})=><p>Origem {fato.id}</p>}));
vi.mock("./DetalheParto", () => ({DetalheParto:vi.fn(({id,propriedadeId}:{id:string;propriedadeId:number})=><p>Parto {id} do sítio {propriedadeId}</p>)}));
import { DetalheParto } from "./DetalheParto";
afterEach(() => { cleanup(); vi.clearAllMocks(); setPropriedadeAtiva(null); });
it("popstate entre consultas da mesma página troca animal, origem e abre parto", async()=>{
  const base={animais:[],tentativas:[],avaliacoes:[],partos:[],restricoes:[]};
  vi.mocked(obterReproducao).mockImplementation(async id=>({...base,avaliacoes:id === "b" ? [{id:"av",animalId:"b",data:"2026-10-13"}] : []}));
  window.history.replaceState(null,"","/pecuaria/reproducao?animalId=a");
  render(<Reproducao podeLancar />);
  await waitFor(()=>expect(obterReproducao).toHaveBeenLastCalledWith("a"));
  window.history.pushState(null,"","/pecuaria/reproducao?animalId=b&fatoId=av");
  fireEvent(window,new PopStateEvent("popstate"));
  await screen.findByText("Origem av");
  expect(obterReproducao).toHaveBeenLastCalledWith("b");
  window.history.pushState(null,"","/pecuaria/reproducao?animalId=c&acao=parto");
  fireEvent(window,new PopStateEvent("popstate"));
  await screen.findByRole("dialog", { name: "Registrar parto" });
  expect(screen.queryByText("Formulário parto c")).toBeNull();
  await waitFor(()=>expect(obterReproducao).toHaveBeenLastCalledWith("c"));
});


it("troca rotina pela URL preservando filtros e deep links e responde ao histórico", async () => {
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao?q=Matriz&situacao=GESTANTE&animalId=a&fatoId=f#origem");
  vi.mocked(obterReproducao).mockResolvedValue({ animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [] });
  render(<Reproducao podeLancar={false} />);
  fireEvent.click(screen.getByRole("tab", { name: "Partos e pós-parto" }));
  await screen.findByText("Partos do sítio 7");
  const url = new URL(window.location.href);
  expect(url.searchParams.get("rotina")).toBe("partos");
  expect(url.searchParams.get("q")).toBe("Matriz");
  expect(url.searchParams.get("animalId")).toBe("a");
  expect(url.searchParams.get("fatoId")).toBe("f");
  expect(url.hash).toBe("#origem");
  expect(screen.queryByRole("tab", { name: "Política reprodutiva" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Política reprodutiva" })).toBeNull();
});
it("a aba Indicadores, oculta por ora, leva à visão geral", async () => {
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=indicadores");
  render(<Reproducao podeLancar={false} />);
  expect(await screen.findByText("Visão geral operacional do sítio 7")).toBeTruthy();
  expect(screen.queryByText(/Indicadores do sítio/)).toBeNull();
});
it.each([["partos", "Partos do sítio"]])("consolidado soma os sítios em %s, sem seletor na página", async (rotina, texto) => {
  setPropriedadeAtiva(null);
  window.history.replaceState(null, "", `/pecuaria/reproducao?rotina=${rotina}`);
  render(<Reproducao podeLancar />);
  expect((await screen.findByText(new RegExp(texto))).textContent?.trim()).toBe(texto);
  expect(screen.queryByRole("heading", { name: "Escolha um sítio" })).toBeNull();
  expect(screen.queryByLabelText("Sítio da consulta")).toBeNull();
});
it("Todos os sítios mostra a visão geral consolidada em vez de pedir um sítio", async () => {
  setPropriedadeAtiva(null);
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=geral");
  render(<Reproducao podeLancar />);
  await screen.findByText("Visão geral operacional do sítio");
  expect(screen.queryByRole("heading", { name: "Escolha um sítio" })).toBeNull();
});
it("elegibilidade individual recebe localização comprovada mesmo com outro sítio ativo", async () => {
  setPropriedadeAtiva(99);
  window.history.replaceState(null, "", "/pecuaria/rebanho/animais/a#reproducao");
  // A aptidão de hoje pertence ao efetivo atual; a fixture precisa conter a matriz.
  vi.mocked(obterReproducao).mockResolvedValue({ animais: [{ animalId: "a", brinco: "M-01", nome: null, situacao: "VAZIA", partos: 0, tentativasCiclo: 0, gestacao: null, restricoes: [] }], tentativas: [], avaliacoes: [], partos: [], restricoes: [] });
  render(<ReproducaoIndividual animalId="a" propriedadeId={7} podeLancar />);
  fireEvent.click(await screen.findByRole("button", { name: "Aptidão e restrições" }));
  await screen.findByText("Elegibilidade no sítio 7");
  expect(obterReproducao).toHaveBeenCalledWith("a", 7);
  expect(vi.mocked(ElegibilidadeAnimal).mock.calls.at(-1)?.[0]).toMatchObject({ animalId: "a", propriedadeId: 7, podeLancar: true });
});

it("link direto da programação recebe as matrizes e a indicação de restrição sem carregar o histórico", async()=>{
 setPropriedadeAtiva(7);
 const animais=[{animalId:"a",brinco:"M-01",nome:null,temRestricao:true}];
 vi.mocked(obterMatrizesProgramacao).mockResolvedValueOnce(animais);
 window.history.replaceState(null,"","/pecuaria/reproducao/programacoes/programacao?sitio=7");
 render(<Reproducao podeLancar/>);
 await waitFor(()=>expect(vi.mocked(Iatf).mock.calls.at(-1)?.[0]).toMatchObject({programacaoId:"programacao",animais,propriedadeId:7,podeLancar:true}));
 expect(obterMatrizesProgramacao).toHaveBeenCalledWith(7,expect.any(AbortSignal));
 expect(obterReproducao).not.toHaveBeenCalled();
});

it("animais e acompanhamentos é a entrada padrão e conserva todas as rotinas e os aliases históricos", async () => {
  vi.mocked(obterReproducao).mockResolvedValue({
    animais: [],
    tentativas: [],
    avaliacoes: [],
    partos: [],
    restricoes: [],
  });
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao");
  render(<Reproducao podeLancar={false} />);
  expect(
    await screen.findByText("Animais e acompanhamentos do sítio 7"),
  ).toBeTruthy();
  for (const nome of [
    "Visão geral",
    "Animais e acompanhamentos",
    "Agenda",
    "Protocolos",
    "Partos e pós-parto",
    "Histórico",
  ])
    expect(screen.getByRole("tab", { name: nome })).toBeTruthy();
  expect(screen.queryByRole("tab", { name: "Indicadores" })).toBeNull();
  expect(obterReproducao).not.toHaveBeenCalled();
  window.history.pushState(
    null,
    "",
    "/pecuaria/reproducao?rotina=ciclos&visao=historico&animalId=matriz&acao=avaliacao",
  );
  fireEvent(window, new PopStateEvent("popstate"));
  await waitFor(() =>
    expect(obterReproducao).toHaveBeenLastCalledWith("matriz", 7),
  );
  expect(screen.queryByText("Formulário avaliacao matriz")).toBeNull();
});

it("programa protocolo pelo cabeçalho da visão geral preservando o sítio e os filtros", async () => {
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=geral&iatfBusca=Grupo#consulta");
  vi.mocked(obterReproducao).mockResolvedValue({ animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [] });
  render(<Reproducao podeLancar />);
  fireEvent.click(screen.getByRole("button", { name: "Programar protocolo" }));
  await waitFor(() => expect(vi.mocked(Iatf).mock.lastCall?.[0]).toMatchObject({ propriedadeId: 7, solicitarProgramacao: true, paginaProgramacao: true, acaoProgramarNoCabecalho: true }));
  expect(window.location.pathname).toBe("/pecuaria/reproducao/programacoes/nova");
  expect(new URLSearchParams(window.location.search).get("retorno")).toBe("/pecuaria/reproducao?rotina=geral&iatfBusca=Grupo#consulta");
});
it("em Consolidado, abrir um parto passa a sidebar para o sítio do parto", async () => {
  setPropriedadeAtiva(null);
  window.history.replaceState(null, "", "/pecuaria/reproducao/partos/p1?sitio=8");
  const onSelecionarSitio = vi.fn();
  render(<Reproducao podeLancar onSelecionarSitio={onSelecionarSitio} />);
  await waitFor(() => expect(onSelecionarSitio).toHaveBeenCalledWith(8));
});
it("em Todos os sítios, abrir um protocolo passa a sidebar para o sítio do protocolo", async () => {
  setPropriedadeAtiva(null);
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/g1?retorno=%2Fpecuaria%2Freproducao&sitio=8");
  const onSelecionarSitio = vi.fn();
  render(<Reproducao podeLancar onSelecionarSitio={onSelecionarSitio} />);
  await waitFor(() => expect(onSelecionarSitio).toHaveBeenCalledWith(8));
});
it("com um sítio já escolhido, abrir um parto não troca a sidebar", async () => {
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao/partos/p1?sitio=8");
  const onSelecionarSitio = vi.fn();
  render(<Reproducao podeLancar onSelecionarSitio={onSelecionarSitio} />);
  await screen.findByRole("heading", { name: "Parto e pós-parto" });
  expect(onSelecionarSitio).not.toHaveBeenCalled();
});

it.each([null, 7])("abre o parto do sítio explícito da ficha com a sidebar em %s e retorna ao ciclo filtrado", async sitioAtivo => {
  setPropriedadeAtiva(sitioAtivo);
  const retorno = "/pecuaria/rebanho/animais/a?sitio=8&historicoCiclo=fechado&historicoVisual=tabela&historicoTipos=Parto#reproducao";
  const consulta = new URLSearchParams({ sitio: "8", retorno });
  window.history.replaceState(null, "", `/pecuaria/reproducao/partos/p1?${consulta}`);
  const onSelecionarSitio = vi.fn();
  render(<Reproducao podeLancar={false} onSelecionarSitio={onSelecionarSitio} />);
  await screen.findByText("Parto p1 do sítio 8");
  expect(vi.mocked(DetalheParto).mock.calls.at(-1)?.[0]).toMatchObject({ id: "p1", propriedadeId: 8, podeLancar: false, retornoFicha: retorno });
  expect(onSelecionarSitio).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Voltar à ficha" }));
  expect(location.pathname + location.search + location.hash).toBe(retorno);
});

it("abre a programação do sítio indicado pela participação na ficha", async () => {
  setPropriedadeAtiva(7);
  const painel = { animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [] };
  vi.mocked(obterReproducao).mockResolvedValue(painel);
  const consulta = new URLSearchParams({ sitio: "8", participacaoId: "p8", retorno: "/pecuaria/rebanho/animais/a?sitio=8#reproducao" });
  window.history.replaceState(null, "", `/pecuaria/reproducao/programacoes/programacao?${consulta}`);
  render(<Reproducao podeLancar={false} />);
  await waitFor(() => expect(vi.mocked(Iatf).mock.calls.at(-1)?.[0]).toMatchObject({ programacaoId: "programacao", propriedadeId: 8, podeLancar: false }));
  expect(obterMatrizesProgramacao).toHaveBeenCalledWith(8, expect.any(AbortSignal));
});

it("abre Histórico como aba e volta aos animais sem arrastar o destino de uma tentativa", async () => {
  setPropriedadeAtiva(7);
  const url = "/pecuaria/reproducao?rotina=ciclos&visao=historico&animalId=a&tentativaId=t&sitio=7&lote=l1&ordem=situacao";
  window.history.replaceState(null, "", url);
  vi.mocked(obterReproducao).mockResolvedValue({
    animais: [], avaliacoes: [], partos: [], restricoes: [],
    tentativas: [{ id: "t", animalId: "a", data: "2026-12-05", tipo: "IA" }],
  });
  render(<Reproducao podeLancar={false} />);
  await screen.findByText("Origem t");
  expect(screen.getByRole("tab", { name: "Histórico" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(screen.getByRole("tab", { name: "Animais e acompanhamentos" }));
  await screen.findByText("Animais e acompanhamentos do sítio 7");
  const parametros = new URLSearchParams(location.search);
  for (const k of ["visao", "animalId", "tentativaId"]) expect(parametros.has(k)).toBe(false);
  expect(parametros.get("lote")).toBe("l1");
  expect(parametros.get("ordem")).toBe("situacao");
  fireEvent.click(screen.getByRole("tab", { name: "Histórico" }));
  await screen.findByRole("table", { name: "Histórico reprodutivo" });
  expect(new URLSearchParams(location.search).get("rotina")).toBe("historico");
  expect(obterReproducao).toHaveBeenLastCalledWith(undefined, 7);
  expect(screen.queryByText("Origem t")).toBeNull();
});

it("não mistura os animais indicados com outro sítio ativo ao iniciar a programação", async () => {
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/nova?sitio=8&acao=prepararIatf&animalIndicado=abc");
  render(<Reproducao podeLancar />);
  expect(await screen.findByText(/Escolha no seletor de sítio/)).toBeTruthy();
  expect(Iatf).not.toHaveBeenCalled();
});

it("mantém o acesso direto à programação fechado para quem só consulta", async () => {
  setPropriedadeAtiva(7);
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/nova?sitio=7&acao=prepararIatf&animalIndicado=abc");
  render(<Reproducao podeLancar={false} />);
  expect(await screen.findByText(/não tem permissão para programar/)).toBeTruthy();
  expect(Iatf).not.toHaveBeenCalled();
  expect(obterReproducao).not.toHaveBeenCalled();
});

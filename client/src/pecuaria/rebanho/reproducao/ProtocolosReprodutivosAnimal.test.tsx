// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProtocolosReprodutivosAnimal, useHistoricoProtocolosReprodutivos } from "./ProtocolosReprodutivosAnimal";
import { listarProtocolosAnimal } from "../protocolos/api";
vi.mock("../protocolos/api", () => ({ listarProtocolosAnimal: vi.fn() }));
const participacao={id:"p1",animalId:"a",propriedadeId:2,protocolo:{id:"proto",nome:"Acompanhamento gestacional",versao:1},programacao:null,inicioReferencia:"2026-10-01",inicioEfetivo:"2026-10-04",encerradoEm:null,motivoEncerramento:null,fase:{total:3,atendidas:1,situacao:"EM_ANDAMENTO",atual:{nome:"Reconfirmação",numero:2,situacao:"SEM_REGISTRO"}}};
beforeEach(()=>{window.history.replaceState(null,"","/pecuaria/rebanho/animais/a#reproducao");vi.stubGlobal("ResizeObserver",class{observe(){}disconnect(){}});vi.mocked(listarProtocolosAnimal).mockResolvedValue({itens:[participacao],total:1,pagina:1,porPagina:10});});
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("mostra fase comprovada e navega ao protocolo individual mantendo retorno e sítio",async()=>{
 render(<ProtocolosReprodutivosAnimal animalId="a" propriedadeId={2}/>);
 expect(await screen.findByText("Reconfirmação · etapa 2 de 3")).toBeTruthy();
 const link=screen.getByRole("link",{name:"Ver protocolo"});expect(link.getAttribute("href")).toContain("/participacoes/p1?");expect(link.getAttribute("href")).toContain("sitio=2");
 fireEvent.change(screen.getByRole("searchbox",{name:"Buscar protocolo"}),{target:{value:"Gestacional"}});
 await waitFor(()=>expect(listarProtocolosAnimal).toHaveBeenLastCalledWith("a", 2, 1, "Gestacional", undefined, undefined));
});
function Historico(){const {eventos,erro}=useHistoricoProtocolosReprodutivos("a",2);return <div>{erro}{eventos.map(e=><p key={e.chaveHistorico}>{e.data} · {e.resultado}</p>)}</div>;}
it("histórico não transforma referência prevista ou conclusão sem data em fato ocorrido",async()=>{
 vi.mocked(listarProtocolosAnimal).mockResolvedValue({itens:[{...participacao,inicioEfetivo:null,fase:{total:3,atendidas:3,situacao:"CONCLUIDO",atual:null}},participacao,{...participacao,id:"p2",encerradoEm:"2026-10-10"}],total:3,pagina:1,porPagina:10});
 render(<Historico/>);await screen.findByText("2026-10-10 · Participação encerrada");expect(screen.queryByText(/2026-10-01/)).toBeNull();expect(screen.getAllByText("2026-10-04 · Início registrado")).toHaveLength(2);
});

it("carrega cada página uma vez e diferencia etapa realizada da etapa prevista", async () => {
 const prevista = { ...participacao, id: "prevista", inicioEfetivo: null, fase: { ...participacao.fase,
   atual: { ...participacao.fase.atual, previstaPara: "2026-10-20", tarefaId: "t1", situacao: "PREVISTO" } } };
 const realizada = { ...participacao, id: "realizada", etapasRealizadas: [{
   tarefaId: "t2", etapaId: "e2", nome: "Ultrassom", dataRealizacao: "2026-10-04", propriedadeId: 2, vinculo: null,
 }] };
 vi.mocked(listarProtocolosAnimal)
   .mockResolvedValueOnce({ itens: [prevista], total: 2, pagina: 1, porPagina: 1 })
   .mockResolvedValueOnce({ itens: [realizada], total: 2, pagina: 2, porPagina: 1 });
 render(<Historico/>);
 expect(await screen.findByText("2026-10-20 · Reconfirmação · Etapa prevista")).toBeTruthy();
 expect(screen.getByText("2026-10-04 · Ultrassom")).toBeTruthy();
 expect(listarProtocolosAnimal).toHaveBeenNthCalledWith(1, "a", 2, 1);
 expect(listarProtocolosAnimal).toHaveBeenNthCalledWith(2, "a", 2, 2);
});


it("destaca a participação coletiva fora da primeira página e preserva o sítio e o retorno", async () => {
  const retorno = "/pecuaria/rebanho/animais/a?participacaoId=p21&sitio=2#reproducao";
  history.replaceState(null, "", retorno);
  const coletiva = (n: number) => ({
    ...participacao, id: `p${n}`, programacao: { id: `g${n}`, nome: `Grupo ${n}` },
    protocolo: { ...participacao.protocolo, nome: `Protocolo ${n}` },
  });
  vi.mocked(listarProtocolosAnimal).mockImplementation(async (_, _sitio, pagina, _busca, _inicio, _fim, id) => ({
    itens: id ? [coletiva(21)] : Array.from({ length: 10 }, (_, i) => coletiva(i + 1)),
    total: id ? 1 : 21, pagina, porPagina: 10,
  }));
  render(<ProtocolosReprodutivosAnimal animalId="a" propriedadeId={2} />);
  const selecionada = within(await screen.findByLabelText("Participação selecionada"));
  expect(selecionada.getByText("Grupo 21")).toBeTruthy();
  expect(screen.getByText("1–10 de 21 protocolos")).toBeTruthy();
  expect(listarProtocolosAnimal).toHaveBeenCalledWith("a", 2, 1, undefined, undefined, undefined, "p21");
  const link = new URL(selecionada.getByRole<HTMLAnchorElement>("link", { name: "Ver protocolo" }).href);
  expect(link.pathname).toBe("/pecuaria/reproducao/programacoes/g21");
  expect(link.searchParams.get("participacaoId")).toBe("p21");
  expect(link.searchParams.get("sitio")).toBe("2");
  expect(link.searchParams.get("retorno")).toBe(retorno);
});

it("separa datas e estados por participação sem inferir atraso pelo início previsto ou IA pelo nome", async () => {
  const prevista = {
    ...participacao, id: "prevista", inicioEfetivo: null, inicioReferencia: "2020-01-02",
    protocolo: { ...participacao.protocolo, nome: "IATF histórica" },
  };
  const emRevisao = { ...participacao, fase: { ...participacao.fase,
    atual: { ...participacao.fase.atual, situacao: "REGULARIZACAO_PENDENTE" },
  } };
  vi.mocked(listarProtocolosAnimal).mockResolvedValue({ itens: [prevista, emRevisao], total: 2, pagina: 1, porPagina: 10 });
  render(<ProtocolosReprodutivosAnimal animalId="a" propriedadeId={2} />);
  const [primeira, segunda] = await screen.findAllByRole("article");
  expect(primeira.textContent).toContain("Início previsto: 02/01/2020");
  expect(primeira.textContent).toContain("Início não confirmado");
  expect(primeira.textContent).not.toMatch(/atrasad|IA ausente|incompleto/i);
  expect(segunda.textContent).toContain("Início: 04/10/2026");
  expect(segunda.textContent).toContain("Regularização pendente");
});

it("não atribui o histórico anterior a outro animal ou sítio quando a nova consulta falha", async () => {
  const { result, rerender } = renderHook(({ animal, sitio }) => useHistoricoProtocolosReprodutivos(animal, sitio), {
    initialProps: { animal: "a", sitio: 2 },
  });
  await waitFor(() => expect(result.current.eventos).toHaveLength(1));
  vi.mocked(listarProtocolosAnimal).mockRejectedValueOnce(new Error("Histórico indisponível"));
  rerender({ animal: "b", sitio: 3 });
  await waitFor(() => expect(result.current.erro).toBe("Histórico indisponível"));
  expect(result.current.participacoes).toEqual([]);
  expect(result.current.eventos).toEqual([]);
  const nova = { ...participacao, id: "p2", animalId: "b", propriedadeId: 3 };
  vi.mocked(listarProtocolosAnimal).mockResolvedValueOnce({ itens: [nova], total: 1, pagina: 1, porPagina: 10 });
  act(() => result.current.repetir());
  await waitFor(() => expect(result.current.eventos).toMatchObject([{ id: "p2", animalId: "b", propriedadeId: 3 }]));
  expect(listarProtocolosAnimal).toHaveBeenLastCalledWith("b", 3, 1);
  expect(result.current.erro).toBeNull();
});

it("não apresenta a primeira página ou dados antigos como histórico completo se a atualização falhar na segunda", async () => {
  const { result } = renderHook(() => useHistoricoProtocolosReprodutivos("a", 2));
  await waitFor(() => expect(result.current.eventos).toHaveLength(1));
  vi.mocked(listarProtocolosAnimal)
    .mockResolvedValueOnce({ itens: [{ ...participacao, id: "nova" }], total: 2, pagina: 1, porPagina: 1 })
    .mockRejectedValueOnce(new Error("Segunda página indisponível"));
  act(() => result.current.repetir());
  expect(result.current.eventos).toEqual([]);
  await waitFor(() => expect(result.current.erro).toBe("Segunda página indisponível"));
  expect(result.current.participacoes).toEqual([]);
  expect(listarProtocolosAnimal).toHaveBeenLastCalledWith("a", 2, 2);
});

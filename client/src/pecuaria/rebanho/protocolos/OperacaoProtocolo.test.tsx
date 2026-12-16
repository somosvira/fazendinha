// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { OperacaoProtocolo } from "./OperacaoProtocolo";
import { navegarPara } from "../../../router";
const api = vi.hoisted(() => ({ cabecalho: vi.fn(), etapas: vi.fn(), momentos: vi.fn(), tarefas: vi.fn(), evento: vi.fn() }));
vi.mock("./api", async original => ({ ...await original<typeof import("./api")>(), obterCabecalhoProtocolo: api.cabecalho, obterEtapasProtocolo: api.etapas, obterMomentosProtocolo: api.momentos, obterTarefasProtocolo: api.tarefas, registrarEventoProtocolo: api.evento, reqProtocolo: vi.fn().mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10 }) }));
vi.mock("../../../estoque/navegacao", () => ({ podeAcessarArea: () => true }));
vi.mock("./ProcedimentosProtocolo", () => ({ ProcedimentosProtocolo: () => <section>Procedimentos e custos</section> }));
const contagens = { total: 21, atendidos: 0, pendentes: 21 };
const tarefa = (n: number) => ({ id: `t${n}`, tarefaId: `t${n}`, participacaoId: `p${n}`, etapaId: "e1", animal: { id: `a${n}`, brinco: `Animal ${n}`, nome: null }, propriedadeId: 1, situacao: "SEM_REGISTRO", previstaPara: "2026-10-19", precisaoTemporal: "DIA", realizadaEm: null, previsaoIndividual: false, ultimoEvento: null, vinculoAtual: null, acoes: { atender: true, justificar: true, adiar: true, retificar: false, regularizar: false }, tarefaOrigem: {} });
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); vi.clearAllMocks(); api.momentos.mockResolvedValue({itens:[],total:0,pagina:1,porPagina:10}); window.history.replaceState(null, "", "/pecuaria/sanidade?rodadaId=g1"); api.cabecalho.mockResolvedValue({ id: "g1", modo: "COLETIVO", tipo: "SANITARIO", nome: "Turma", protocolo: { id: "p", nome: "Vacinação", versao: 1 }, propriedadeId: 1, inicioReferencia: "2026-10-19", precisaoTemporal: "DIA", contagens }); api.etapas.mockResolvedValue({ itens: [{ id: "e1", nome: "Aplicação", ordem: 1, diaRelativo: 0, previstaPara: "2026-10-19", precisaoTemporal: "DIA", contagens }], pagina: 1, porPagina: 10, total: 1 }); api.tarefas.mockImplementation((_contexto, filtros) => Promise.resolve({ itens: Array.from({ length: filtros.pagina === 3 ? 1 : 10 }, (_, i) => tarefa((filtros.pagina - 1) * 10 + i + 1)), pagina: filtros.pagina, porPagina: 10, total: 21 })); });
afterEach(cleanup);
describe("operação real de protocolos", () => {
  it("preserva seleção entre três páginas e entrega todos os ids ao executor existente", async () => {
    const executar = vi.fn(); render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar aoExecutar={executar} />);
    const linkAnimal = await screen.findByRole("link", { name: "Animal 1" });
    const destino = new URL(linkAnimal.getAttribute("href")!, window.location.origin);
    expect(destino.hash).toBe("#sanidade");
    expect(destino.searchParams.get("participacaoId")).toBe("p1");
    expect(destino.searchParams.get("programacaoId")).toBe("g1");
    expect(destino.searchParams.get("sitio")).toBe("1");
    expect(destino.searchParams.get("retorno")).toContain("/pecuaria/sanidade?");
    fireEvent.click(await screen.findByRole("checkbox", { name: "Selecionar Animal 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Selecionar Animal 11" }));
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Selecionar Animal 21" }));
    fireEvent.click(screen.getByRole("button", { name: "Atender selecionadas (3)" }));
    expect(executar.mock.calls[0][0].map((t: { id: string }) => t.id)).toEqual(["t1", "t11", "t21"]);
    expect(api.tarefas.mock.calls.map(c => c[1].pagina)).toEqual([1, 2, 3]);
  });
  it("registra não atendimento por evento com motivo, sem chamar executor", async () => {
    api.evento.mockResolvedValue({ id: "ev" }); const executar = vi.fn(); render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar aoExecutar={executar} />);
    const linha = (await screen.findByRole("link", { name: "Animal 1" })).closest("tr")!;
    fireEvent.keyDown(within(linha).getByRole("button", { name: "Mais ações para Animal 1" }), {key:"ArrowDown"});
    fireEvent.click(await screen.findByRole("menuitem", {name:"Não atender esta etapa"}));
    fireEvent.change(screen.getByLabelText("Justificativa"), { target: { value: "Animal indisponível neste manejo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.evento).toHaveBeenCalledOnce());
    expect(api.evento.mock.calls[0][0]).toBe("t1"); expect(api.evento.mock.calls[0][1]).toMatchObject({ propriedadeId: 1, tipo: "NAO_ATENDIDO", motivo: "Animal indisponível neste manejo" }); expect(executar).not.toHaveBeenCalled();
  });
  it("sem permissão remove ações de escrita e conserva consulta", async () => {
    render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false} aoExecutar={vi.fn()} />);
    await screen.findByRole("link", { name: "Animal 1" });
    expect(screen.queryByRole("checkbox")).toBeNull(); expect(screen.queryByRole("button", { name: "Justificar" })).toBeNull(); expect(screen.queryByRole("button", { name: "Adiar" })).toBeNull();
  });
  it("troca de contexto descarta etapa antiga e página, preservando etapa do mesmo contexto fora da página de etapas", async () => {
    window.history.replaceState(null, "", "/pecuaria/sanidade?protocoloContexto=outro&etapaId=etapa-antiga&paginaTarefas=3&paginaEtapas=2");
    const tela = render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false} />);
    await screen.findByRole("link", { name: "Animal 1" });
    expect(api.tarefas.mock.calls[0][1]).toMatchObject({ etapaId: "e1", pagina: 1 });
    expect(api.etapas.mock.calls[0][1]).toBe(1);
    tela.unmount(); api.tarefas.mockClear();
    window.history.replaceState(null, "", "/pecuaria/sanidade?protocoloContexto=g1&etapaId=etapa20");
    api.etapas.mockImplementation((_contexto, pagina) => Promise.resolve({
      itens: [{ id: pagina === 2 ? "etapa20" : "e1", nome: "Aplicação", ordem: pagina, diaRelativo: 0,
        previstaPara: "2026-10-19", precisaoTemporal: "DIA", contagens }], pagina, porPagina: 10, total: 11,
    }));
    render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false} />);
    await screen.findByRole("link", { name: "Animal 1" });
    expect(api.tarefas.mock.calls[0][1].etapaId).toBe("etapa20");
  });
  it("detalhe do atendimento conserva link para o fato real com sítio e retorno", async () => {
    api.tarefas.mockResolvedValue({ itens: [{ ...tarefa(1), vinculoAtual: { tipo: "APLICACAO", id: "aplicacao1", origem: "FICHA" } }], total: 1, pagina: 1, porPagina: 10 });
    render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver atendimento" }));
    const link = await screen.findByRole("link", { name: "Abrir fato de origem" });
    expect(link.getAttribute("href")).toContain("detalheTipo=aplicacao&detalheId=aplicacao1&propriedadeId=1&retorno=");
  });

  it("restaura o contexto da agenda sem duplicar navegação e permite voltar a todas as etapas", async () => {
    window.history.replaceState(null,"","/pecuaria/sanidade?protocoloContexto=g1&momentoId=SEM_MOMENTO&etapaId=e1");
    render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar/>);
    fireEvent.click(await screen.findByRole("button",{name:"Ver todas as etapas"}));
    await waitFor(()=>expect(api.etapas).toHaveBeenLastCalledWith(expect.any(Object),1,1,undefined));
    expect(screen.queryByRole("button",{name:"Todas as ações"})).toBeNull();
  });

});

it("abre o atendimento da etapa concluída na segunda página e restaura o destino ao mudar a URL", async () => {
  const destino = "/pecuaria/reproducao/participacoes/p11?sitio=7";
  const concluida = { id: "ia", nome: "Inseminação", ordem: 11, contagens: { total: 1, atendidos: 1, pendentes: 0 } };
  const pendente = { id: "dg", nome: "Diagnóstico", ordem: 1, contagens: { total: 1, atendidos: 0, pendentes: 1 } };
  api.cabecalho.mockResolvedValue({ id: "p11", modo: "INDIVIDUAL", tipo: "REPRODUTIVO", nome: "Individual", diagnosticoIndividualEm: "2026-11-25",
    animal: { id: "a11", brinco: "11" }, protocolo: { id: "p", nome: "IATF", versao: 2 }, inicioReferencia: "2026-10-19", precisaoTemporal: "DIA", contagens });
  api.etapas.mockImplementation((_contexto, pagina) => Promise.resolve({
    itens: [{ ...(pagina === 1 ? pendente : concluida), diaRelativo: pagina, unidadeIntervalo: "DIAS", previstaPara: "2026-10-19", precisaoTemporal: "DIA" }],
    pagina, porPagina: 10, total: 11,
  }));
  api.tarefas.mockImplementation((_contexto, filtros) => Promise.resolve({
    itens: filtros.etapaId === "ia"
      ? [{ ...tarefa(11), etapaId: "ia", propriedadeId: 9, situacao: "ATENDIDO", realizadaEm: "2026-10-19",
        vinculoAtual: { tipo: "TENTATIVA", id: "tentativa-confirmada", origem: "EXECUCAO" } }]
      : [{ ...tarefa(12), participacaoId: "p11", etapaId: "dg" }],
    pagina: 1, porPagina: 10, total: 1,
  }));
  window.history.replaceState(null, "", destino);
  render(<OperacaoProtocolo participacaoId="p11" propriedadeId={7} podeLancar={false} />);
  await screen.findByRole("link", { name: "Diagnóstico" });
  expect(screen.getByText("DG individual · 25/11/2026")).toBeTruthy();

  act(() => navegarPara(`${destino}&etapaId=ia&tarefaId=t11&protocoloSituacao=PENDENTES`));
  const detalhe = await screen.findByRole("dialog", { name: /Atendimento.*Inseminação/ });
  const fato = new URL(within(detalhe).getByRole("link", { name: "Abrir fato de origem" }).getAttribute("href")!, window.location.origin);
  expect(fato.searchParams.get("fatoId")).toBe("tentativa-confirmada");
  expect(fato.searchParams.get("sitio")).toBe("7");
  expect(api.tarefas).toHaveBeenCalledWith({ participacaoId: "p11" }, { etapaId: "ia", pagina: 1, busca: "", situacao: undefined }, 7);
  expect(api.etapas).toHaveBeenCalledWith({ participacaoId: "p11" }, 2, 7, undefined, "EXECUCAO");
  expect(new URL(window.location.href).searchParams.get("tarefaId")).toBe("t11");

  act(() => navegarPara(`${destino}&etapaId=dg&tarefaId=t12`));
  await screen.findByRole("link", { name: "Diagnóstico" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(new URL(window.location.href).searchParams.get("etapaId")).toBe("dg");
});

it("localiza o atendimento exato na segunda página de animais da programação", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/g1?etapaId=e1&tarefaId=t11&participacaoId=p11&sitio=1");
  api.cabecalho.mockResolvedValue({ id: "g1", modo: "COLETIVO", tipo: "REPRODUTIVO", nome: "Grupo", protocolo: { id: "p", nome: "IATF", versao: 1 },
    inicioReferencia: "2026-10-19", precisaoTemporal: "DIA", contagens });
  api.tarefas.mockImplementation((_contexto, filtros) => Promise.resolve({
    itens: filtros.pagina === 1 ? [tarefa(1)] : [{ ...tarefa(11), situacao: "ATENDIDO",
      vinculoAtual: { tipo: "TENTATIVA", id: "tentativa-11", origem: "EXECUCAO" } }],
    total: 11, pagina: filtros.pagina, porPagina: 10,
  }));
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false} />);
  const detalhe = await screen.findByRole("dialog", { name: /Atendimento.*Animal 11/ });
  expect(within(detalhe).getByRole("link", { name: "Abrir fato de origem" }).getAttribute("href")).toContain("fatoId=tentativa-11");
  expect(new URL(window.location.href).searchParams.get("paginaTarefas")).toBe("2");
});

it("avisa quando a tarefa indicada está fora do recorte e não abre o atendimento de outra participação", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/g1?etapaId=e1&tarefaId=t1&participacaoId=outra&sitio=1");
  api.tarefas.mockResolvedValue({ itens: [{ ...tarefa(1), vinculoAtual: { tipo: "TENTATIVA", id: "de-outra-participacao", origem: "EXECUCAO" } }],
    total: 1, pagina: 1, porPagina: 10 });
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false} />);
  await screen.findByText("Atendimento não encontrado nesta etapa e sítio.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("link", { name: "Animal 1" })).toBeNull();
  expect(new URL(window.location.href).searchParams.get("tarefaId")).toBe("t1");
});
it("mantém atendimento e acompanhamento separados na mesma tabela e filtro de servidor", async () => {
  api.tarefas.mockResolvedValue({ itens: [{ ...tarefa(1), situacao: "ATENDIDO", realizadaEm: "2026-10-21", acoes: { atender: false, justificar: false, adiar: false, retificar: false, regularizar: false, reavaliar: true }, tarefaOrigem: { tipo: "AVALIACAO" }, acompanhamentoPendente: true, resultadoProcedimento: { realizacao: "REALIZADO", resultados: [{ campo: "CONCLUSAO_GESTACIONAL", valor: "INCONCLUSIVO" }] } }], total: 1, pagina: 1, porPagina: 10 });
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar />);
  const linha = (await screen.findByRole("link", { name: "Animal 1" })).closest("tr")!;
  expect(within(linha).getByText("Atendido")).toBeTruthy();
  expect(within(linha).getByText("Exame inconclusivo")).toBeTruthy();
  expect(within(linha).getByText("Acompanhamento pendente")).toBeTruthy();
  expect(within(linha).getByRole("button", { name: "Reavaliar acompanhamento" })).toBeTruthy();
  expect(within(linha).queryByRole("button", { name: "Atender" })).toBeNull();
  fireEvent.click(screen.getByRole("combobox", { name: "Situação" }));
  fireEvent.click(await screen.findByRole("option", {name:/Acompanhamentos/}));
  await waitFor(() => expect(api.tarefas).toHaveBeenLastCalledWith(expect.any(Object), expect.objectContaining({ situacao: "ACOMPANHAMENTO_PENDENTE", pagina: 1 }), 1));
  expect(new URLSearchParams(window.location.search).get("protocoloSituacao")).toBe("ACOMPANHAMENTO_PENDENTE");
});
it("coleta aguardando resultado não oferece outra coleta", async () => {
  api.tarefas.mockResolvedValue({ itens: [{ ...tarefa(1), situacao: "ATENDIDO", realizadaEm: "2026-10-21", acoes: { atender: false, justificar: false, adiar: false, retificar: false, regularizar: false }, tarefaOrigem: { tipo: "EXAME" }, acompanhamentoPendente: true, resultadoProcedimento: { realizacao: "COLETA_REGISTRADA", resultados: [] }, vinculoAtual: { tipo: "EXAME", id: "exame1", origem: "PROTOCOLO" } }], total: 1, pagina: 1, porPagina: 10 });
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar />);
  const linha = (await screen.findByRole("link", { name: "Animal 1" })).closest("tr")!;
  expect(within(linha).getByText("Coleta registrada")).toBeTruthy(); expect(within(linha).getByText("Aguardando resultado")).toBeTruthy();
  expect(within(linha).queryByRole("checkbox")).toBeNull(); expect(within(linha).queryByRole("button", { name: "Atender" })).toBeNull();
});
it("conserva registro legado sem inventar fato individual e mostra snapshot histórico", async () => {
  api.tarefas.mockResolvedValue({ itens: [{ ...tarefa(1), situacao: "ATENDIDO", realizadaEm: "2026-10-21", acoes: { atender: false, justificar: false, adiar: false, retificar: false, regularizar: false }, tarefaOrigem: { tipo: "MANEJO", realizadoSnapshot: { tipo: "MANEJO", realizadaEm: "2026-10-21", dados: { responsavel: "Registro antigo", observacao: "Manejo histórico" } } } }], total: 1, pagina: 1, porPagina: 10 });
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false} />);
  expect(await screen.findByText("Registro legado sem fato individual vinculado")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver atendimento" }));
  expect(screen.getByText("Responsável registrado: Registro antigo")).toBeTruthy();
  expect(screen.getByText("Observação registrada: Manejo histórico")).toBeTruthy();
});

it.each(["NAO_ATENDIDO", "ADIAMENTO", "RETIFICACAO_JUSTIFICATIVA"] as const)("invalida o resumo externo após %s e preserva-o se a gravação falhar", async tipo => {
  api.evento.mockRejectedValueOnce(new Error("Gravação indisponível")).mockResolvedValue({ id: "evento" });
  api.tarefas.mockResolvedValue({ itens: [{ ...tarefa(1), ultimoEvento: tipo === "RETIFICACAO_JUSTIFICATIVA" ? { id: "anterior", tipo: "NAO_ATENDIDO", motivo: "Motivo anterior", ocorridaEm: "2026-10-19" } : null, acoes: { atender: false, justificar: true, adiar: true, retificar: true, regularizar: false } }], total: 1, pagina: 1, porPagina: 10 });
  function Tela() {
    const [salvos, setSalvos] = useState(0);
    return <><p>Resumo atualizado {salvos} vezes</p><OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar aoSalvar={() => setSalvos(v => v + 1)}/></>;
  }
  render(<Tela/>);
  await screen.findByRole("link", { name: "Animal 1" });
  fireEvent.keyDown(screen.getByRole("button", {name:"Mais ações para Animal 1"}), {key:"ArrowDown"});
  if (tipo === "RETIFICACAO_JUSTIFICATIVA") {
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ver motivo" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar justificativa" }));
  } else fireEvent.click(await screen.findByRole("menuitem", { name: tipo === "ADIAMENTO" ? "Adiar atendimento" : "Não atender esta etapa" }));
  if (tipo === "ADIAMENTO") fireEvent.change(screen.getByLabelText("Nova previsão"), { target: { value: "21/10/2026" } });
  fireEvent.change(screen.getByLabelText("Justificativa"), { target: { value: "Animal indisponível para manejo" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  await screen.findByText("Gravação indisponível");
  expect(screen.getByText("Resumo atualizado 0 vezes")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  expect(await screen.findByText("Resumo atualizado 1 vezes")).toBeTruthy();
});
it("invalida o contexto externo também após execução delegada e regularização", async () => {
  api.tarefas.mockResolvedValue({ itens: [{ ...tarefa(1), acoes: { atender: true, justificar: false, adiar: false, retificar: false, regularizar: true } }], total: 1, pagina: 1, porPagina: 10 });
  function Tela() {
    const [salvos, setSalvos] = useState(0);
    return <><p>Resumo atualizado {salvos} vezes</p><OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar aoSalvar={() => setSalvos(v => v + 1)} aoExecutar={(_tarefas, aoSalvar) => aoSalvar()} regularizacao={(_tarefa, aoSalvar) => <button onClick={aoSalvar}>Concluir regularização</button>}/></>;
  }
  render(<Tela/>);
  fireEvent.click(await screen.findByRole("button", { name: "Atender" }));
  expect(await screen.findByText("Resumo atualizado 1 vezes")).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "Concluir regularização" }));
  expect(await screen.findByText("Resumo atualizado 2 vezes")).toBeTruthy();
});

it("seleciona a página na primeira coluna e encaminha retirada sem registrar não atendimento", async () => {
  const retirar = vi.fn();
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar aoExecutar={vi.fn()} aoRetirar={retirar}/>);
  const selecionar = await screen.findByRole("checkbox", {name:"Selecionar esta página"});
  fireEvent.click(selecionar);
  expect(screen.getByRole("button", {name:"Atender selecionadas (10)"})).toBeTruthy();
  const linha = screen.getByRole("link", {name:"Animal 1"}).closest("tr")!;
  expect(within(linha.children[0] as HTMLElement).getByRole("checkbox")).toBeTruthy();
  fireEvent.keyDown(within(linha).getByRole("button", {name:"Mais ações para Animal 1"}), {key:"ArrowDown"});
  fireEvent.click(await screen.findByRole("menuitem", {name:"Retirar do protocolo"}));
  expect(retirar).toHaveBeenCalledWith("p1");
  expect(api.evento).not.toHaveBeenCalled();
});

it("execução reprodutiva conserva atendidos marcados sem repetir atendimento e limpa seleção ao mudar etapa", async () => {
  api.cabecalho.mockResolvedValue({ id:"g1", modo:"COLETIVO", tipo:"REPRODUTIVO", nome:"Preparo", protocolo:{id:"p",nome:"IATF",versao:2}, inicioReferencia:"2026-10-19", precisaoTemporal:"DIA", contagens });
  api.etapas.mockResolvedValue({itens:[{id:"e1",nome:"Início",ordem:1,diaRelativo:0,previstaPara:"2026-10-19",precisaoTemporal:"DIA",contagens},{id:"e2",nome:"Retirada",ordem:2,diaRelativo:7,previstaPara:"2026-10-26",precisaoTemporal:"DIA",contagens}],pagina:1,porPagina:10,total:2});
  api.tarefas.mockResolvedValue({itens:[{...tarefa(1),situacao:"ATENDIDO",realizadaEm:"2026-10-19",acoes:{atender:false,adiar:false,justificar:false}},{...tarefa(2)}],total:2,pagina:1,porPagina:10});
  const executar=vi.fn();
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar aoExecutar={executar}/>);
  const concluido=await screen.findByRole("checkbox",{name:"Atendido Animal 1"});
  expect(screen.queryByRole("button", { name: /Mais ações para/ })).toBeNull();
  expect(concluido.getAttribute("aria-checked")).toBe("true");
  expect(concluido).toHaveProperty("disabled",true);
  fireEvent.click(screen.getByRole("checkbox",{name:"Selecionar esta página"}));
  fireEvent.click(screen.getByRole("button",{name:"Atender selecionadas (1)"}));
  expect(executar.mock.calls[0][0].map((t:{id:string})=>t.id)).toEqual(["t2"]);
  fireEvent.click(screen.getByRole("button",{name:/D7 Retirada/}));
  await waitFor(()=>expect(screen.queryByRole("button",{name:/Atender selecionadas/})).toBeNull());
  expect(screen.getByRole("checkbox",{name:"Atendido Animal 1"}).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getAllByRole("button",{name:"Selecionar pendentes elegíveis"})[0]);
  await screen.findByRole("button",{name:"Atender selecionadas (1)"});
  expect(screen.getByRole("tab",{name:"Execução"})).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Histórico da etapa"})).toBeNull();
  expect(screen.getByRole("button",{name:"Atender"}).textContent).toBe("");
  fireEvent.click(screen.getByRole("button",{name:"Reagendar"}));
  expect(screen.getByRole("dialog").textContent).toContain("Retirada");
  expect(screen.getByRole("dialog").textContent).toContain("Animal 2");
});

it("consulta atendidos no servidor e conserva filtro ao restaurar URL", async () => {
  window.history.replaceState(null,"","/pecuaria/reproducao?protocoloContexto=g1&etapaId=e1&protocoloSituacao=ATENDIDO");
  api.cabecalho.mockResolvedValue({id:"g1",modo:"COLETIVO",tipo:"REPRODUTIVO",nome:"Turma",protocolo:{id:"p",nome:"Modelo",versao:1},inicioReferencia:"2026-10-19",precisaoTemporal:"DIA",contagens});
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false}/>);
  await screen.findByRole("link",{name:"Animal 1"});
  expect(api.tarefas).toHaveBeenLastCalledWith({programacaoId:"g1"},expect.objectContaining({situacao:"ATENDIDO"}),1);
  expect(screen.getByRole("button",{name:/Atendidos/}).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button",{name:/Todos/}));
  await waitFor(()=>expect(api.tarefas).toHaveBeenLastCalledWith(expect.any(Object),expect.objectContaining({situacao:undefined}),1));
});

it("dispensa reprodutiva usa a decisão terminal real, sem fingir não atendimento",async()=>{
 api.cabecalho.mockResolvedValue({id:"g1",modo:"COLETIVO",tipo:"REPRODUTIVO",nome:"Turma",protocolo:{id:"p",nome:"Modelo",versao:1},inicioReferencia:"2026-10-19",precisaoTemporal:"DIA",contagens});
 api.tarefas.mockResolvedValue({itens:[tarefa(1)],total:1,pagina:1,porPagina:10});api.evento.mockResolvedValue({id:"ev"});
 render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar aoExecutar={vi.fn()}/>);
 fireEvent.click(await screen.findByRole("button",{name:"Dispensar etapa"}));
 fireEvent.change(screen.getByLabelText("Justificativa"),{target:{value:"Procedimento dispensado após conferência"}});
 fireEvent.click(screen.getByRole("button",{name:"Salvar"}));
 await waitFor(()=>expect(api.evento).toHaveBeenCalledWith("t1",expect.objectContaining({tipo:"DISPENSA",motivo:"Procedimento dispensado após conferência"})));
});

it("desabilita seleção da página quando todos os animais exibidos já foram atendidos", async () => {
  api.cabecalho.mockResolvedValue({ id:"g1", modo:"COLETIVO", tipo:"REPRODUTIVO", nome:"Preparo", protocolo:{id:"p",nome:"IATF",versao:2}, inicioReferencia:"2026-10-19", precisaoTemporal:"DIA", contagens });
  api.tarefas.mockResolvedValue({itens:[{...tarefa(1),situacao:"ATENDIDO",realizadaEm:"2026-10-19",acoes:{atender:false,adiar:false,justificar:false}}],total:1,pagina:1,porPagina:10});
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar/>);
  await screen.findByRole("checkbox",{name:"Atendido Animal 1"});
  expect(screen.getByRole("checkbox",{name:"Selecionar esta página"})).toHaveProperty("disabled",true);
  expect(screen.getByRole("checkbox",{name:"Atendido Animal 1"}).getAttribute("aria-checked")).toBe("true");
});

it("agrupa procedimentos antes da paginação e preserva link para procedimento da segunda página", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/g1?protocoloContexto=g1&etapaId=e11");
  api.cabecalho.mockResolvedValue({ id:"g1", modo:"COLETIVO", tipo:"REPRODUTIVO", nome:"Grupo", protocolo:{id:"p",nome:"IATF",versao:1}, inicioReferencia:"2026-10-19", precisaoTemporal:"DIA", contagens });
  const itens = Array.from({length:11}, (_, i) => ({ id:`e${i+1}`, nome:`Procedimento ${i+1}`, ordem:i+1, tipo:"MANEJO", diaRelativo:0, unidadeIntervalo:"DIAS", previstaPara:"2026-10-19", precisaoTemporal:"DIA", contagens, momento:{id:"m1",nome:"D0",ordem:1} }));
  api.etapas.mockImplementation((_ctx, pagina) => Promise.resolve({ itens: itens.slice((pagina-1)*10,pagina*10), total:11, pagina, porPagina:10 }));
  render(<OperacaoProtocolo programacaoId="g1" propriedadeId={1} podeLancar={false}/>);
  const grupo = await screen.findByRole("group", { name:"Etapas do protocolo" });
  expect(within(grupo).getAllByRole("button")).toHaveLength(1);
  expect(within(grupo).getByRole("button").textContent).toContain("11 procedimentos");
  expect((await screen.findByRole("button", {name:/Procedimento 11/})).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => expect(api.tarefas).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ etapaId:"e11" }), 1));
  expect(new URL(window.location.href).searchParams.get("etapaId")).toBe("e11");
});

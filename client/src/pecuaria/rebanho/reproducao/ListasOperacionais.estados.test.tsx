// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Visitas } from "./Visitas";
import { AcompanhamentoReprodutivo } from "./AcompanhamentoReprodutivo";
import { listarVisitas, obterSugestoesVisita, type SugestoesVisita } from "./visitas-api";
const escopo = vi.hoisted(() => ({ propriedadeId: null as number | null }));
vi.mock("../../../api/propriedades", () => ({ usePropriedades: () => ({ data: [{ id: 7, nome: "Escola", ativo: true }] }) }));
vi.mock("../../../propriedadeScope", async original => ({ ...await original<typeof import("../../../propriedadeScope")>(), getPropriedadeAtiva: () => escopo.propriedadeId }));
vi.mock("./visitas-api", async original => ({ ...await original<typeof import("./visitas-api")>(), listarVisitas: vi.fn(), obterSugestoesVisita: vi.fn() }));
const vazio: SugestoesVisita = { animais: [], tarefasSanitarias: [], tarefasIatf: [], protocolosSanitarios: [], protocolosIatf: [], retornos: [] };
beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); escopo.propriedadeId = null; window.history.replaceState({}, "", "/pecuaria/visitas?agendaVisao=lista"); });
afterEach(cleanup);
it("lista distingue carregamento, ausência consolidada e ausência no sítio", async () => {
  let resolver!: (v: []) => void;
  vi.mocked(listarVisitas).mockReturnValue(new Promise(resolve => { resolver = resolve; }));
  const tela = render(<Visitas podeLancar={false}/>);
  expect(screen.getByRole("status").textContent).toContain("Carregando visitas");
  expect(screen.queryByText(/Nenhuma visita/)).toBeNull();
  await act(async () => resolver([]));
  expect(screen.getByText("Nenhuma visita nos sítios disponíveis.")).toBeTruthy();
  expect(screen.queryByText(/Use Nova visita/)).toBeNull();
  tela.unmount(); escopo.propriedadeId = 7;
  vi.mocked(listarVisitas).mockResolvedValue([]);
  render(<Visitas podeLancar/>);
  await screen.findByText("Nenhuma visita neste sítio.");
  expect(screen.getByText(/Use Nova visita/)).toBeTruthy();
});
it("falha de leitura não afirma ausência de visitas", async () => {
  vi.mocked(listarVisitas).mockRejectedValue(new Error("Visitas indisponíveis"));
  render(<Visitas podeLancar/>);
  await screen.findByRole("alert");
  expect(screen.queryByText(/Nenhuma visita/)).toBeNull();
});
it("lista apresenta datas brasileiras e situação legível", async () => {
  vi.mocked(listarVisitas).mockResolvedValue([{ id: "v1", propriedadeId: 7, nome: "Manejo das matrizes", data: "2026-10-17", status: "ABERTA", responsavel: "Veterinária" }]);
  render(<Visitas podeLancar={false}/>);
  await screen.findByText("Manejo das matrizes");
  expect(screen.getByText("17/10/2026")).toBeTruthy();
  expect(screen.getByText("Aberta")).toBeTruthy();
  expect(screen.getByText("Veterinária")).toBeTruthy();
  expect(screen.queryByText("ABERTA")).toBeNull();
});
it("agenda oculta o sítio anterior enquanto consulta outro e ignora resposta obsoleta", async () => {
  let resolverSegundo!: (v: SugestoesVisita) => void;
  let resolverTerceiro!: (v: SugestoesVisita) => void;
  vi.mocked(obterSugestoesVisita).mockResolvedValueOnce({ ...vazio, retornos: [{ origem: "PREVISAO_PARTO", origemId: "p1", animalId: "VACA-7", data: "2026-11-02", status: "PREVISTO", propriedadeId: 7 }] })
    .mockReturnValueOnce(new Promise(resolve => { resolverSegundo = resolve; }))
    .mockReturnValueOnce(new Promise(resolve => { resolverTerceiro = resolve; }));
  const tela = render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
  await screen.findAllByText("02/11/2026");
  tela.rerender(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={8}/>);
  expect(screen.queryByText("VACA-7")).toBeNull();
  expect(screen.queryByText(/Nenhuma atividade/)).toBeNull();
  tela.rerender(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={9}/>);
  await act(async () => resolverTerceiro(vazio));
  await screen.findByText(/Nenhuma atividade encontrada/);
  await act(async () => resolverSegundo({ ...vazio, retornos: [{ origem: "PREVISAO_PARTO", origemId: "p2", animalId: "VACA-8", data: "2026-11-02", status: "PREVISTO", propriedadeId: 8 }] }));
  expect(screen.queryByText("VACA-8")).toBeNull();
});
it("falha na agenda não é apresentada como agenda vazia", async () => {
  vi.mocked(obterSugestoesVisita).mockRejectedValue(new Error("Agenda indisponível"));
  render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
  await screen.findByRole("alert");
  expect(screen.queryByText(/Nenhuma atividade/)).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

it("agenda mantém sem previsão ao final nas duas ordens e retorna com contexto", async () => {
  window.history.replaceState({}, "", "/pecuaria/reproducao?agendaVisao=lista&rotina=agenda&sitio=7&agendaInicio=2026-10-01&agendaFim=2026-10-31");
  vi.mocked(obterSugestoesVisita).mockResolvedValue({ ...vazio, retornos: [
    { origem: "TAREFA_IATF", origemId: "t1", animalId: "a", data: "2020-01-01", status: "PREVISAO_PENDENTE", propriedadeId: 7, programacaoId: "p" },
    { origem: "PREVISAO_PARTO", origemId: "g", animalId: "b", data: "2026-10-20", status: "PREVISTO", propriedadeId: 7 },
  ] });
  render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
  await screen.findAllByText("20/10/2026");
  expect(screen.getAllByRole("row")[1].textContent).toContain("20/10/2026");
  expect(screen.getAllByRole("row")[2].textContent).toContain("Previsão a definir");
  fireEvent.click(screen.getByRole("columnheader", { name: "Data prevista" }));
  expect(screen.getAllByRole("row")[2].textContent).toContain("Previsão a definir");
  expect(new URLSearchParams(window.location.search).get("agendaOrdem")).toBe("desc");
  fireEvent.click(screen.getAllByRole("link", { name: "Ver ação" })[1]);
  expect(window.location.pathname).toBe("/pecuaria/reproducao/programacoes/p");
  const retorno=new URLSearchParams(window.location.search).get("retorno");
  expect(retorno).toContain("rotina=agenda"); expect(retorno).toContain("agendaOrdem=desc");
});

it("ordena todos os acompanhamentos da lista pelo título e preserva o período no retorno", async () => {
  window.history.replaceState({}, "", "/pecuaria/reproducao?agendaVisao=lista&rotina=agenda&agendaInicio=2026-10-01&agendaFim=2026-10-31&agendaPagina=2");
  vi.mocked(obterSugestoesVisita).mockResolvedValue({ ...vazio, retornos: [
    ...Array.from({ length: 10 }, (_, i) => ({ origem: "AVALIACAO", origemId: `e${i}`, animalId: `a${i}`, data: "2026-10-01", status: "PENDENTE", propriedadeId: 7 })),
    { origem: "PREVISAO_PARTO", origemId: "g", animalId: "p", data: "2026-10-31", status: "PREVISTO", propriedadeId: 7 },
  ] });
  render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
  const tabela = within(await screen.findByRole("table", { name: "Agenda reprodutiva" }));
  expect(tabela.getAllByRole("row")).toHaveLength(2);
  fireEvent.click(tabela.getByRole("columnheader", { name: "Acompanhamento" }));
  expect(tabela.getAllByRole("row")).toHaveLength(11);
  expect(tabela.getAllByRole("row")[1].textContent).toContain("Previsão de parto");
  expect(tabela.getByRole("columnheader", { name: "Acompanhamento" }).getAttribute("aria-sort")).toBe("ascending");
  expect(new URLSearchParams(window.location.search).get("agendaCampo")).toBe("acao");
  fireEvent.click(tabela.getByRole("columnheader", { name: "Acompanhamento" }));
  expect(tabela.getAllByRole("row")[1].textContent).toContain("Retorno da avaliação");
  expect(new URLSearchParams(window.location.search).get("agendaDirecao")).toBe("desc");
  expect(new URLSearchParams(window.location.search).get("agendaInicio")).toBe("2026-10-01");
});

it("agenda filtra o dia exibido em São Paulo para HORA e preserva o dia civil para DIA",async()=>{
 window.history.replaceState({},"","/pecuaria/reproducao?agendaVisao=lista&rotina=agenda&agendaInicio=2026-10-18&agendaFim=2026-10-18");
 vi.mocked(obterSugestoesVisita).mockResolvedValue({...vazio,animais:[],retornos:[
  {origem:"TAREFA_IATF",origemId:"hora",animalId:"a",data:"2026-10-19T00:30:00Z",precisaoTemporal:"HORA",status:"PENDENTE",propriedadeId:7,programacaoId:"p"},
  {origem:"TAREFA_IATF",origemId:"dia",animalId:"b",data:"2026-10-18T00:00:00Z",precisaoTemporal:"DIA",status:"PENDENTE",propriedadeId:7,programacaoId:"p"},
  {origem:"TAREFA_IATF",origemId:"fora",animalId:"c",data:"2026-10-19T00:00:00Z",precisaoTemporal:"DIA",status:"PENDENTE",propriedadeId:7,programacaoId:"p"},
 ]});
 render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
 await screen.findAllByText("18/10/2026, 21:30");
 expect(screen.getAllByRole("row")).toHaveLength(3);
 expect(screen.getAllByText("18/10/2026 · horário não informado").length).toBeGreaterThan(0);
});

it("a Agenda aponta para o exame ou para a demanda da ficha, mantendo sítio e retorno", async () => {
  window.history.replaceState({}, "", "/pecuaria/reproducao?agendaVisao=lista&rotina=agenda&sitio=7");
  vi.mocked(obterSugestoesVisita).mockResolvedValue({ ...vazio, retornos: [
    { origem: "AVALIACAO", origemId: "exame", animalId: "a", data: "2026-12-19", status: "PENDENTE", propriedadeId: 7 },
    { origem: "RECONFIRMACAO", origemId: null, demandaId: "demanda", animalId: "a", data: "2026-12-20", status: "PENDENTE", propriedadeId: 7 },
  ] });
  render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
  const links = (await screen.findAllByRole("link", {name: "Ver ação"})).map(a => new URL((a as HTMLAnchorElement).href));
  expect(links[0].pathname).toBe("/pecuaria/rebanho/animais/a");
  expect(links[0].hash).toBe("#reproducao");
  expect(links[0].searchParams.get("sitio")).toBe("7");
  expect(links[0].searchParams.get("retorno")).toContain("rotina=agenda");
  expect(links[0].searchParams.get("fatoId")).toBe("exame");
  expect(links[1].searchParams.get("demandaId")).toBe("demanda");
});

it("a Agenda separa programações e dias da mesma etapa e deixa as tarefas sem previsão fora da grade", async () => {
  window.history.replaceState({}, "", "/pecuaria/reproducao?rotina=agenda&sitio=7&agendaMes=2026-12");
  const tarefa = { origem: "TAREFA_IATF", etapaNome: "D7", status: "PENDENTE", propriedadeId: 7, data: "2026-12-17", programacaoId: "p1", programacaoNome: "Rodada A" };
  vi.mocked(obterSugestoesVisita).mockResolvedValue({ ...vazio, retornos: [
    { ...tarefa, origemId: "t1", animalId: "a" },
    { ...tarefa, origemId: "t2", animalId: "b", programacaoId: "p2", programacaoNome: "Rodada B" },
    { ...tarefa, origemId: "t3", animalId: "c", data: "2026-12-18" },
    { ...tarefa, origemId: "t4", animalId: "d", status: "PREVISAO_PENDENTE", data: null },
  ] });
  const { container } = render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7} />);
  await screen.findByRole("region", { name: "Calendário da agenda reprodutiva" });
  const eventos = (dia: number) => [...container.querySelectorAll(`[data-dia="2026-12-${dia}"] .agenda-mensal-evento`)].map(e => e.textContent);
  expect(eventos(17)).toEqual(expect.arrayContaining([expect.stringContaining("1 animal · Rodada A"), expect.stringContaining("1 animal · Rodada B")]));
  expect(eventos(18)).toHaveLength(1);
  expect(container.querySelectorAll(".agenda-mensal-grade .agenda-mensal-evento")).toHaveLength(3);
});

it("a Agenda abre no calendário do mês, agrupa os animais por manejo e leva o dia para a lista", async () => {
  window.history.replaceState({}, "", "/pecuaria/reproducao?rotina=agenda&sitio=7&agendaMes=2026-12");
  vi.mocked(obterSugestoesVisita).mockResolvedValue({ ...vazio, retornos: [
    { origem: "TAREFA_IATF", origemId: "t1", animalId: "a", data: "2026-12-17", status: "PENDENTE", propriedadeId: 7, programacaoId: "p", etapaNome: "D7 · Prostaglandina", programacaoNome: "Rodada 12" },
    { origem: "TAREFA_IATF", origemId: "t2", animalId: "b", data: "2026-12-17", status: "ATRASADO", propriedadeId: 7, programacaoId: "p", etapaNome: "D7 · Prostaglandina", programacaoNome: "Rodada 12" },
    { origem: "PREVISAO_PARTO", origemId: "g", animalId: "c", data: "2026-12-23", status: "PREVISTO", propriedadeId: 7 },
  ] });
  const { container } = render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
  await screen.findByRole("region", { name: "Calendário da agenda reprodutiva" });
  expect(screen.getByRole("heading", { name: "Dezembro de 2026" })).toBeTruthy();
  const dia = container.querySelector('[data-dia="2026-12-17"]') as HTMLElement;
  const evento = dia.querySelector("button") as HTMLButtonElement;
  expect(evento.textContent).toContain("D7 · Prostaglandina");
  expect(evento.textContent).toContain("2 animais · Rodada 12");
  expect(evento.textContent).toContain("1 atrasados");
  expect((container.querySelector('[data-dia="2026-12-23"] button') as HTMLElement).textContent).toContain("Previsão de parto");
  fireEvent.click(evento);
  expect(screen.getAllByRole("link", { name: "Abrir origem" })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Ver o dia na lista" }));
  expect(new URLSearchParams(window.location.search).get("agendaVisao")).toBe("lista");
  expect(new URLSearchParams(window.location.search).get("agendaDia")).toBe("2026-12-17");
  expect(screen.getAllByRole("row")).toHaveLength(3);
});

it("os filtros da Agenda separam início, meio e fim do protocolo e combinam com o atraso", async () => {
  window.history.replaceState({}, "", "/pecuaria/reproducao?rotina=agenda&sitio=7&agendaMes=2026-12");
  const iatf = (id: string, data: string, etapaNome: string, etapaPosicao: "INICIO" | "MEIO" | "FIM", status = "PENDENTE") =>
    ({ origem: "TAREFA_IATF", origemId: id, animalId: id, data, status, propriedadeId: 7, programacaoId: "p", etapaNome, etapaPosicao, programacaoNome: "Rodada 12" });
  vi.mocked(obterSugestoesVisita).mockResolvedValue({ ...vazio, retornos: [
    iatf("t0", "2026-12-08", "D0 · Implante", "INICIO", "ATRASADO"),
    iatf("t7", "2026-12-15", "D7 · Prostaglandina", "MEIO"),
    iatf("t9", "2026-12-17", "D9 · IATF", "FIM"),
    { origem: "PREVISAO_PARTO", origemId: "g", animalId: "c", data: "2026-12-23", status: "PREVISTO", propriedadeId: 7 },
  ] });
  const { container } = render(<AcompanhamentoReprodutivo atualizacao={0} propriedadeId={7}/>);
  await screen.findByRole("region", { name: "Calendário da agenda reprodutiva" });
  const filtros = screen.getByRole("group", { name: "Filtrar por manejo" });
  const opcao = (nome: RegExp) => within(filtros).getByRole("button", { name: nome });
  const titulos = () => [...container.querySelectorAll(".agenda-mensal-grade .agenda-mensal-evento strong")].map(e => e.textContent);
  expect(opcao(/^Todos/).getAttribute("aria-pressed")).toBe("true");
  expect(opcao(/^Fim do protocolo/).textContent).toContain("1");
  expect(titulos()).toHaveLength(4);
  fireEvent.click(opcao(/^Fim do protocolo/));
  expect(titulos()).toEqual(["D9 · IATF"]);
  expect(new URLSearchParams(window.location.search).get("agendaManejo")).toBe("FIM_PROTOCOLO");
  fireEvent.click(opcao(/^Início do protocolo/));
  expect(titulos()).toEqual(["D0 · Implante", "D9 · IATF"]);
  fireEvent.click(opcao(/^Em atraso/));
  expect(titulos()).toEqual(["D0 · Implante"]);
  fireEvent.click(opcao(/^Todos/));
  expect(titulos()).toHaveLength(4);
  expect(new URLSearchParams(window.location.search).has("agendaManejo")).toBe(false);
});

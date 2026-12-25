// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VisaoGeralReprodutiva } from "./VisaoGeralReprodutiva";
import type { SugestoesVisita } from "./visitas-api";

const m = vi.hoisted(() => ({ sugestoes: vi.fn(), etapas: vi.fn() }));
vi.mock("./visitas-api", async original => ({ ...(await original<typeof import("./visitas-api")>()), obterSugestoesVisita: m.sugestoes }));
vi.mock("./visao-geral-api", async original => ({ ...(await original<typeof import("./visao-geral-api")>()), consultarEtapasDoDia: m.etapas }));
vi.mock("../../../lib/hoje", async original => ({ ...(await original<typeof import("../../../lib/hoje")>()), getHojeISO: () => "2026-12-17" }));

type Retorno = NonNullable<SugestoesVisita["retornos"]>[number];
const animal = (animalId: string, situacao: string) => ({ animalId, brinco: `B-${animalId}`, nome: null, situacao, partos: 0, tentativasCiclo: 0, gestacao: null, restricoes: [] });
const iatf = (id: string, data: string, etapaNome: string, extra: Partial<Retorno> = {}): Retorno => ({
  origem: "TAREFA_IATF", origemId: id, animalId: id, data, status: "PENDENTE", propriedadeId: 7,
  programacaoId: "rodada-12", programacaoNome: "Rodada 12", protocoloNome: "J-Synch", etapaId: `etapa-${etapaNome}`, etapaNome, etapaPosicao: "MEIO", ...extra,
});
function sugestoes(retornos: Retorno[]): SugestoesVisita {
  return {
    animais: [animal("a1", "VAZIA"), animal("a2", "APTA"), animal("a3", "VAZIA"), animal("a4", "AGUARDANDO_DIAGNOSTICO"), animal("a5", "GESTANTE"), animal("a6", "DESCONHECIDA")],
    participantesIatf: [
      { id: "p1", animalId: "a1", programacaoId: "rodada-12", inicioPrevisto: "2026-12-10", inicioEfetivo: null },
      { id: "p4", animalId: "a4", programacaoId: "rodada-13", inicioPrevisto: "2026-12-01", inicioEfetivo: null },
    ],
    retornos, tarefasSanitarias: [], tarefasIatf: [], protocolosSanitarios: [], protocolosIatf: [],
  } as unknown as SugestoesVisita;
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=geral&sitio=7");
  m.etapas.mockResolvedValue([]);
  m.sugestoes.mockResolvedValue(sugestoes([
    iatf("a1", "2026-12-17", "Prostaglandina", { diaRelativo: 7, unidadeIntervalo: "DIAS" }),
    iatf("a3", "2026-12-17", "Prostaglandina", { diaRelativo: 7, unidadeIntervalo: "DIAS" }),
    iatf("a4", "2026-12-12", "D0 · Implante", { status: "ATRASADO", etapaPosicao: "INICIO" }),
    { origem: "PREVISAO_PARTO", origemId: "g5", animalId: "a5", data: "2026-12-30", status: "PREVISTO", propriedadeId: 7 },
    { origem: "DIAGNOSTICO", origemId: null, demandaId: "d4", animalId: "a4", data: "2026-12-20", status: "PENDENTE", propriedadeId: 7 },
  ]));
});
afterEach(cleanup);

it("destaca o próximo manejo de protocolo com o progresso do dia e o atalho para a etapa", async () => {
  m.etapas.mockResolvedValue([{ contextoId: "rodada-12", modo: "COLETIVO", nome: "Rodada 12", modelo: "J-Synch", etapaId: "etapa-Prostaglandina", etapa: "D7", totalAnimais: 6, atendidos: 4, pendentes: 2, encerrados: 0 }]);
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  const destaque = await screen.findByRole("region", { name: "Próximo manejo" });
  expect(within(destaque).getByText("Prostaglandina")).toBeTruthy();
  expect(within(destaque).getByText("Hoje")).toBeTruthy();
  expect(await within(destaque).findByText("4 de 6")).toBeTruthy();
  expect(within(destaque).getByRole("progressbar", { name: "Animais atendidos" }).getAttribute("aria-valuenow")).toBe("4");
  expect(within(destaque).getByRole("button", { name: "Ver animais" })).toBeTruthy();
  const abrir = within(destaque).getByRole("link", { name: "Registrar atendimento" }).getAttribute("href")!;
  expect(abrir).toContain("/pecuaria/reproducao/programacoes/rodada-12?");
  expect(abrir).toContain("etapaId=etapa-Prostaglandina");
  expect(abrir).toContain("sitio=7");
  expect(m.sugestoes).toHaveBeenCalledWith("2026-12-17", {}, 7);
});

it("conta o rebanho por situação com o protocolo como recorte dentro de cada situação", async () => {
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  const bloco = await screen.findByRole("region", { name: "Rebanho por situação" });
  expect(within(bloco).getByText("6 fêmeas · 2 em protocolo · 1 sem situação definida")).toBeTruthy();
  const numero = (nome: string) => within(bloco).getByText(nome).closest("div")!.textContent;
  expect(numero("Vazias")).toBe("Vazias31 em protocolo");
  expect(numero("Em protocolo")).toBe("Em protocolo22 programações abertas");
  expect(numero("Aguardando diagnóstico")).toBe("Aguardando diagnóstico11 diagnóstico em 7 dias");
  expect(numero("Gestantes")).toBe("Gestantes11 parto em 30 dias");
  expect(within(bloco).getByRole("img").getAttribute("aria-label")).toBe(
    "Vazias fora de protocolo: 2, Vazias em protocolo: 1, Aguardando diagnóstico em protocolo: 1, Gestantes: 1, Sem situação definida: 1");
});

it("avisa os manejos em atraso e leva à agenda filtrada", async () => {
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  const aviso = (await screen.findByText("1 animal com manejo em atraso")).closest("[role=status]") as HTMLElement;
  expect(aviso.textContent).toContain("desde 12/12 · 1 manejo");
  const href = within(aviso).getByRole("link", { name: "Ver animais" }).getAttribute("href")!;
  expect(href).toContain("rotina=agenda");
  expect(href).toContain("agendaManejo=ATRASO");
  expect(href).toContain("agendaVisao=lista");
});

it("lista os próximos manejos por dia, sem os atrasados, e abre os animais de cada um", async () => {
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  const lista = await screen.findByRole("region", { name: "Lista de próximos manejos" });
  const dias = [...lista.querySelectorAll("time")].map(t => t.getAttribute("datetime"));
  expect(dias).toEqual(["2026-12-17", "2026-12-20", "2026-12-30"]);
  expect(within(lista).queryByText("D0 · Implante")).toBeNull();
  expect(within(lista).getByText("hoje")).toBeTruthy();
  expect(within(lista).getByRole("button", { name: /J-Synch - D7 - Prostaglandina/ }).textContent).toBe("J-Synch - D7 - Prostaglandina2animais");
  expect(screen.getByRole("link", { name: "Ver agenda completa" }).getAttribute("href")).toContain("rotina=agenda");
  fireEvent.click(within(lista).getByRole("button", { name: /J-Synch - D7 - Prostaglandina/ }));
  const modal = await screen.findByRole("dialog");
  expect(within(modal).getByText("B-a1")).toBeTruthy();
  expect(within(modal).getByText("B-a3")).toBeTruthy();
  expect(within(modal).getAllByRole("link", { name: "Abrir origem" })).toHaveLength(2);
  expect(within(modal).getByRole("link", { name: "Ver o dia na agenda" }).getAttribute("href")).toContain("agendaDia=2026-12-17");
});

it("mostra o intervalo real de cada etapa, incluindo D0 e horas, e conserva os outros manejos", async () => {
  m.sugestoes.mockResolvedValue(sugestoes([
    iatf("a1", "2026-12-17", "Implante", { diaRelativo: 0, unidadeIntervalo: "DIAS" }),
    iatf("a3", "2026-12-18", "Aplicação", { diaRelativo: 36, unidadeIntervalo: "HORAS" }),
    { origem: "PREVISAO_PARTO", origemId: "g5", animalId: "a5", data: "2026-12-30", status: "PREVISTO", propriedadeId: 7 },
  ]));
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  const lista = await screen.findByRole("region", { name: "Lista de próximos manejos" });
  expect(within(lista).getByRole("button", { name: /J-Synch - D0 - Implante/ })).toBeTruthy();
  expect(within(lista).getByRole("button", { name: /J-Synch - H36 - Aplicação/ })).toBeTruthy();
  expect(within(lista).getByRole("button", { name: /Previsão de parto/ }).textContent).toBe("Previsão de parto1animal");
});

it("pagina a lista de manejos de 20 em 20", async () => {
  const retornos = Array.from({ length: 25 }, (_, i) => iatf(`x${i}`, `2026-12-${String(18 + (i % 10)).padStart(2, "0")}`, `Etapa ${String(i).padStart(2, "0")}`));
  m.sugestoes.mockResolvedValue(sugestoes(retornos));
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  const lista = await screen.findByRole("region", { name: "Lista de próximos manejos" });
  expect(lista.querySelectorAll(".agenda-mensal-evento")).toHaveLength(20);
  fireEvent.click(screen.getByLabelText("Página 2"));
  expect(lista.querySelectorAll(".agenda-mensal-evento")).toHaveLength(5);
});

it("sem manejos previstos, diz isso no lugar do destaque e da lista", async () => {
  m.sugestoes.mockResolvedValue(sugestoes([]));
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  expect(await screen.findByText("Nenhum manejo previsto.")).toBeTruthy();
  expect(screen.getByText("Nenhum manejo previsto a partir de hoje.")).toBeTruthy();
  expect(screen.queryByText(/em atraso/)).toBeNull();
});

it("erro da consulta oferece consultar novamente", async () => {
  m.sugestoes.mockRejectedValueOnce(new Error("Falha de rede"));
  render(<VisaoGeralReprodutiva propriedadeId={7} />);
  expect(await screen.findByText("Falha de rede")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Consultar novamente" }));
  expect(await screen.findByRole("region", { name: "Próximo manejo" })).toBeTruthy();
});

it("Todos os sítios consulta o consolidado e leva a etapa ao sítio dela", async () => {
  m.sugestoes.mockResolvedValue(sugestoes([iatf("a1", "2026-12-18", "D9 · IATF", { propriedadeId: 8, etapaPosicao: "FIM" })]));
  render(<VisaoGeralReprodutiva propriedadeId={null} />);
  const destaque = await screen.findByRole("region", { name: "Próximo manejo" });
  expect(m.sugestoes).toHaveBeenCalledWith("2026-12-17", {}, undefined);
  expect(m.etapas).not.toHaveBeenCalled();
  expect(within(destaque).getByText("0 de 1")).toBeTruthy();
  expect(within(destaque).getByRole("link", { name: "Registrar atendimento" }).getAttribute("href")).toContain("sitio=8");
});

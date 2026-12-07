// @vitest-environment jsdom
import { alterarControle } from "../../../lib/controles.fixture";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ElegibilidadeAnimal } from "./ElegibilidadeAnimal";
import { ConfiguracaoReprodutiva } from "./ConfiguracaoReprodutiva";
import {
  corrigirToqueAptidao,
  consultarElegibilidade,
  decidirElegibilidade,
  anularDecisao,
  type ElegibilidadeNaData,
  listarPoliticas,
  vincularPolitica,
} from "./elegibilidade-api";
import type { PainelReprodutivo } from "./api";
vi.mock("./elegibilidade-api", async (original) => ({
  ...(await original<typeof import("./elegibilidade-api")>()),
  corrigirToqueAptidao: vi.fn().mockResolvedValue({}),
  consultarElegibilidade: vi.fn(),
  listarPoliticas: vi.fn().mockResolvedValue([]),
  criarPolitica: vi.fn(),
  vincularPolitica: vi.fn(),
  decidirElegibilidade: vi.fn(),
  anularDecisao: vi.fn(),
}));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-22T00:14:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});
const painel = {
  animais: [],
  tentativas: [],
  avaliacoes: [],
  partos: [],
  restricoes: [],
  situacoesIniciais: [],
} as PainelReprodutivo;
it("configuração inicia sem dias clínicos nem regras escolhidas", async () => {
  render(<ConfiguracaoReprodutiva propriedadeId={9} podeLancar={true} />);
  await waitFor(() => expect(listarPoliticas).toHaveBeenCalledWith(9));

  expect(
    (
      screen.getByLabelText(
        "PEV após primeiro parto (dias)",
      ) as HTMLInputElement
    ).value,
  ).toBe("");
  expect(
    (screen.getByLabelText("PEV após demais partos (dias)") as HTMLInputElement)
      .value,
  ).toBe("");
  expect(
    (screen.getByLabelText("Após aborto") as HTMLSelectElement).value,
  ).toBe("");
  expect(
    screen
      .getAllByRole("checkbox")
      .every((c) => !(c as HTMLInputElement).checked),
  ).toBe(true);
});

function elegibilidade(data: string, estado: "APTA" | "NAO_APTA" | "PENDENTE" = "PENDENTE"): ElegibilidadeNaData {
  return { animalId: "a", propriedadeId: 1, dataReferencia: data, situacaoReprodutiva: "VAZIA", aptidao: { estado, exameId: null, data: null, retornoEm: null, motivos: [] }, estado: "PENDENTE", baseElegivel: null, elegivel: null, aptaDesde: null, ciclo: null, vinculoCicloId: null, politicaId: null, politicaVersao: null, metodologia: "v1", decisaoId: null, motivos: [], alertas: [], restricaoIds: [] };
}
it("exibe os dois eixos sem decisão adicional nem vínculo automático", async () => {
  vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => elegibilidade(data, "APTA"));
  render(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={painel} podeLancar/>);
  await screen.findByText("Apta");
  expect(screen.getByText("Vazia")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Registrar decisão" })).toBeNull();
  expect(decidirElegibilidade).not.toHaveBeenCalled(); expect(vincularPolitica).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Registrar exame de aptidão" }));
  expect(await screen.findByLabelText("Responsável pelo toque")).toBeTruthy();
});
it("consulta histórica não grava e leitura não oferece ações de escrita", async () => {
  vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => elegibilidade(data));
  render(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={painel} podeLancar={false}/>);
  await screen.findByText("Pendente de avaliação");
  await alterarControle(screen.getByLabelText("Data de referência da aptidão"), { target: { value: "2020-05-02" } });
  await waitFor(() => expect(consultarElegibilidade).toHaveBeenLastCalledWith("a", 1, "2020-05-02"));
  expect(screen.queryByRole("button", { name: "Registrar exame de aptidão" })).toBeNull();
  expect(decidirElegibilidade).not.toHaveBeenCalled(); expect(vincularPolitica).not.toHaveBeenCalled();
});
it("ignora resposta antiga após atualização dos fatos, preservando o filtro", async () => {
  vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => elegibilidade(data, "APTA"));
  const { rerender } = render(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={painel} podeLancar/>);
  await screen.findByText("Apta");
  let resolver!: (v: ElegibilidadeNaData) => void;
  vi.mocked(consultarElegibilidade).mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }));
  await alterarControle(screen.getByLabelText("Data de referência da aptidão"), { target: { value: "2026-01-02" } });
  vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => elegibilidade(data, "NAO_APTA"));
  rerender(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={{ ...painel }} podeLancar/>);
  await screen.findByText("Não apta");
  await act(async () => resolver(elegibilidade("2026-01-02", "APTA")));
  expect(screen.queryByText("Apta")).toBeNull();
  expect(screen.getByLabelText("Data de referência da aptidão")).toHaveProperty("value", "02/01/2026");
});
it("preserva revisão de toque e permite encerrar bloqueio histórico com motivo", async () => {
  vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => ({ ...elegibilidade(data, "NAO_APTA"), vinculoCicloId: "v", aptidao: { estado: "NAO_APTA", exameId: "e", finalidadePrincipal: "APTIDAO_REPRODUTIVA", bloqueioAnteriorId: "b", data, retornoEm: null, motivos: [] } }));
  vi.mocked(decidirElegibilidade).mockResolvedValue({});
  render(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={painel} podeLancar/>);
  fireEvent.click(await screen.findByRole("button", { name: "Revisar exame de aptidão" }));
  const dialogo = within(screen.getByRole("dialog"));
  expect(dialogo.getByLabelText("Motivo da revisão", { exact: false })).toBeTruthy();
  fireEvent.click(dialogo.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByText("Revisar bloqueio anterior"));
  fireEvent.change(screen.getByLabelText("Motivo do encerramento"), { target: { value: "Tratamento encerrado e conferido" } });
  fireEvent.click(screen.getByRole("button", { name: "Encerrar bloqueio anterior" }));
  await waitFor(() => expect(decidirElegibilidade).toHaveBeenCalledWith({ vinculoCicloId: "v", tipo: "RETOMAR_POLITICA", aptaDesde: null, data: expect.any(String), propriedadeId: 1, motivo: "Tratamento encerrado e conferido", chave: expect.any(String) }));
});

it("agrupa motivos reais de aptidão pendente e conserva os demais", async () => {
 vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => ({...elegibilidade(data), aptidao: {...elegibilidade(data).aptidao!, motivos:["EXAME_APTIDAO_NECESSARIO"]}, motivos:["EXAME_APTIDAO_NECESSARIO", "OUTRO_MOTIVO"], alertas:["OUTRO_ALERTA"]}));
 render(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={painel} podeLancar naFicha/>);
 const estado = await screen.findByText("Pendente de avaliação");
 expect(within(estado.parentElement!).getByText("Aguarda exame para definir aptidão.")).toBeTruthy();
 expect(screen.getAllByText("Aguarda exame para definir aptidão.")).toHaveLength(1);
 expect(screen.getByText("outro motivo")).toBeTruthy();
 expect(screen.getByText("outro alerta")).toBeTruthy();
 expect(screen.getByRole("button",{name:"Registrar exame de aptidão"})).toBeTruthy();
});

it("revisa o bloqueio anterior da ficha pelo diálogo, com o motivo e a chave preservados na tentativa seguinte", async () => {
  vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => ({
    ...elegibilidade(data, "NAO_APTA"), vinculoCicloId: "v",
    aptidao: { estado: "NAO_APTA", exameId: "e", finalidadePrincipal: "APTIDAO_REPRODUTIVA", bloqueioAnteriorId: "b", data, retornoEm: null, motivos: [] },
  }));
  vi.mocked(decidirElegibilidade).mockRejectedValueOnce(new Error("Decisão indisponível")).mockResolvedValueOnce({});
  const { container } = render(<ElegibilidadeAnimal naFicha animalId="a" propriedadeId={1} painel={painel} podeLancar/>);
  fireEvent.click(await screen.findByRole("button", { name: "Revisar bloqueio anterior" }));
  expect(container.querySelector("details")).toBeNull();
  const dialogo = within(screen.getByRole("dialog", { name: "Revisar bloqueio anterior" }));
  fireEvent.change(dialogo.getByLabelText("Motivo do encerramento"), { target: { value: "Tratamento conferido" } });
  fireEvent.click(dialogo.getByRole("button", { name: "Encerrar bloqueio anterior" }));
  expect(await dialogo.findByRole("alert")).toHaveProperty("textContent", "Decisão indisponível");
  expect(dialogo.getByLabelText("Motivo do encerramento")).toHaveProperty("value", "Tratamento conferido");
  fireEvent.click(dialogo.getByRole("button", { name: "Encerrar bloqueio anterior" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(vi.mocked(decidirElegibilidade).mock.calls).toHaveLength(2);
  expect(vi.mocked(decidirElegibilidade).mock.calls[0]).toEqual(vi.mocked(decidirElegibilidade).mock.calls[1]);
});

it("atualiza motivo do cartão conforme a data consultada", async () => {
 vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => ({...elegibilidade(data), aptidao: {...elegibilidade(data).aptidao!, motivos:[data === "2020-05-02" ? "LOCALIZACOES_CONFLITANTES" : "LOCALIZACAO_DESCONHECIDA"]}}));
 render(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={painel} podeLancar={false} naFicha/>);
 expect(await screen.findByText("Localização do animal não comprovada na data consultada.")).toBeTruthy();
 await alterarControle(screen.getByLabelText("Data de referência da aptidão"), {target:{value:"2020-05-02"}});
 expect(await screen.findByText("Há localizações conflitantes na data consultada.")).toBeTruthy();
 expect(screen.queryByText("Localização do animal não comprovada na data consultada.")).toBeNull();
});


it("revisa a aptidão no modal e conserva os demais alertas da matriz gestante", async () => {
  vi.mocked(consultarElegibilidade).mockImplementation(async (_a, _s, data) => ({
    ...elegibilidade(data, "NAO_APTA"), situacaoReprodutiva: "GESTANTE",
    aptidao: { estado: "NAO_APTA", exameId: "exame", data, retornoEm: null, motivos: ["GESTACAO_CONFIRMADA"] },
    motivos: ["GESTACAO_CONFIRMADA"], alertas: ["OUTRO_ALERTA"],
  }));
  render(<ElegibilidadeAnimal animalId="a" propriedadeId={1} painel={painel} podeLancar naFicha/>);
  const abrir = await screen.findByRole("button", { name: "Revisar exame de aptidão" });
  expect(screen.queryByText("gestacao confirmada")).toBeNull();
  expect(screen.getByText("outro alerta")).toBeTruthy();
  fireEvent.click(abrir);
  const dialogo = within(screen.getByRole("dialog"));
  fireEvent.change(dialogo.getByRole("textbox", { name: "Motivo da revisão" }), { target: { value: "Correção conforme laudo" } });
  fireEvent.click(dialogo.getByRole("button", { name: "Confirmar revisão do exame" }));
  await waitFor(() => expect(corrigirToqueAptidao).toHaveBeenCalledWith("exame", {
    propriedadeId: 1, motivo: "Correção conforme laudo", resultado: "INCONCLUSIVO", chave: expect.any(String),
  }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

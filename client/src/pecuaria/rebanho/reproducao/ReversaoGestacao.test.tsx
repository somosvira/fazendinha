// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { alterarControle } from "@/lib/controles.fixture";
import { ReversaoGestacao, ResultadoReversao } from "./ReversaoGestacao";
import { preverReversao, reverterGestacao, type ImpactoReversao } from "./api";
vi.mock("./api", () => ({ preverReversao: vi.fn(), reverterGestacao: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const previa: ImpactoReversao = {
  gestacaoId: "g", animalId: "a", avaliacaoId: "origem", situacaoAnterior: "AGUARDANDO_DIAGNOSTICO",
  situacaoDepois: "AGUARDANDO_DIAGNOSTICO", impedimentos: [], avaliacaoBloqueioId: null, efeitos: [],
  fingerprint: "restaurar", alteracoes: [{ registro: "Situação", antes: "Gestante", depois: "Aguardando diagnóstico" }],
};
function abrir(resultado = previa) {
  vi.mocked(preverReversao).mockResolvedValue(resultado);
  const aoReverter = vi.fn();
  render(<ReversaoGestacao animal="Matriz" gestacao={{ id: "g", status: "VALIDO", confirmadaEm: "2026-11-10" }}
    propriedadeId={7} hoje="2026-12-10" tentativa="IA" aoReverter={aoReverter}
    avaliacoes={[{id:"posterior", animalId:"a", data:"2026-12-01", resultado:"POSITIVO", status:"VALIDO"}]}/>);
  const botao = screen.getByRole("button", {name:"Reverter gestação"});
  fireEvent.click(botao);
  return { botao, aoReverter };
}
const clicar = (name:string) => fireEvent.click(screen.getByRole("button", { name }));
async function preencher() {
  await alterarControle(await screen.findByRole("combobox"), {target:{value:"Erro de lançamento"}});
  fireEvent.change(screen.getByLabelText(/Justificativa/), {target:{value:"   Matriz incorreta  "}});
}

it("revisa os efeitos de Vazia e conserva a chave e a prévia no reenvio", async () => {
  const { aoReverter } = abrir();
  await preencher();
  expect(preverReversao).toHaveBeenCalledWith("g", { propriedadeId:7, destino:"RESTAURAR" }, expect.anything());
  const vazia = {...previa, fingerprint:"negativa", situacaoDepois:"VAZIA",
    alteracoes:[{registro:"Situação", antes:"Gestante", depois:"Vazia"}]};
  vi.mocked(preverReversao).mockResolvedValue(vazia);
  fireEvent.click(screen.getByRole("radio", { name:/Vazia/ }));
  expect(screen.getByLabelText("Data da avaliação negativa")).toBeTruthy();
  clicar("Revisar reversão");
  await screen.findByRole("table", {name:"Efeitos da reversão"});
  expect(preverReversao).toHaveBeenLastCalledWith("g", { propriedadeId:7, destino:"VAZIA", dataAvaliacao:"2026-12-10" });
  vi.mocked(reverterGestacao).mockRejectedValueOnce(new Error("Resposta perdida")).mockResolvedValue(vazia);
  clicar("Confirmar reversão");
  await screen.findByText("Resposta perdida");
  clicar("Confirmar reversão");
  await waitFor(() => expect(aoReverter).toHaveBeenCalledOnce());
  const [primeiro, segundo] = vi.mocked(reverterGestacao).mock.calls;
  expect(primeiro).toEqual(segundo);
  expect(primeiro[1]).toMatchObject({destino:"VAZIA", fingerprint:"negativa", justificativa:"Matriz incorreta", chave:expect.any(String)});
  render(<ResultadoReversao comprovante={aoReverter.mock.calls[0][0]} fechar={vi.fn()}/>);
  expect(screen.getByRole("dialog", {name:"Gestação revertida"})).toBeTruthy();
});

it("omite a data ao restaurar e conserva o motivo ao voltar da revisão", async () => {
  abrir();
  await preencher();
  fireEvent.click(screen.getByRole("radio", { name:/Vazia/ }));
  fireEvent.click(screen.getByRole("radio", { name:/Restaurar/ }));
  expect(screen.queryByLabelText("Data da avaliação negativa")).toBeNull();
  clicar("Revisar reversão");
  clicar("Voltar");
  clicar("Revisar reversão");
  vi.mocked(reverterGestacao).mockResolvedValue(previa);
  clicar("Confirmar reversão");
  expect(preverReversao).toHaveBeenCalledOnce();
  expect(vi.mocked(reverterGestacao).mock.calls[0][1]).not.toHaveProperty("dataAvaliacao");
});

it("abre somente a avaliação do bloqueio e devolve foco à gestação", async () => {
  const {botao} = abrir({...previa, impedimentos:["Avaliação posterior"], avaliacaoBloqueioId:"posterior"});
  await screen.findByText("Avaliação posterior");
  clicar("Ver avaliação");
  expect(screen.getByText("Positivo")).toBeTruthy();
  clicar("Voltar");
  clicar("Voltar");
  await waitFor(() => expect(document.activeElement).toBe(botao));
  expect(reverterGestacao).not.toHaveBeenCalled();
});

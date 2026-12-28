// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { consultarLeite } from "./operacoes-api";
import { CarenciaQualidadeV7 } from "./CarenciaQualidadeV7";
vi.mock("./operacoes-api", () => ({ consultarLeite: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const amostra = {
  id: "a", data: "2026-10-05", propriedadeId: 1, sujeito: { tipo: "ANIMAL", animalId: "1" }, versao: 2,
  dataResultadoLaboratorial: "2026-10-15", dataRecebimentoLaudo: "2026-10-16", criadoEm: "2026-10-23T12:00:00Z",
  status: "ATIVA", formatoSnapshot: { nome: "Análise do leite", campos: [
    { codigo: "CCS", unidade: "mil células/mL" }, { codigo: "GORDURA", unidade: "%" }, { codigo: "OUTRO", rotulo: "Positivo" }, { codigo: "PROTEINA", tipo: "NUMERO", unidade: "%" },
  ] }, resultados: [{ campo: "CCS", valor: 168 }, { campo: "GORDURA", valor: 0 }, { campo: "OUTRO", valor: false }, { campo: "PROTEINA", valor: "3.7" }],
};
const contexto = { disponibilidade: "DISPONIVEL", dataReferencia: "2026-10-06", revisaoLeitePendente: false,
  revisaoAdministracaoPendente: false, leite: { estado: "NENHUMA" } } as const;
const dados = { pagina: 1, tamanho: 20, total: 0, itens: [] };
it("abre os dois históricos juntos, conserva o laudo e confere a origem da amostra", async () => {
  vi.mocked(consultarLeite).mockResolvedValue({ ...dados, total: 5, itens: [
    { ...amostra, sujeito: { tipo: "COLETIVO", origem: "Tanque" }, data: "2026-10-10" },
    { ...amostra, propriedadeId: 2, data: "2026-10-09" },
    { ...amostra, sujeito: { tipo: "ANIMAL", animalId: "2" }, data: "2026-10-08" },
    { ...amostra, id: "b", status: "ANULADA", data: "2026-10-06" }, amostra,
  ] });
  render(<CarenciaQualidadeV7 animalId="1" propriedadeId={1} contexto={contexto}/>);
  const botao = await screen.findByRole("button", { name: /Coleta de 05\/10\/2026/ });
  const [caminho, sitio] = vi.mocked(consultarLeite).mock.calls[0];
  const filtros = new URLSearchParams(caminho.split("?")[1]);
  expect(filtros.get("sujeito")).toBe("ANIMAL");
  expect(filtros.get("animalId")).toBe("1");
  expect(sitio).toBe(1);
  expect(botao.textContent).toContain("0 %");
  expect(botao.textContent).toContain("3,7 %");
  expect(botao.textContent).toContain("168 mil/mL");
  expect(screen.queryByRole("table")).toBeNull();
  fireEvent.click(screen.getByText("Carência do leite"));
  expect(screen.getByRole("link", { name: /Sanidade/ }).getAttribute("href")).toBe("#sanidade");
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(3);
  expect(screen.getByText("Anulada")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "05/10/2026" }));
  const laudo = within(screen.getByRole("dialog"));
  expect(laudo.getByText("Não")).toBeTruthy();
  expect(laudo.getByText("Resultado laboratorial: 15/10/2026")).toBeTruthy();
  expect(laudo.getByText("Recebimento do laudo: 16/10/2026")).toBeTruthy();
  expect(laudo.getByText(/Cadastro da amostra: 23\/10\/2026/)).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(screen.getByText("Qualidade do leite"));
  expect(botao.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(botao);
  expect(screen.getByRole("button", { name: "05/10/2026" })).toBeTruthy();
  expect(consultarLeite).toHaveBeenCalledTimes(1);
});
it("distingue revisão, prazo vigente, falha de consulta, escopo e ausência de amostras", async () => {
  vi.mocked(consultarLeite).mockRejectedValueOnce(new Error()).mockResolvedValue(dados);
  const { rerender } = render(<CarenciaQualidadeV7 animalId="1" propriedadeId={1}
    contexto={{ ...contexto, revisaoLeitePendente: true }}/>);
  fireEvent.click(await screen.findByText("Falha na consulta"));
  expect(screen.queryByText("Sem análises individuais")).toBeNull();
  expect(screen.getByText("Prazo em revisão")).toBeTruthy();
  fireEvent.click(screen.getByText("Tentar novamente"));
  await screen.findByText("Sem amostras individuais");
  expect(screen.getByText("Sem análises individuais")).toBeTruthy();
  expect(screen.queryByLabelText("Paginação das análises individuais")).toBeNull();
  rerender(<CarenciaQualidadeV7 animalId="1" propriedadeId={1}
    contexto={{ ...contexto, leite: { estado: "CONHECIDO", ate: "2099-10-10T12:00:00Z", precisaoAproximada: false } }}/>);
  expect(screen.getByText(/Vigente até/)).toBeTruthy();
  rerender(<CarenciaQualidadeV7 animalId="2" propriedadeId={null}/>);
  expect(screen.getByText("Consultar em Sanidade")).toBeTruthy();
  expect(screen.queryByText(/Vigente até/)).toBeNull();
  expect(consultarLeite).toHaveBeenCalledTimes(2);
});

it("no consolidado conserva o último laudo válido de outro sítio após uma página pendente", async () => {
  vi.mocked(consultarLeite).mockResolvedValue({ ...dados, total: 21, ultimoResultado: { ...amostra, propriedadeId: 2 },
    itens: [{ ...amostra, data: "2026-10-10", resultados: [] }] });
  render(<CarenciaQualidadeV7 animalId="1" propriedadeId={1} consolidado contexto={contexto}/>);
  await screen.findByText("Coleta de 05/10/2026");
  expect(consultarLeite).toHaveBeenCalledWith(expect.stringContaining("animalId=1"), null);
  fireEvent.click(screen.getByText("Qualidade do leite"));
  expect(screen.getByText("Aguardando laudo")).toBeTruthy();
});

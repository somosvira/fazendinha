// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alterarControle } from "@/lib/controles.fixture";
import type { AnimalResumo } from "../types";
import { reqSanidade } from "./api";
import { FormColetivoSanitario } from "./FormColetivoSanitario";
import { FormRodada } from "./FormRodada";
import { criarRodada, preverRodada } from "./rodadas-api";

vi.mock("./api", async original => ({
  ...await original<typeof import("./api")>(),
  reqSanidade: vi.fn(),
  listarServicos: vi.fn().mockResolvedValue([{ id: "consulta", numero: 7, descricao: "Visita mensal" }]),
}));
vi.mock("../components/responsaveis-api", () => ({
  listarResponsaveis: vi.fn().mockResolvedValue({ itens: [{ id: 42, nome: "Rita" }] }),
}));
vi.mock("../protocolos/api", async original => ({
  ...await original<typeof import("../protocolos/api")>(),
  reqProtocolo: vi.fn().mockResolvedValue({ itens: [{ id: "p", nome: "Triagem", versao: 2 }], total: 1 }),
}));
vi.mock("./rodadas-api", async original => ({
  ...await original<typeof import("./rodadas-api")>(),
  preverRodada: vi.fn(), criarRodada: vi.fn(),
}));
vi.mock("../api", async original => ({
  ...await original<typeof import("../api")>(),
  obterCatalogos: vi.fn().mockResolvedValue({ propriedades: [{ id: 1, nome: "Sede" }] }),
}));
vi.mock("../components/SeletorAnimais", () => ({
  SeletorAnimais: ({ onConfirmar }: { onConfirmar: (animais: AnimalResumo[]) => void }) =>
    <button onClick={() => onConfirmar([grupo[0]])}>Usar Estrela</button>,
}));

const grupo = ["Estrela", "Canela"].map((nome, i) => ({
  id: nome, brinco: "F" + i, nome, propriedade: { id: 1, nome: "Sede" }, situacao: "ATIVO",
})) as AnimalResumo[];

function Selecao({ tipo, salvo }: { tipo: "exame" | "protocolo"; salvo: () => void }) {
  const [animais, setAnimais] = useState(grupo);
  return <FormColetivoSanitario tipo={tipo} animais={animais} onFechar={vi.fn()} onSalvo={salvo}
    onRetirar={id => setAnimais(atuais => atuais.filter(a => a.id !== id))}/>;
}

const linha = (name: string) => within(screen.getByRole("rowgroup", { name }));
const clicar = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const colar = (alvo: HTMLElement, texto: string) => fireEvent.paste(alvo, { clipboardData: { getData: () => texto } });
const detalhes = (animal: string) => screen.getByLabelText(animal, { selector: "summary" }).closest("details")!;
const selecionar = (campo: string, value: string) => alterarControle(screen.getByLabelText(campo), { target: { value } });

beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

it("impede arredondamento da coleta simples e confirma o formato exibido mesmo nas linhas sem resultado", async () => {
  const formatoExameHash = "a".repeat(64);
  vi.mocked(reqSanidade).mockResolvedValueOnce([{
    id: "simples", ativo: true, nome: "Dosagem", tipoResultado: "NUMERO", unidade: "mg/dL", formatoExameHash,
  }]).mockResolvedValueOnce({ resultados: grupo.map(a => ({ animalId: a.id, id: "fato-" + a.id })) });
  const salvo = vi.fn();
  render(<Selecao tipo="exame" salvo={salvo}/>);
  await screen.findByLabelText("Tipo de exame");
  await selecionar("Tipo de exame", "simples");
  const campo = linha("F0").getByLabelText("Resultado (mg/dL)");
  for (const valor of ["0,00001", "-10000000000", "9999999999,99999"]) {
    colar(campo, valor);
    clicar("Revisar coletas");
    expect(screen.queryByRole("button", { name: "Confirmar coletas" })).toBeNull();
    expect(screen.getByText(/F0 · .*4 casas decimais/)).toBeTruthy();
  }
  colar(campo, "-9999999999,99990");
  clicar("Revisar coletas");
  clicar("Confirmar coletas");
  await waitFor(() => expect(salvo).toHaveBeenCalledTimes(1));
  const corpo = JSON.parse(String(vi.mocked(reqSanidade).mock.calls[1][1]?.body));
  expect(corpo.itens).toMatchObject([
    { animalId: "Estrela", formatoExameHash, resultadoNumero: -9999999999.9999 },
    { animalId: "Canela", formatoExameHash },
  ]);
  expect(corpo.itens[1]).not.toHaveProperty("resultadoNumero");
});

it("revisa a coleta com rótulos, serviço e responsável e envia somente quem permaneceu na planilha", async () => {
  vi.mocked(reqSanidade).mockResolvedValueOnce([{
    id: "composto", ativo: true, nome: "Triagem", tipoResultado: "MULTIPLO", campos: [
      { codigo: "APTO", rotulo: "Apto", tipo: "BOOLEANO" },
      { codigo: "PESO", rotulo: "Peso", tipo: "NUMERO", unidade: "kg" },
    ],
  }]).mockResolvedValueOnce({ resultados: [{ animalId: "Canela", id: "fato" }] });
  const salvo = vi.fn();
  render(<Selecao tipo="exame" salvo={salvo}/>);
  await screen.findByLabelText("Tipo de exame");
  await selecionar("Tipo de exame", "composto");
  await selecionar("Serviço associado", "consulta");
  await selecionar("Responsável", "42");
  colar(linha("F0").getByLabelText("Apto"), "Sim");
  clicar("Limpar F0");
  clicar("Retirar F0 da seleção");
  colar(linha("F1").getByLabelText("Data da coleta"), "02/02/2020\tNão\t15,81234");
  clicar("Revisar coletas");
  const ficha = detalhes("F1 · Canela");
  expect(ficha.open).toBe(true);
  expect(screen.queryByLabelText("F0 · Estrela", { selector: "summary" })).toBeNull();
  for (const texto of ["Rita", "#7 · Visita mensal", "Apto", "Não", "Peso", "15,81234 kg"]) {
    expect(within(ficha).getByText(texto)).toBeTruthy();
  }
  clicar("Confirmar coletas");
  await waitFor(() => expect(salvo).toHaveBeenCalledTimes(1));
  const corpo = JSON.parse(String(vi.mocked(reqSanidade).mock.calls[1][1]?.body));
  expect(corpo.itens).toEqual([{
    animalId: "Canela", propriedadeId: 1, tipoExameId: "composto", data: "2020-02-02", operacaoServicoId: "consulta",
    responsavelUsuarioId: 42, resultados: [{ campo: "APTO", valor: false }, { campo: "PESO", valor: "15.81234" }],
  }]);
});

it("confere o calendário por identificador, preserva avisos e retira do ciclo sem manter datas descartadas", async () => {
  vi.mocked(preverRodada).mockImplementation(async dados => ({
    avisos: ["Confira o período."],
    itens: dados.itens.map(i => ({
      animalId: i.animalId, inicio: i.inicio ?? dados.inicioReferencia,
      avisos: i.animalId === "Canela" ? ["Há uma etapa atrasada."] : [],
      tarefas: [{ etapaId: "e", previstaPara: i.inicio ?? dados.inicioReferencia,
        parametros: { tipo: "APLICACAO" as const, produtoNomeSnapshot: "Produto A", dose: "1.5", unidade: "ML" } }],
    })).reverse(),
  }));
  vi.mocked(criarRodada).mockResolvedValue({
    id: "c", nome: "Controle", protocoloId: "p", protocolo: { id: "p", nome: "Triagem", versao: 2 },
    propriedadeId: 1, inicioReferencia: "2020-01-01",
  });
  const salvo = vi.fn();
  render(<Selecao tipo="protocolo" salvo={salvo}/>);
  await selecionar("Nome do ciclo", "Controle");
  fireEvent.click(screen.getByRole("combobox", { name: "Protocolo publicado" }));
  fireEvent.click(await screen.findByRole("option", { name: "Triagem · v2" }));
  colar(linha("F1").getByLabelText("Início"), "01/01/2020\tAjuste individual");
  clicar("Revisar ciclo");
  await screen.findByRole("heading", { name: "Revisar ciclo" });
  expect(screen.getByText("Confira o período.")).toBeTruthy();
  expect(detalhes("F0 · Estrela").textContent).not.toContain("Há uma etapa atrasada.");
  const ficha = detalhes("F1 · Canela");
  fireEvent.click(ficha.querySelector("summary")!);
  expect(ficha.textContent).toContain("Há uma etapa atrasada.");
  expect(ficha.textContent).toContain("Ajuste individual");
  expect(ficha.querySelector("li")?.textContent).toContain("01/01/2020 · Aplicação · Produto A · 1,5 mL");
  clicar("Voltar à planilha");
  clicar("Limpar F1");
  clicar("Retirar F0 da seleção");
  clicar("Revisar ciclo");
  await screen.findByRole("heading", { name: "Revisar ciclo" });
  expect(detalhes("F1 · Canela").textContent).not.toContain("Ajuste individual");
  expect(criarRodada).not.toHaveBeenCalled();
  clicar("Confirmar ciclo");
  await waitFor(() => expect(salvo).toHaveBeenCalledTimes(1));
  const dados = vi.mocked(preverRodada).mock.calls[1][0];
  expect(dados.itens).toEqual([{ animalId: "Canela" }]);
  expect(criarRodada).toHaveBeenCalledWith(dados);
});

it("deixa selecionar novamente após retirar o último participante de um ciclo livre da Agenda", async () => {
  render(<FormRodada contextoColetivo="Sanidade · Agenda" onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  await screen.findByRole("option", { hidden: true, name: "Sede" });
  expect(screen.getByRole("button", { name: "Selecionar animais" })).toHaveProperty("disabled", true);
  await selecionar("Sítio na data de início", "1");
  clicar("Selecionar animais");
  clicar("Usar Estrela");
  colar(linha("F0").getByLabelText("Início"), "01/01/2020\tData especial");
  clicar("Retirar F0 da seleção");
  clicar("Retirar animal");
  await screen.findByRole("button", { name: "Selecionar animais" });
  expect(screen.queryByRole("table")).toBeNull();
  clicar("Selecionar animais");
  clicar("Usar Estrela");
  expect(linha("F0").getByLabelText("Motivo da data diferente")).toHaveProperty("disabled", true);
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HistoricoReprodutivo } from "./HistoricoReprodutivo";
import { montarHistoriaCiclo } from "./ciclo-reprodutivo";
import { useConsultaHistoricoAnimal } from "./consulta-historico-animal";
import type { FatoHistorico } from "./fatos-historico";

function Historico({ fatos, abrir = () => {} }: { fatos: FatoHistorico[]; abrir?: (f: FatoHistorico) => void }) {
  const [consulta, atualizar] = useConsultaHistoricoAnimal();
  const historia = montarHistoriaCiclo(fatos, null, "2026-12-07");
  return <HistoricoReprodutivo historia={historia} consulta={consulta} atualizar={atualizar} onAbrir={abrir}/>;
}
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/pecuaria/rebanho/animais/a#reproducao");
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(cleanup);

it("mantém origem, material, avaliação, crias e destino do manejo ao alternar a apresentação", () => {
  const abrir = vi.fn();
  const fatos: FatoHistorico[] = [
    { id: "p1", animalId: "a", propriedadeId: 2, data: "2026-10-01", grupo: "Protocolo", tipo: "ETAPA_REALIZADA", registro: "Ovsynch",
      participacao: { id: "p1", programacao: { id: "rodada" } }, etapa: { id: "e1", tarefaId: "etapa-1", nome: "Aplicação" }, resultado: "Aplicação" },
    { id: "ia", animalId: "a", propriedadeId: 2, data: "2026-10-04", grupo: "Tentativa", tipo: "IA", origemManejo: "AVULSA", numeroTentativa: 2,
      quantidade: "1", materialUtilizado: { nome: "Sêmen Alfa", nomeProduto: null, unidade: "dose", partida: null } },
    { id: "dg", animalId: "a", data: "2026-10-10", grupo: "Avaliação", tentativaId: "ia", resultado: "NEGATIVO" },
    { id: "parto", animalId: "a", propriedadeId: 2, status: "VALIDO", data: "2026-11-04", grupo: "Parto", desfecho: "NASCIMENTO", responsavel: "Ana",
      crias: [{ id: "cria", animalId: "b", viva: true, sexo: "FEMEA", brinco: "2335" }] },
  ];
  window.history.replaceState(null, "", "/pecuaria/rebanho/animais/a?historicoCiclo=todos#reproducao");
  render(<Historico fatos={fatos} abrir={abrir}/>);
  fireEvent.click(screen.getByRole("button", {name:"Opções do histórico"}));
  for (const modo of ["Linha do tempo", "Tabela"]) {
    fireEvent.click(screen.getByRole("button", { name: modo }));
    expect(screen.getByText("Ovsynch")).toBeTruthy();
    expect(screen.getByText("Avulsa")).toBeTruthy();
    expect(screen.getByText("2ª tentativa · Sêmen Alfa · 1 dose")).toBeTruthy();
    expect(screen.getByText(/Negativo · 2ª tentativa · Inseminação artificial de 04\/10\/2026/)).toBeTruthy();
    expect(screen.getByText(/Nascimento · Ana/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "2335 · Fêmea" }).getAttribute("href")).toBe("/pecuaria/rebanho/animais/b?sitio=2");
    const etapa = screen.getByRole("button", { name: "Ver etapa" }).closest("tr")!;
    fireEvent.click(within(etapa).getByTitle("01/10/2026"));
    expect(abrir).toHaveBeenLastCalledWith(expect.objectContaining({ id: "p1", etapa: expect.objectContaining({ id: "e1" }) }), within(etapa).getByRole("button", { name: "Ver etapa" }));
    for (const [acao, id] of [["Ver tentativa", "ia"], ["Ver avaliação", "dg"], ["Ver parto", "parto"]]) {
      const botao = screen.getByRole("button", { name: acao });
      fireEvent.click(botao);
      expect(abrir).toHaveBeenLastCalledWith(expect.objectContaining({ id }), botao);
    }
  }
});

it("data inválida na URL bloqueia os resultados sem quebrar o seletor", () => {
 window.history.replaceState(null, "", "/pecuaria/rebanho/animais/a?historicoInicio=2026-02-30#reproducao");
 render(<Historico fatos={[]}/>);
 expect(screen.getByRole("alert")).toBeTruthy();
 expect(screen.getByText("Nenhum evento registrado neste período e tipo.")).toBeTruthy();
});

it("restaura página, mantém o alvo e limita o tamanho de uma consulta legada", () => {
 window.history.replaceState(null, "", "/pecuaria/rebanho/animais/a?historicoTamanho=50&historicoPagina=2#reproducao");
 const fatos = Array.from({ length: 21 }, (_, i) => ({
   id: `p${i}`, animalId: "a", propriedadeId: 7, data: `2020-01-${String(i + 1).padStart(2, "0")}`, grupo: "Parto", tipo: "DISTOCICO",
 }));
 const abrir = vi.fn();
 render(<Historico fatos={fatos} abrir={abrir}/>);
 expect(screen.getByText("11–20 de 21 registros")).toBeTruthy();
 const acaoLinha = screen.getAllByRole("button", { name: "Ver parto" })[0];
 fireEvent.click(acaoLinha);
 expect(abrir).toHaveBeenLastCalledWith(expect.objectContaining({ id: "p10" }), acaoLinha);
 fireEvent.click(screen.getByRole("button", {name:"Opções do histórico"}));
 fireEvent.click(screen.getByRole("button", {name:"Tabela"}));
 const tabela = within(screen.getByRole("table", {name:"Histórico reprodutivo"}));
 expect(tabela.getAllByRole("button", {name:"Ver parto"})).toHaveLength(10);
 const acaoTabela = tabela.getAllByRole("button", { name: "Ver parto" })[0];
 fireEvent.click(acaoTabela);
 expect(abrir).toHaveBeenLastCalledWith(expect.objectContaining({ id: "p10" }), acaoTabela);
});

it("abre toda a vida com sete eventos recentes e recupera a ordem e a página pela URL", () => {
  const fatos = Array.from({length: 9}, (_,i) => ({
    id: String(i), animalId:"a", grupo:"Parto", status:"VALIDO", data:"2026-10-0" + (i + 1),
  }));
  const {unmount}=render(<Historico fatos={fatos}/>);
  expect(screen.getByRole("heading", {name:"Vida reprodutiva"})).toBeTruthy();
  expect(screen.getByRole("combobox", {name:"Trocar ciclo"}).textContent).toContain("Toda a vida");
  expect(screen.getAllByRole("columnheader").map(c=>c.textContent)).toEqual(["Data","Evento","Detalhe"]);
  expect(screen.getAllByRole("button",{name:"Ver parto"})).toHaveLength(7);
  expect(screen.getByTitle("09/10/2026")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Próxima"}));
  const url = new URL(window.location.href);
  expect(url.searchParams.get("historicoTamanho")).toBe("7");
  expect(url.searchParams.get("historicoPagina")).toBe("2");
  unmount();
  render(<Historico fatos={fatos}/>);
  expect(screen.getByTitle("01/10/2026")).toBeTruthy();
  expect(screen.getByText("8–9 de 9 registros")).toBeTruthy();
});

it("preserva o ciclo atual vazio explícito de links anteriores", () => {
  window.history.replaceState(null,"","/?historicoCiclo=#reproducao");
  render(<Historico fatos={[
    {id:"ia",animalId:"a",grupo:"Tentativa",tipo:"IA",data:"2026-10-01"},
    {id:"parto",animalId:"a",grupo:"Parto",status:"VALIDO",data:"2026-11-02"},
  ]}/>);
  expect(screen.queryByRole("button",{name:"Ver tentativa"})).toBeNull();
  expect(screen.getByRole("button",{name:"Ver parto"})).toBeTruthy();
});

it("exibe a previsão de cada exame do IDEAGRI nas duas visualizações", () => {
  const fatos: FatoHistorico[] = ["2027-03-13", "2027-03-16"].map((dia, i) => ({
    grupo: "Avaliação", id: String(i), animalId: "a", data: i ? "2026-10-29" : "2026-10-22", resultado: "POSITIVO",
    anotacaoOriginal: JSON.stringify({ CDREPRODUCAO: i, DTPARTOPROVAVEL: dia }),
  }));
  render(<Historico fatos={fatos}/>);
  fireEvent.click(screen.getByRole("button", {name:"Opções do histórico"}));
  for (const modo of ["Linha do tempo", "Tabela"]) {
    fireEvent.click(screen.getByRole("button", { name: modo }));
    expect(screen.getByText("Positivo · Previsão de parto em 13/03/2027")).toBeTruthy();
    expect(screen.getByText("Positivo · Previsão de parto em 16/03/2027")).toBeTruthy();
    expect(document.body.textContent).not.toContain("CDREPRODUCAO");
  }
});

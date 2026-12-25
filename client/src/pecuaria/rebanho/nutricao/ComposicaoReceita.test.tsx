// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ComposicaoReceita } from "./ComposicaoReceita";
import { quantidadeNutricional } from "./quantidades";
import type { Dieta } from "./api";
afterEach(cleanup);
it("separa unidades, conserva matéria seca desconhecida e oferece tabela", () => {
  const dieta: Dieta = {id:"a",nome:"Teste",versao:1,publicadaEm:null,itens:[{produtoId:"a",produto:{nome:"Ração"},unidade:"KG",quantidadeCabecaDia:"2",materiaSecaPercentualSnapshot:"90"},{produtoId:"b",produto:{nome:"Mineral"},unidade:"KG",quantidadeCabecaDia:"0.1",materiaSecaPercentualSnapshot:null},{produtoId:"c",produto:{nome:"Líquido"},unidade:"L",quantidadeCabecaDia:"1",materiaSecaPercentualSnapshot:null}]};
  render(<ComposicaoReceita dieta={dieta} />);
  expect(screen.getByText("2,1 kg")).toBeTruthy();
  expect(screen.getAllByText("Não informada")).toHaveLength(2);
  expect(screen.queryByText("3,1 KG")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Tabela"}));
  expect(screen.getByRole("table")).toBeTruthy();
  expect(screen.getByText("90%")).toBeTruthy();
  expect(screen.getAllByText("Não informada")).toHaveLength(2);
});

it("exibe seis casas no gráfico e na tabela e não soma um ingrediente ausente como zero", () => {
  const dieta: Dieta = { id: "a", nome: "Teste", versao: 1, publicadaEm: null, itens: [
    { produtoId: "a", produto: { nome: "Ração" }, unidade: "KG", quantidadeCabecaDia: "3.500", materiaSecaPercentualSnapshot: null },
    { produtoId: "b", produto: { nome: "Mineral" }, unidade: "KG", quantidadeCabecaDia: "0.000001", materiaSecaPercentualSnapshot: null },
    { produtoId: "c", produto: { nome: "Líquido" }, unidade: "L", quantidadeCabecaDia: "", materiaSecaPercentualSnapshot: null },
  ] };
  const { container } = render(<ComposicaoReceita dieta={dieta} />);
  expect(screen.getByText("3,5 kg")).toBeTruthy();
  expect(screen.getByText("0,000001 kg")).toBeTruthy();
  expect(screen.getByText("3,500001 kg")).toBeTruthy();
  expect(screen.queryByText(/Total por cabeça.*\(L\)/i)).toBeNull();
  expect(container.textContent).not.toMatch(/R\$|NaN|0 L/);
  fireEvent.click(screen.getByRole("button", { name: "Tabela" }));
  expect(screen.getByText("0,000001 kg")).toBeTruthy();
  expect(screen.getByText("— L")).toBeTruthy();
});

it("mantém a composição vazia sem gráfico fictício e sem painel adicional no cartão", () => {
  const dieta: Dieta = { id: "a", nome: "Teste", versao: 1, publicadaEm: null, itens: [] };
  const { container } = render(<ComposicaoReceita dieta={dieta} titulo={false} alternavel={false} />);
  expect(screen.getByText("Nenhum ingrediente nesta receita.")).toBeTruthy();
  expect(container.querySelector('.receita-composicao-grupo, [data-slot="financeiro-panel"]')).toBeNull();
  expect(screen.queryByRole("button", { name: "Tabela" })).toBeNull();
});

it("formata quantidades e taxas sem perder a distinção entre zero e texto inválido", () => {
  expect(quantidadeNutricional("0.450")).toBe("0,45");
  expect(quantidadeNutricional("1.000000")).toBe("1");
  expect(quantidadeNutricional("0")).toBe("0");
  expect(quantidadeNutricional("desconhecido")).toBe("desconhecido");
});

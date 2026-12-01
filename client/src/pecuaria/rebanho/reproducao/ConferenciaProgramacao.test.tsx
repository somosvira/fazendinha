/** @vitest-environment jsdom */
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { AvisosProgramacao, ImpedimentosProgramacao, TabelaParticipantesProgramacao, type AvisoProgramacao } from "./ConferenciaProgramacao";

it("mantém marcações ao trocar de página e alterna apenas a página visível", () => {
  const animais = Array.from({ length: 11 }, (_, i) => ({ id: String(i), brinco: `B${i}`, nome: null }));
  function Tabela() {
    const [marcados, setMarcados] = useState<string[]>([]);
    return <><p data-testid="marcados">{marcados.join(",")}</p><TabelaParticipantesProgramacao animais={animais} marcados={marcados} onMarcar={setMarcados}/></>;
  }
  render(<Tabela/>);
  fireEvent.click(screen.getByRole("checkbox", { name: "Marcar B0" }));
  fireEvent.click(screen.getByRole("button", { name: /próxima/i }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Marcar página" }));
  expect(screen.getByTestId("marcados").textContent).toBe("0,10");
  fireEvent.click(screen.getByRole("checkbox", { name: "Marcar página" }));
  expect(screen.getByTestId("marcados").textContent).toBe("0");
});

it("agrupa avisos de aptidão e registra a ciência para todos os animais do grupo", () => {
  const animais = [{ id: "1", brinco: "101", nome: null }, { id: "2", brinco: "102", nome: null }];
  const avisos = animais.map(animal => ({ animalId: animal.id, mensagem: "Aviso", descricao: "Aguardando exame", motivos: ["EXAME"] }));
  function Avisos() {
    const [aceitos, setAceitos] = useState<AvisoProgramacao[]>([]);
    return <AvisosProgramacao avisos={avisos} animais={animais} aceitos={aceitos} onCiencia={setAceitos}/>;
  }
  render(<Avisos/>);
  expect(screen.getByText("Ciência necessária")).toBeTruthy();
  expect(screen.getByText("101")).toBeTruthy();
  expect(screen.getByText("102")).toBeTruthy();
  fireEvent.click(screen.getByRole("switch", { name: "Estou ciente do aviso para 2 animais." }));
  expect(screen.getByText("Ciência registrada")).toBeTruthy();
});

it("apresenta impedimentos separadamente dos avisos de ciência", () => {
  render(<ImpedimentosProgramacao itens={[{ animalId: "1", codigo: "BLOQUEIO", descricao: "Animal impedido" }]} animais={[{ id: "1", brinco: "101", nome: null }]}/>);
  expect(screen.getByText("Impede a programação")).toBeTruthy();
  expect(screen.getByText("Animal impedido")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Impedimentos" })).queryByRole("switch")).toBeNull();
});

it("mostra a aptidão informada sem deduzi-la do texto de impedimento", () => {
  const { container } = render(<TabelaParticipantesProgramacao aptidaoCompacta animais={[
    { id: "1", brinco: "101", nome: null, aptidao: "PENDENTE", aviso: "Condição sanitária: restrição" },
    { id: "2", brinco: "102", nome: null, aptidao: null, aviso: "Outra restrição" },
  ]}/>);
  expect(within(container).getByText("A confirmar")).toBeTruthy();
  expect(within(container).getByText("Não informada")).toBeTruthy();
  expect(within(container).getByRole("button", { name: "Aviso de 101" })).toBeTruthy();
});

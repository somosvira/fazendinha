// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CamposAvaliacao, type AlteracaoAvaliacao } from "./CamposAvaliacao";
import { VinculosConclusaoAvaliacao, vinculosElegiveisAvaliacao, type NecessidadeSelecionavel } from "./VinculosConclusaoAvaliacao";
import type { DadosAvaliacaoContextual, VinculoConclusaoInput } from "./avaliacao-contextual-api";

afterEach(cleanup);

const data = "2026-12-18";
const reconfirmacao = { id: "reconf", finalidade: "RECONFIRMACAO", previstaPara: data, dataReferencia: "2026-12-01" };
const sexagem = { id: "sexo", finalidade: "SEXAGEM", previstaPara: "2026-12-19", dataReferencia: "2026-12-01" };
const ambos: VinculoConclusaoInput[] = [
  { demandaId: "reconf", campo: "CONCLUSAO_GESTACIONAL" },
  { demandaId: "sexo", campo: "SEXO_FETAL" },
];
const positivoComSexagem = { resultado: "RECONFIRMACAO", finalidade: "RECONFIRMACAO", sexoFetal: "F" };

it("valida separadamente as pendências conforme a finalidade e evidência", () => {
  const filtros = { data, vinculos: ambos, dados: positivoComSexagem };
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [] })).toEqual([]);
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [reconfirmacao] })).toEqual([ambos[0]]);
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [sexagem] })).toEqual([ambos[1]]);
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [reconfirmacao, sexagem] })).toEqual(ambos);
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [reconfirmacao, sexagem], dados: { ...positivoComSexagem, sexoFetal: null } })).toEqual([ambos[0]]);
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [reconfirmacao, sexagem], dados: { resultado: "INCONCLUSIVO", finalidade: "RECONFIRMACAO" } })).toEqual([]);
});

it("usa a data da regra na reconfirmação e revalida vínculo pelo tipo e versão do exame", () => {
  const filtros = { data, vinculos: ambos, dados: positivoComSexagem, tipoExameId: "US", versaoFormato: 2, propriedadeId: 7 };
  const necessidade = { ...reconfirmacao, previstaPara: "2026-12-10", previstaPelaRegra: "2026-12-19" };
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [necessidade] })).toEqual([]);
  const revisada = { ...necessidade, previstaPelaRegra: data, regraSnapshot: { tipoExameId: "US", tipoExameVersao: 1 }, propriedadeOrigemId: 7 };
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [revisada] })).toEqual([]);
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [revisada], versaoFormato: 1 })).toEqual([ambos[0]]);
  expect(vinculosElegiveisAvaliacao({ ...filtros, necessidades: [revisada], versaoFormato: 1, propriedadeId: 9 })).toEqual([]);
});

function Formulario({ necessidades = [], dadosIniciais = {}, fixarFinalidade = false }: {
  necessidades?: NecessidadeSelecionavel[];
  dadosIniciais?: AlteracaoAvaliacao;
  fixarFinalidade?: boolean;
}) {
  const [dados, setDados] = useState(dadosIniciais);
  const [vinculos, setVinculos] = useState<VinculoConclusaoInput[]>([]);
  const filtros = { necessidades, dados: dados as DadosAvaliacaoContextual, data, vinculos };
  return <>
    <CamposAvaliacao emModalMatriz dados={dados} fixarFinalidade={fixarFinalidade}
      onChange={patch => setDados(atual => ({ ...atual, ...patch }))}
      aposResultado={<VinculosConclusaoAvaliacao {...filtros} onChange={setVinculos}/>}/>
    <output data-testid="rascunho">{JSON.stringify({ ...dados, vinculos: vinculosElegiveisAvaliacao(filtros) })}</output>
  </>;
}

function escolher(rotulo: string, opcao: string) {
  fireEvent.click(screen.getByRole("combobox", { name: rotulo }));
  fireEvent.click(screen.getByRole("option", { name: opcao }));
}

function rascunho() {
  return JSON.parse(screen.getByTestId("rascunho").textContent ?? "{}");
}

it("registra sexo opcional na mesma reconfirmação e limpa a seleção ao mudar o resultado", () => {
  render(<Formulario fixarFinalidade dadosIniciais={{ finalidade: "RECONFIRMACAO" }} necessidades={[reconfirmacao, sexagem]}/>);
  expect(screen.getAllByRole("radio").every(radio => !(radio as HTMLInputElement).checked)).toBe(true);
  expect(screen.queryByRole("combobox", { name: "Sexagem fetal (opcional)" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Positivo" }));
  expect(rascunho()).toMatchObject({ finalidade: "RECONFIRMACAO", resultado: "RECONFIRMACAO", sexoFetal: null });
  escolher("Sexagem fetal (opcional)", "Fêmea");
  fireEvent.click(screen.getByRole("checkbox", { name: /Reconfirmação/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Sexagem/ }));
  expect(rascunho()).toMatchObject({ sexoFetal: "F", vinculos: ambos });
  fireEvent.click(screen.getByRole("radio", { name: "Inconclusivo" }));
  expect(rascunho()).toMatchObject({ resultado: "INCONCLUSIVO", sexoFetal: null, vinculos: [] });
  expect(screen.queryByRole("combobox", { name: "Sexagem fetal (opcional)" })).toBeNull();
});

it("registra aptidão avulsa como exame realizado sem conclusão gestacional", () => {
  render(<Formulario/>);
  escolher("Finalidade do exame", "Avaliação de aptidão");
  fireEvent.click(screen.getByRole("radio", { name: "Apta" }));
  expect(rascunho()).toMatchObject({ resultado: "NAO_AVALIADO", realizadoSemDG: true, resultadoAptidao: "APTO" });
  escolher("Atendimento", "Exame não realizado");
  expect(rascunho()).toMatchObject({ resultado: "NAO_AVALIADO", realizadoSemDG: false, resultadoAptidao: null });
});

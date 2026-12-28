// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PartosPrevistos } from "./PartosPrevistos";
import { reqV4, type AnimalReprodutivo, type PainelReprodutivo } from "./api";
vi.mock("./api", () => ({reqV4:vi.fn()}));
beforeEach(() => { vi.resetAllMocks(); window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=partos"); });
afterEach(cleanup);
function animal(id:string, previsao:string|null, encerradaEm:string|null=null): AnimalReprodutivo {
  return {animalId:id,brinco:id,nome:null,situacao:"GESTANTE",partos:0,tentativasCiclo:1,restricoes:[],gestacao:{id:`g-${id}`,status:"VALIDO",previsaoParto:previsao,encerradaEm}};
}
it("distingue previsão registrada, previsão desconhecida e gestação encerrada, apenas por leitura",async()=>{
  const painel: PainelReprodutivo={animais:[animal("Flor","2026-11-08"),animal("Sem previsão",null),animal("Encerrada","2026-10-01","2026-10-02")],tentativas:[],avaliacoes:[],partos:[],restricoes:[]};
  vi.mocked(reqV4).mockResolvedValue(painel);
  render(<PartosPrevistos propriedadeId={7}/>);
  expect(screen.getByRole("status", { name: "Carregando previsões de parto" })).toBeTruthy();
  expect(screen.queryByText("Nenhuma gestação vigente no sítio consultado.")).toBeNull();
  await screen.findAllByText("Flor");
  expect(screen.queryByRole("status", { name: "Carregando previsões de parto" })).toBeNull();
  expect(screen.getAllByText("08/11/2026").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Não informada").length).toBeGreaterThan(0);
  expect(screen.queryByText("Encerrada")).toBeNull();
  expect(screen.queryByRole("columnheader",{name:"Data do parto"})).toBeNull();
  expect(reqV4).toHaveBeenCalledWith("/reproducao?recorte=partos-previstos",undefined,"GET",7);
  expect(screen.getAllByRole("link",{name:"Ver gestação"})[0].getAttribute("href")).toContain("sitio=7#reproducao");
});

it("alterna previsão por data real, mantém gestação sem data no final e ordena também a matriz", async () => {
  const painel: PainelReprodutivo = {
    animais: [animal("M10", "2027-01-02"), animal("M3", null), animal("M20", "2026-10-16")],
    tentativas: [], avaliacoes: [], partos: [], restricoes: [],
  };
  vi.mocked(reqV4).mockResolvedValue(painel);
  render(<PartosPrevistos propriedadeId={7}/>);
  const tabela = within(await screen.findByRole("table", { name: "Previsões de parto" }));
  const linhas = () => tabela.getAllByRole("row").slice(1).map(l => within(l).getByRole("link", { name: /M\d+/ }).textContent);
  expect(linhas()).toEqual(["M20", "M10", "M3"]);
  expect(tabela.getByRole("columnheader", { name: "Previsão de parto" }).getAttribute("aria-sort")).toBe("ascending");
  fireEvent.click(tabela.getByRole("button", { name: /^Ordenar por Previsão de parto/ }));
  expect(linhas()).toEqual(["M10", "M20", "M3"]);
  expect(new URLSearchParams(window.location.search).get("previsaoPartosOrdemDirecao")).toBe("desc");

  fireEvent.click(tabela.getByRole("button", { name: /^Ordenar por Matriz/ }));
  expect(linhas()).toEqual(["M3", "M10", "M20"]);
  fireEvent.click(screen.getByRole("button", { name: /^Ordenar: / }));
  fireEvent.click(screen.getByRole("button", { name: "Restaurar padrão" }));
  expect(linhas()).toEqual(["M20", "M10", "M3"]);
  expect(tabela.getByRole("columnheader", { name: "Previsão de parto" }).getAttribute("aria-sort")).toBe("ascending");
});

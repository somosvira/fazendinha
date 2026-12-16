import { StrictMode } from "react";
// @vitest-environment jsdom
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { alterarControle } from "../../../lib/controles.fixture";
import { reqV4 } from "./api";
import { DemandasAcompanhamento, DetalheAcompanhamento, type DemandaAcompanhamento } from "./DemandasAcompanhamento";
vi.mock("./api", () => ({ reqV4: vi.fn().mockResolvedValue({ itens: [{ id: "d", tarefaId: "t", finalidade: "SEXAGEM", ocorrencia: 1, tentativaId: null, gestacaoId: null, previstaPara: null, estado: "PENDENTE", motivoEncerramento: null, regraSnapshot: {}, exameResolucaoId: null }], total: 1, pagina: 1, porPagina: 10, resumo: { total: 1, pendentes: 1, resolvidas: 0, encerradas: 0, semData: 1 } }) }));
afterEach(()=>{cleanup();window.history.replaceState(null,"","/");});
it("mostra acompanhamento sem prazo configurado sem inventar data ou regra", async () => {
  render(<DemandasAcompanhamento animalId="a" propriedadeId={7} painel={{ animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [] }} podeLancar={false} onAvaliar={vi.fn()} atualizacao={1} />);
  expect(await screen.findByText("Sem data definida")).toBeTruthy();
  expect(screen.getByRole("cell", { name: "Sexagem" })).toBeTruthy();
  expect(screen.getByText("Acompanhamento do exame")).toBeTruthy();
  expect(screen.queryByText(/Regra versão/)).toBeNull();
});

it("exibe os prazos da regra e do reagendamento mesmo em consulta sem acesso de lançamento", () => {
  const demanda: DemandaAcompanhamento = {
    id: "reconf", finalidade: "RECONFIRMACAO", ocorrencia: 1, tentativaId: null, gestacaoId: "g",
    previstaPara: "2026-12-18", previstaPelaRegra: "2026-12-15", estado: "PENDENTE", motivoEncerramento: null,
    regraSnapshot: { politicaVersao: 2 }, exameResolucaoId: null,
    decisaoOperacional: { tipo: "REAGENDAR", motivo: "Confirmado no calendário da equipe" },
  };
  render(<DetalheAcompanhamento demanda={demanda} podeLancar={false} onFechar={vi.fn()} onAvaliar={vi.fn()}/>);
  expect(screen.getByText("Reagendado para 18/12/2026")).toBeTruthy();
  expect(screen.getByText("Previsão original")).toBeTruthy();
  expect(screen.getByText("15/12/2026")).toBeTruthy();
  expect(screen.getByText("Confirmado no calendário da equipe")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Registrar avaliação" })).toBeNull();
});

it("oferece planejamento diretamente e exige prévia e motivo para criar sem alterar acompanhamentos existentes", async () => {
  vi.mocked(reqV4).mockImplementation(async (path) => {
    if (path.endsWith("/politicas")) return [{id:"regra1",versao:2,vigenteDesde:"2026-10-01"}] as never;
    if (path.endsWith("/previa")) return {revisao:"revisao1",propostas:[{acao:"CRIAR",finalidade:"DIAGNOSTICO",ocorrencia:1,previstaPara:"2026-10-20",tentativaId:"tentativa1"}]} as never;
    return {itens:[],total:0,pagina:1,porPagina:10,resumo:{total:0,pendentes:0,resolvidas:0,encerradas:0,semData:0}} as never;
  });
  render(<DemandasAcompanhamento animalId="a" propriedadeId={7} painel={{ animais: [], tentativas: [{id:"tentativa1",animalId:"a",status:"VALIDO",data:"2026-10-01"}], avaliacoes: [], partos: [], restricoes: [] }} podeLancar onAvaliar={vi.fn()} atualizacao={1}/>);
  const regra = await screen.findByRole("combobox", {name:"Regra para os acompanhamentos novos"});
  expect(regra.closest("details")).toBeNull();
  await alterarControle(regra,{target:{value:"regra1"}});
  fireEvent.click(screen.getByRole("button",{name:"Ver prévia"}));
  const confirmar=await screen.findByRole("button",{name:"Confirmar criação conferida"});
  expect(confirmar).toHaveProperty("disabled",true);
  fireEvent.change(screen.getByLabelText("Motivo obrigatório"),{target:{value:"Planejamento conferido no histórico"}});
  expect(confirmar).toHaveProperty("disabled",false);
  fireEvent.click(confirmar);
  await waitFor(()=>expect(reqV4).toHaveBeenCalledWith("/reproducao/acompanhamento/adocao",expect.objectContaining({politicaId:"regra1",revisao:"revisao1",tentativaIds:["tentativa1"],motivo:"Planejamento conferido no histórico"}),"POST",7));
});

it("calendário consulta todas as páginas e conserva avaliações sem data", async () => {
 vi.mocked(reqV4).mockImplementation(async path => {const pagina=new URLSearchParams(path.split("?")[1]).get("pagina");return {itens:[{id:`d${pagina}`,finalidade:pagina==="1"?"DIAGNOSTICO":"SEXAGEM",ocorrencia:1,tentativaId:null,gestacaoId:null,previstaPara:null,estado:"PENDENTE",motivoEncerramento:null,regraSnapshot:{},exameResolucaoId:null}],total:2,pagina:Number(pagina),porPagina:1,resumo:{total:2,pendentes:2,resolvidas:0,encerradas:0,semData:2}} as never;});
 render(<DemandasAcompanhamento naFicha animalId="a" propriedadeId={7} painel={{animais:[],tentativas:[],avaliacoes:[],partos:[],restricoes:[]}} podeLancar={false} onAvaliar={vi.fn()} atualizacao={1}/>);
 fireEvent.click(screen.getByRole("button",{name:"Calendário"}));
 expect(await screen.findByRole("button",{name:"Sexagem"})).toBeTruthy();
 expect(screen.getByRole("button",{name:"Diagnóstico"})).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Sexagem"}));
 expect(await screen.findByRole("heading",{name:"Avaliação ou retorno"})).toBeTruthy();
 expect(screen.queryByRole("button",{name:"Registrar avaliação"})).toBeNull();
});

it("permite repetir uma consulta de calendário que falhou", async () => {
 const resposta={itens:[],total:0,pagina:1,porPagina:10,resumo:{total:0,pendentes:0,resolvidas:0,encerradas:0,semData:0}};
 vi.mocked(reqV4).mockResolvedValue(resposta as never);
 render(<DemandasAcompanhamento naFicha animalId="a" propriedadeId={7} painel={{animais:[],tentativas:[],avaliacoes:[],partos:[],restricoes:[]}} podeLancar={false} onAvaliar={vi.fn()} atualizacao={1}/>);
 await screen.findByText("Nenhum acompanhamento planejado registrado para este animal.");
 vi.mocked(reqV4).mockRejectedValueOnce(new Error("Falha de conexão"));
 fireEvent.click(screen.getByRole("button",{name:"Calendário"}));
 fireEvent.click(await screen.findByRole("button",{name:"Tentar carregar calendário novamente"}));
 expect(await screen.findByRole("region",{name:"Calendário de avaliações e retornos"})).toBeTruthy();
});

it("endereço abre o cuidado exato fora da primeira página inclusive em StrictMode", async () => {
  window.history.replaceState(
    null,
    "",
    "/pecuaria/rebanho/animais/a?sitio=7&demandaId=d2#reproducao",
  );
  vi.mocked(reqV4).mockImplementation(async (path) => {
    if (path.endsWith("/politicas")) return [];
    const pagina = Number(
      new URLSearchParams(path.split("?")[1]).get("pagina"),
    );
    return {
      itens: [
        {
          id: `d${pagina}`,
          finalidade: "DIAGNOSTICO",
          ocorrencia: 1,
          tentativaId: "tentativa",
          gestacaoId: null,
          previstaPara: pagina === 2 ? "2026-11-20" : null,
          estado: "PENDENTE",
          motivoEncerramento: null,
          regraSnapshot: {},
          exameResolucaoId: null,
        },
      ],
      total: 2,
      pagina,
      porPagina: 1,
      resumo: {
        total: 2,
        pendentes: 2,
        resolvidas: 0,
        encerradas: 0,
        semData: 1,
      },
    };
  });
  const avaliar = vi.fn();
  render(
    <StrictMode>
      <DemandasAcompanhamento
        naFicha
        animalId="a"
        propriedadeId={7}
        painel={{
          animais: [],
          tentativas: [],
          avaliacoes: [],
          partos: [],
          restricoes: [],
        }}
        podeLancar
        onAvaliar={avaliar}
        atualizacao={1}
      />
    </StrictMode>,
  );
  await screen.findByRole("heading", { name: "Avaliação ou retorno" });
  expect(screen.getByText("20/11/2026")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Registrar avaliação" }));
  expect(avaliar).toHaveBeenCalledWith(
    expect.objectContaining({ id: "d2", previstaPara: "2026-11-20" }),
  );
});

it("encaminha a demanda e seu acionador exatos para o detalhe da ficha", async () => {
  const demanda = {
    id: "d2", finalidade: "SEXAGEM", ocorrencia: 1, tentativaId: null, gestacaoId: null, previstaPara: null,
    estado: "RESOLVIDA", motivoEncerramento: null, regraSnapshot: {}, exameResolucaoId: "e2",
  };
  vi.mocked(reqV4).mockResolvedValue({ itens: [demanda], total: 1, pagina: 1, porPagina: 10 });
  const abrir = vi.fn();
  render(<DemandasAcompanhamento naFicha animalId="a" propriedadeId={7}
    painel={{ animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [] }}
    podeLancar={false} onAvaliar={vi.fn()} onAbrirDetalhe={abrir} atualizacao={1}/>);
  const linha = await screen.findByRole("button", { name: "Ver acompanhamento" });
  fireEvent.click(linha);
  expect(abrir).toHaveBeenLastCalledWith(demanda, linha);
  fireEvent.click(screen.getByRole("button", { name: "Calendário" }));
  const evento = await screen.findByRole("button", { name: "Sexagem" });
  fireEvent.click(evento);
  expect(abrir).toHaveBeenLastCalledWith(demanda, evento);
  expect(screen.queryByRole("heading", { name: "Avaliação ou retorno" })).toBeNull();
});

it("inclui o retorno avulso na contagem, na lista e no calendário, com acesso ao exame", async () => {
  const abrir = vi.fn();
  const hoje = (await import("../../../lib/hoje")).getHojeISO();
  const resumo = { pendentes: 0, resolvidas: 0, encerradas: 0, total: 0, semData: 0 };
  vi.mocked(reqV4).mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10, resumo });
  render(<DemandasAcompanhamento naFicha animalId="a" propriedadeId={7} resumo={resumo} abrirExame={abrir}
    retornos={[{ avaliacaoId: "exame", finalidade: "DIAGNOSTICO", previstaPara: hoje, dataReferencia: hoje }]}
    painel={{ animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [] }} podeLancar={false} onAvaliar={vi.fn()} atualizacao={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "Ver exame" }));
  expect(screen.getByText("Pendentes", {selector:"dt"}).nextElementSibling?.textContent).toBe("1");
  expect(screen.queryByText("Sem pendências")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Calendário" }));
  fireEvent.click(await screen.findByRole("button", { name: /Retorno de diagnóstico pendente, dia/ }));
  expect(abrir.mock.calls.map(c => c[0])).toEqual(["exame", "exame"]);
});

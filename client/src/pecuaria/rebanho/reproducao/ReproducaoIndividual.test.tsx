// @vitest-environment jsdom
import { abrirFiltrosConsulta, alterarControle, aplicarFiltrosConsulta } from "../../../lib/controles.fixture";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getHojeISO } from "../../../lib/hoje";
import { ReproducaoIndividual } from "./ReproducaoIndividual";
import type { PartoDeclarado } from "./maternidade-api";
import type { DemandaAcompanhamento } from "./acompanhamento-api";
import type { DetalheParto } from "./DetalheParto";
import { ModalHistoriaCiclo } from "./ModalHistoriaCiclo";
import { obterReproducao, reqV4, type PainelReprodutivo } from "./api";
vi.mock("./api", () => ({ obterReproducao: vi.fn(), reqV4: vi.fn() }));
const listarProtocolosAnimal = vi.hoisted(() => vi.fn());
vi.mock("../protocolos/api", async importOriginal => ({ ...await importOriginal<object>(), listarProtocolosAnimal }));
vi.mock("./ElegibilidadeAnimal", () => ({ ElegibilidadeAnimal: ({ consulta }: { consulta: {verPainel: (v: "restricoes" | "retornos") => void} }) => <>
 <input aria-label="Critérios completos" defaultValue="rascunho"/>
 <button onClick={() => consulta.verPainel("retornos")}>Retornos</button>
 <button onClick={() => consulta.verPainel("restricoes")}>Restrições</button>
</> }));
vi.mock("../custos/CustosDiretos", () => ({ CustosDiretos: ({ finalidadeInicial }: { finalidadeInicial: string }) => <p>Custos {finalidadeInicial}</p> }));
vi.mock("./DetalheParto", () => ({ DetalheParto: ({ id, propriedadeId, modal }: Parameters<typeof DetalheParto>[0]) => {
 const dados = <p>Parto {id} · sítio {propriedadeId}</p>;
 return modal ? <ModalHistoriaCiclo titulo={modal.titulo} assunto="Parto" sintese={modal.data} registro={<p>Origem do parto</p>}
   fechar={modal.fechar}>{dados}</ModalHistoriaCiclo> : dados;
} }));
const detalhesReais = vi.hoisted(() => ({ ativo: false }));
vi.mock("./DetalheFato", async importar => {
 const original = await importar<typeof import("./DetalheFato")>();
 return { DetalheFato: (props: Parameters<typeof original.DetalheFato>[0]) => detalhesReais.ativo
   ? <original.DetalheFato {...props}/>
   : <div><p>Fato {props.fato.id}</p><button onClick={props.onFechar}>Fechar fato</button></div> };
});
vi.mock("./FormReproducao", () => ({ FormReproducao: ({ onSalvo, demandaInicial, onRetornoRegistrado }: { onSalvo: () => void; demandaInicial?: DemandaAcompanhamento; onRetornoRegistrado?: (id: string) => void }) => <div><p>Formulário preservado</p><span>{demandaInicial?.id}</span><button onClick={() => { onRetornoRegistrado?.("exame-retorno"); onSalvo(); }}>Salvar formulário</button><button onClick={onSalvo}>Salvar sem retorno</button></div> }));
beforeEach(() => { localStorage.clear(); listarProtocolosAnimal.mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10 }); window.history.replaceState(null,"","/"); vi.stubGlobal("ResizeObserver",class {observe(){} unobserve(){} disconnect(){}}); Element.prototype.scrollIntoView=vi.fn(); vi.mocked(reqV4).mockImplementation(async url => url.startsWith("/reproducao/acompanhamento?") ? paginaDemandas([]) : []); });
afterEach(() => { detalhesReais.ativo = false; cleanup(); vi.clearAllMocks(); window.history.replaceState(null, "", "/"); });
function painel(animalId = "a"): PainelReprodutivo {
 const tentativas = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, animalId, data: `2020-09-${String(i + 1).padStart(2, "0")}`, tipo: i === 0 ? "TE" : "IA", ordem: i + 1, status: "VALIDO" }));
 return { animais: [{ animalId, brinco: animalId, nome: null, situacao: "VAZIA", tentativasCiclo: 999, resumoAcompanhamento: {dataReferencia:getHojeISO(),tentativas:12,referencia:{tipo:"SITUACAO_INICIAL",data:"2020-08-01"}}, partos: 1, gestacao: null, restricoes: [] }], tentativas, avaliacoes: [], partos: [], restricoes: [], situacoesIniciais: [{ id: "inicio", animalId, data: "2020-08-01", situacao: "VAZIA", status:"VALIDO" }], marcos: { estado: "VAZIA", marcos: [], eventos: [{ id: "previsao", data: "2099-10-20", titulo: "Fim do PEV", pendente: true }], intervalos: [{ rotulo: "Liberação até primeiro serviço", dias: null }] } };
}
function contagemTentativas() { return screen.getByText("Tentativas no ciclo").parentElement!.querySelector("b")!.textContent; }
async function abrirConsulta(name: string) {
 const nav = await screen.findByRole("navigation", {name: "Consultas da matriz"});
 const botao = within(nav).getByRole("button", { name });
 botao.focus();
 fireEvent.click(botao);
 return screen.findByRole("dialog", {name});
}
function fecharConsulta() {
 fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Fechar" }));
}
async function abrirTentativas() {
 fireEvent.click(await screen.findByText("Tentativas no ciclo"));
 return screen.findByRole("dialog", {name:"Tentativas no ciclo"});
}
function secao(nome: string) { return screen.getByRole("heading", { name: nome }).closest("section")!; }

it("reúne eventos, preserva paginação no alternador e reaproveita a leitura", async () => {
 const dados = painel();
 dados.avaliacoes = [{ id: "aval", animalId: "a", data: "2020-09-02", resultado: "NEGATIVO", status: "VALIDO" }];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByRole("heading", { name: "Vida reprodutiva" });
 expect(contagemTentativas()).toBe("12");
 expect(screen.queryByText("Fim do PEV")).toBeNull();
 const historico = within(secao("Vida reprodutiva"));
 expect(historico.getByRole("table", { name: "Histórico reprodutivo" })).toBeTruthy();
 fireEvent.click(historico.getByRole("button", { name: "Opções do histórico" }));
 fireEvent.click(historico.getByRole("button", { name: "Linha do tempo" }));
 expect(historico.getByRole("table", { name: "Histórico reprodutivo por data" })).toBeTruthy();
 expect(historico.getByText("1–7 de 14 registros")).toBeTruthy();
 fireEvent.click(historico.getByRole("button", { name: "Próxima" }));
 expect(historico.getByRole("button", { name: "Ver avaliação" })).toBeTruthy();
 fireEvent.click(historico.getByRole("button", { name: "Tabela" }));
 expect(historico.getByText("8–14 de 14 registros")).toBeTruthy();
 expect(historico.getByRole("button", { name: "Ver avaliação" })).toBeTruthy();
 expect(historico.getAllByRole("columnheader").map(c => c.textContent)).toEqual(["Data", "Evento", "Detalhe"]);
 expect(vi.mocked(obterReproducao)).toHaveBeenCalledTimes(1);
 expect(listarProtocolosAnimal).toHaveBeenCalledTimes(1);
 expect(secao("Vida reprodutiva").closest(".repro-individual")?.querySelector("details")).toBeNull();
});
it("conserva deep links e detalhes, filtra período e mantém rascunho ao atualizar", async () => {
 window.history.replaceState(null, "", "/?fatoId=t0#reproducao");
 vi.mocked(obterReproducao).mockResolvedValue(painel());
 const { rerender } = render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={true}/>);
 expect(await screen.findByText("Fato t0", undefined, { timeout: 5000 })).toBeTruthy();
 fireEvent.click(screen.getByRole("button", { name: "Fechar fato" }));
 expect(new URLSearchParams(window.location.search).has("fatoId")).toBe(false);
 await abrirConsulta("Aptidão e restrições");
 const criterio = screen.getByLabelText("Critérios completos") as HTMLInputElement;
 fireEvent.change(criterio, { target: { value: "alterado" } });
 fireEvent.click(screen.getByRole("button", { name: "Restrições" }));
 fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
 expect((screen.getByLabelText("Critérios completos") as HTMLInputElement).value).toBe("alterado");
 rerender(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={true} recarregarToken={1}/>);
 await waitFor(() => expect(obterReproducao).toHaveBeenCalledTimes(2));
 expect((screen.getByLabelText("Critérios completos") as HTMLInputElement).value).toBe("alterado");
 fecharConsulta();
 await abrirConsulta("Intervalos");
 expect(screen.getByText("Não aferido")).toBeTruthy();
 fecharConsulta();
 fireEvent.click(within(secao("Vida reprodutiva")).getByRole("button", {name:/^Período do histórico reprodutivo/}));
 fireEvent.change(screen.getByLabelText("Data inicial"), { target: { value: "2020-09-10" } });
 fireEvent.click(screen.getByRole("button", {name:"Aplicar período"}));
 expect(new URLSearchParams(window.location.search).get("historicoInicio")).toBe("2020-09-10");
 await abrirConsulta("Custos diretos");
 expect(screen.getByText("Custos REPRODUCAO")).toBeTruthy();
 fecharConsulta();
 expect(screen.queryByText("Fato t0")).toBeNull();
 window.history.replaceState(null, "", "/?fatoId=t1#reproducao");
 fireEvent(window, new PopStateEvent("popstate"));
 expect(await screen.findByText("Fato t1")).toBeTruthy();
 window.history.replaceState(null, "", "/#reproducao");
 fireEvent(window, new PopStateEvent("popstate"));
 expect(screen.queryByText("Fato t1")).toBeNull();
});
it("não deduz início ou IATF de tentativa avulsa e não usa contagem técnica do ciclo", async () => {
 const dados = painel(); dados.situacoesIniciais = []; dados.animais[0].resumoAcompanhamento!.referencia=null;
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" podeLancar={false}/>);
 await screen.findByText("Tentativas no ciclo");
 expect(contagemTentativas()).toBe("12");
 await abrirTentativas();
 expect(screen.getByText("Tentativas registradas")).toBeTruthy();
 expect(screen.queryByText("Início não comprovado")).toBeNull();
 fecharConsulta();
 await abrirConsulta("Protocolos");
 expect(await screen.findByText(/Nenhum protocolo reprodutivo encontrado/)).toBeTruthy();
 expect(screen.queryByText("999")).toBeNull();
 expect(vi.mocked(reqV4).mock.calls.some(([url]) => url.includes("/reproducao/participacoes"))).toBe(false);
});
it("usa último desfecho factual válido incluindo aborto como referência", async () => {
 const dados = painel(); dados.partos = [{ id:"antigo", animalId:"a", data:"2020-09-01", desfecho:"NASCIMENTO", status:"VALIDO" },{ id:"aborto", animalId:"a", data:"2020-09-10", desfecho:"ABORTO", status:"VALIDO" },{ id:"anulado", animalId:"a", data:"2020-09-12", status:"ANULADO" }];
 dados.animais[0].resumoAcompanhamento={dataReferencia:getHojeISO(),tentativas:2,referencia:{tipo:"ABORTO",data:"2020-09-10"}};
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" podeLancar={false}/>);
 await screen.findByText("Tentativas no ciclo");expect(contagemTentativas()).toBe("2");
 expect(within(await abrirTentativas()).getByText("Aborto registrado · 10/09/2020")).toBeTruthy();
 fecharConsulta();
});
it("ignora painel e protocolos obsoletos ao trocar animal e sítio", async () => {
 let resolverPainel!: (p: PainelReprodutivo) => void;
 vi.mocked(obterReproducao).mockImplementationOnce(() => new Promise(r => { resolverPainel = r; })).mockResolvedValue(painel("b"));
 const { rerender } = render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 rerender(<ReproducaoIndividual animalId="b" propriedadeId={2} podeLancar={false}/>);
 await screen.findByRole("heading", { name:"Vida reprodutiva" });
 resolverPainel({ ...painel(), situacoesIniciais: [{ id:"antiga",animalId:"a",data:"1990-01-01",situacao:"GESTANTE" }] });
 await waitFor(() => expect(screen.queryByText(/1990/)).toBeNull());
 expect(screen.queryByText("Programação obsoleta")).toBeNull();
 expect(obterReproducao).toHaveBeenLastCalledWith("b",2);
});
it("limpa cartões, fatos e protocolo de A ao trocar para B mesmo com erro no novo sítio", async () => {
 vi.mocked(obterReproducao).mockResolvedValueOnce(painel()).mockRejectedValueOnce(new Error("Consulta de B indisponível"));
 listarProtocolosAnimal.mockResolvedValueOnce({ itens: [{
   id: "a-prot", animalId: "a", propriedadeId: 1, protocolo: {id:"p", nome:"Protocolo só de A", versao:1}, programacao: null,
   inicioReferencia: "2020-08-15", inicioEfetivo: "2020-08-15", encerradoEm: null, fase: { situacao:"EM_ANDAMENTO", total:2, atendidas:1, atual:null },
 }], total: 1, pagina: 1, porPagina: 10 });
 window.history.replaceState(null, "", "/?tentativaId=t0#reproducao");
 const { rerender } = render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByText("Fato t0");
 await screen.findByText("Protocolo só de A");
 rerender(<ReproducaoIndividual animalId="b" propriedadeId={2} podeLancar={false}/>);
 expect(screen.queryByText("Fato t0")).toBeNull();
 expect(screen.queryByText("Tentativas no ciclo")).toBeNull();
 expect(screen.queryByText(/Protocolo só de A/)).toBeNull();
 expect(await screen.findByText("Consulta de B indisponível")).toBeTruthy();
});
it("distingue falha de protocolos e vazio, permitindo nova tentativa sem perder histórico", async () => {
 vi.mocked(obterReproducao).mockResolvedValue(painel());
 listarProtocolosAnimal.mockRejectedValue(new Error("Falha de protocolos"));
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 expect(await screen.findByText(/Histórico de protocolos não consultado/)).toBeTruthy();
 expect(screen.getByRole("heading", { name:"Vida reprodutiva" })).toBeTruthy();
 const protocolos = within(await abrirConsulta("Protocolos"));
 expect(await protocolos.findByText("Falha de protocolos")).toBeTruthy();
 expect(protocolos.queryByText(/Nenhum protocolo reprodutivo encontrado/)).toBeNull();
 listarProtocolosAnimal.mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10 });
 fireEvent.click(protocolos.getByRole("button", { name:"Tentar novamente" }));
 expect(await protocolos.findByText(/Nenhum protocolo reprodutivo encontrado/)).toBeTruthy();
});

it.each([0,1,2,3])("conserva %s tentativas factuais sem completar lacunas", async quantidade => {
 const dados = painel();dados.tentativas=dados.tentativas.slice(0,quantidade);dados.animais[0].resumoAcompanhamento!.tentativas=quantidade;
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" podeLancar={false}/>);
 await screen.findByText("Tentativas no ciclo");expect(contagemTentativas()).toBe(String(quantidade));
 fireEvent.click(screen.getByRole("button", { name: "Opções do histórico" }));
 await abrirFiltrosConsulta(secao("Vida reprodutiva"));
 fireEvent.click(screen.getByRole("button",{name:"Tipos de registro"}));fireEvent.click(screen.getByRole("option",{name:"Tentativas"}));fireEvent.keyDown(screen.getByPlaceholderText("Buscar opção…"),{key:"Escape"});
 await aplicarFiltrosConsulta();
 expect(within(secao("Vida reprodutiva")).queryAllByRole("button",{name:"Ver tentativa"})).toHaveLength(quantidade);
});
const paginaDemandas = <T extends { estado: string },>(itens: T[]) => ({ itens, total: itens.length, pagina: 1, porPagina: 10, resumo: { total: itens.length, pendentes: itens.filter(d => d.estado === "PENDENTE").length, resolvidas: itens.filter(d => d.estado === "RESOLVIDA").length, encerradas: 0, semData: 0 } });
const demandaPendente: DemandaAcompanhamento = { id:"d", finalidade:"DIAGNOSTICO",ocorrencia:1,tentativaId:"t0",gestacaoId:null,previstaPara:"2020-10-01",estado:"PENDENTE",motivoEncerramento:null,regraSnapshot:{politicaVersao:1},exameResolucaoId:null };
it.each([
 ["tarefa vinculada", "dg", null, "15/12/2026"],
 ["prazo próprio do acompanhamento", "dg", "2026-12-19", "19/12/2026"],
 ["etapa de outra tarefa", "outra", null, null],
] as const)("confere o prazo do diagnóstico no próximo manejo · %s", async (_, tarefaId, previstaPara, esperada) => {
 const dados = painel();
 Object.assign(dados.animais[0], { situacao: "AGUARDANDO_DIAGNOSTICO", propriedadeId: 1, ultimaTentativa: dados.tentativas.at(-1) });
 dados.animais[0].resumoAcompanhamento!.dataReferencia = "2026-11-11";
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 vi.mocked(reqV4).mockImplementation(async url => url.startsWith("/reproducao/acompanhamento?")
   ? paginaDemandas([{ ...demandaPendente, tentativaId: "t11", tarefaId, previstaPara }]) : []);
 listarProtocolosAnimal.mockResolvedValue({ itens: [{
   id: "p", animalId: "a", propriedadeId: 1, protocolo: { id: "m", nome: "IATF", versao: 1 },
   inicioEfetivo: "2026-11-01", inicioReferencia: "2026-11-01", encerradoEm: null,
   fase: { situacao: "EM_ANDAMENTO", total: 4, atendidas: 3, atual: { tarefaId: "dg", etapaId: "e",
     nome: "Diagnóstico", numero: 4, situacao: "ACOMPANHAMENTO_PENDENTE", previstaPara: "2026-12-15" } },
 }], total: 1, pagina: 1, porPagina: 10 });
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const fase = within(await screen.findByRole("region", { name: "Situação atual" }));
 await fase.findByRole("button", { name: "Ver acompanhamento" });
 await fase.findByText("Em protocolo");
 if (esperada) expect(await fase.findByLabelText(esperada)).toBeTruthy();
 else expect(fase.queryByLabelText("15/12/2026")).toBeNull();
});

it("bloqueia avaliação quando a evidência de origem foi invalidada", async () => {
 vi.mocked(obterReproducao).mockResolvedValue(painel());
 vi.mocked(reqV4).mockImplementation(url => Promise.resolve(url.startsWith("/reproducao/acompanhamento?") ? paginaDemandas([{...demandaPendente,pendencias:["EXAME_ORIGEM_INVALIDO"]}]) : []));
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={true}/>);
 await abrirConsulta("Aptidão e restrições");
 fireEvent.click(screen.getByRole("button", { name: "Retornos" }));
 const atalho = await screen.findByRole("button",{name:"Registrar avaliação"});
 expect((atalho as HTMLButtonElement).disabled).toBe(true);
 expect(screen.getAllByText("O diagnóstico de origem mudou").length).toBeGreaterThan(0);
 fireEvent.click(atalho);
 expect(screen.queryByText("Formulário preservado")).toBeNull();
});
it("reconsulta demandas e protocolos depois de salvar e exibe demanda resolvida", async () => {
 let resolvida = false;
 vi.mocked(obterReproducao).mockImplementation(async () => ({ ...painel(), avaliacoes: resolvida ? [{
   id: "exame-retorno", animalId: "a", resultado: "INCONCLUSIVO", data: "2020-10-01", status: "VALIDO", retornoEm: "2020-10-15",
 }] : [] }));
 const onMudou = vi.fn();
 vi.mocked(reqV4).mockImplementation(url => Promise.resolve(url.startsWith("/reproducao/acompanhamento?") ? paginaDemandas([{...demandaPendente,estado:resolvida?"RESOLVIDA":"PENDENTE"}]) : []));
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={true} onMudou={onMudou}/>);
 await abrirConsulta("Aptidão e restrições");
 fireEvent.click(screen.getByRole("button", { name: "Retornos" }));
 fireEvent.click(await screen.findByRole("button",{name:"Registrar avaliação"}));
 expect(screen.getByText("Formulário preservado")).toBeTruthy();
 resolvida = true;
 fireEvent.click(screen.getByRole("button",{name:"Salvar formulário"}));
 await screen.findByText("Resolvida");
 expect((await screen.findByText(/Retorno registrado para/)).textContent).toContain("15/10/2020");
 expect(screen.queryByRole("button",{name:"Registrar avaliação"})).toBeNull();
 expect(obterReproducao).toHaveBeenCalledTimes(2);
 await waitFor(() => expect(onMudou).toHaveBeenCalledTimes(1));
 expect(listarProtocolosAnimal.mock.calls).toHaveLength(2);
 fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Avaliação avulsa" }));
 fireEvent.click(await screen.findByRole("button", { name: "Salvar sem retorno" }));
 await waitFor(() => expect(onMudou).toHaveBeenCalledTimes(2));
 await screen.findByText("Resolvida");
 expect(screen.queryByText(/Retorno registrado para/)).toBeNull();
});
it("inclui tentativa no dia da situação inicial válida e ignora referências não válidas", async () => {
 const dados = painel();dados.situacoesIniciais![0].data="2020-09-10";
 dados.animais[0].resumoAcompanhamento={dataReferencia:getHojeISO(),tentativas:3,referencia:{tipo:"SITUACAO_INICIAL",data:"2020-09-10"}};
 dados.partos=[{id:"pendente",animalId:"a",data:"2020-09-11",status:"PENDENTE"}];
 dados.tentativas.push({id:"pendente-t",animalId:"a",data:"2020-09-12",tipo:"IA",status:"PENDENTE"});
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" podeLancar={false}/>);
 await screen.findByText("Tentativas no ciclo");expect(contagemTentativas()).toBe("3");
 await abrirTentativas();
 expect(screen.getByText("Situação inicial · 10/09/2020")).toBeTruthy();
});
it("adoção explícita reconsulta o pai e torna demanda avulsa e situação descobríveis", async () => {
 vi.mocked(obterReproducao).mockImplementation(async () => ({...painel()}));
 let adotou = false;
 vi.mocked(reqV4).mockImplementation(async url => {
  if (url.endsWith("/adocao/previa")) return {revisao:"r",propostas:[{acao:"CRIAR",finalidade:"DIAGNOSTICO",ocorrencia:1,previstaPara:"2020-10-01"}]};
  if (url.endsWith("/adocao")) {adotou=true;return {};}
  if (url.endsWith("/politicas")) return [{id:"regra",versao:1,vigenteDesde:"2020-01-01",parametros:{versao:1,efeito:"ALERTA",diagnostico:{diasAposTentativa:30},reconfirmacoes:[]}}];
  if (url.startsWith("/reproducao/acompanhamento?")) return paginaDemandas(adotou ? [demandaPendente] : []);
  return [];
 });
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar/>);
 await abrirConsulta("Aptidão e restrições");
 fireEvent.click(screen.getByRole("button", { name: "Retornos" }));
 fireEvent.click(await screen.findByRole("button",{name:"Planejar avaliações"}));
 await alterarControle(screen.getByLabelText("Regra para os acompanhamentos novos"),{target:{value:"regra"}});
 fireEvent.click(screen.getByRole("button",{name:"Ver prévia"}));
 await screen.findByRole("button",{name:"Confirmar criação conferida"});
 expect(document.activeElement).toBe(screen.getByRole("heading",{name:"Planejar avaliações"}));
 fireEvent.change(screen.getByLabelText("Motivo obrigatório"),{target:{value:"Acompanhamento explicitamente adotado"}});
 fireEvent.click(screen.getByRole("button",{name:"Confirmar criação conferida"}));
 expect(await screen.findByRole("heading",{name:"Avaliações e retornos"})).toBeTruthy();
 expect(screen.getByText("Pendentes")).toBeTruthy();
 expect(await screen.findByRole("button",{name:"Registrar avaliação"})).toBeTruthy();
 fecharConsulta();
 const historia = within(secao("Vida reprodutiva"));
 expect(await historia.findByText("1–7 de 14 registros")).toBeTruthy();
 const agenda = await historia.findByRole("button", { name: "Abrir retorno" });
 expect(within(agenda.closest("tr")!).getByText("Agendado")).toBeTruthy();
 fireEvent.click(agenda);
 expect(await screen.findByRole("dialog", { name: "Diagnóstico" })).toBeTruthy();
 expect(obterReproducao).toHaveBeenCalledTimes(2);
});

it("reúne os lançamentos em Mais ações e mantém ações nas consultas", async () => {
 vi.mocked(obterReproducao).mockResolvedValue(painel());
 const fechar = vi.fn();
 const {rerender} = render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar menuFicha={{acoes:null, fechar}}/>);
 const menu = within(await screen.findByRole("dialog", {name:"Mais ações"}));
 await menu.findByRole("button", {name:"Registrar tentativa"});
 expect(menu.queryByRole("button", {name:"Registrar situação inicial"})).toBeNull();
 fireEvent.click(menu.getByRole("button", {name:"Registrar tentativa"}));
 expect(fechar).toHaveBeenCalledTimes(1);
 rerender(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar/>);
 expect(screen.getByText("Formulário preservado")).toBeTruthy();
 await abrirConsulta("Aptidão e restrições");
 fireEvent.click(screen.getByRole("button", { name: "Restrições" }));
 expect(screen.getByRole("button", {name:"Registrar restrição"})).toBeTruthy();
});
it("não consulta aptidão de hoje nem acompanhamentos de animal fora do efetivo atual", async () => {
 const dados = painel(); dados.animais=[]; dados.tentativas=[]; dados.situacoesIniciais=[];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar/>);
 expect(await screen.findByText(/Consulta histórica neste sítio/)).toBeTruthy();
 expect(screen.queryByLabelText("Critérios completos")).toBeNull();
 expect(vi.mocked(reqV4).mock.calls.some(([url])=>url.startsWith("/reproducao/acompanhamento?"))).toBe(false);
 expect(within(secao("Vida reprodutiva")).getByText("Nenhum evento registrado neste período e tipo.")).toBeTruthy();
});

it("transferência conserva resumo clínico transversal sem acrescentar fatos ao histórico do sítio", async () => {
 const dados=painel();dados.tentativas=[];dados.partos=[];dados.situacoesIniciais=[];
 dados.animais[0].resumoAcompanhamento={dataReferencia:getHojeISO(),tentativas:2,referencia:{tipo:"ABORTO",data:"2020-09-10"}};
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" propriedadeId={2} podeLancar={false}/>);
 await screen.findByText("Tentativas no ciclo");expect(contagemTentativas()).toBe("2");
 expect(within(await abrirTentativas()).getByText("Aborto registrado · 10/09/2020")).toBeTruthy();
 fecharConsulta();
 expect(within(secao("Vida reprodutiva")).getByText("Nenhum evento registrado neste período e tipo.")).toBeTruthy();
 expect(screen.queryByRole("button", {name:/^Ações de /})).toBeNull();
 expect(screen.queryByText("999")).toBeNull();
 expect(vi.mocked(reqV4).mock.calls.some(([url]) => url.includes("/reproducao/participacoes"))).toBe(false);
});
it("resumo clínico ausente permanece desconhecido, sem inferir zero pelas listas filtradas", async () => {
 const dados=painel();delete dados.animais[0].resumoAcompanhamento;
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" propriedadeId={2} podeLancar={false}/>);
 await abrirTentativas();
 expect(screen.getByText("Contagem não informada")).toBeTruthy();
 expect(screen.getByText("Referência não informada")).toBeTruthy();
});

it("restaura filtros antigos de tentativas ou partos no histórico unificado", async () => {
 window.history.replaceState(null, "", "/?tentativasInicio=2020-09-10#reproducao");
 const dados = painel();
 dados.partos = [{ id: "parto", animalId: "a", propriedadeId: 1, data: "2020-09-11", desfecho: "NASCIMENTO", status: "VALIDO" }];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByRole("heading", { name: "Vida reprodutiva" });
 const historico = within(secao("Vida reprodutiva"));
 expect(historico.getAllByRole("button", { name: "Ver tentativa" })).toHaveLength(3);
 expect(historico.queryByRole("button", { name: "Ver parto" })).toBeNull();
 window.history.replaceState(null, "", "/?partosInicio=2020-09-10&partosTamanho=5#reproducao");
 fireEvent.popState(window);
 expect(historico.getByRole("button", { name: "Ver parto" })).toBeTruthy();
 expect(historico.queryByRole("button", { name: "Ver tentativa" })).toBeNull();
 expect((historico.getByLabelText("Registros por página") as HTMLSelectElement).value).toBe("5");
});

it("preserva ciclo, visualização e filtros ao abrir e fechar o modal do parto exato", async () => {
 const animalId = "a";
 const retorno = "/pecuaria/rebanho/animais/a?sitio=7&historicoCiclo=primeiro&historicoTipos=Parto&historicoBusca=Nascimento&historicoVisual=tabela&historicoTamanho=5#reproducao";
 window.history.replaceState(null, "", retorno);
 const dados = painel();
 dados.partos = [
   { id: "primeiro", animalId, propriedadeId: 7, data: "2020-08-10", desfecho: "NASCIMENTO", status: "VALIDO" },
   { id: "segundo", animalId, propriedadeId: 7, data: "2020-10-11", desfecho: "NASCIMENTO", status: "VALIDO" },
 ];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId={animalId} propriedadeId={7} podeLancar={false}/>);
 const parto = (await screen.findAllByRole("button", { name: "Ver parto" }))[1];
 fireEvent.click(within(parto.closest("tr")!).getByTitle("11/10/2020"));
 const dialogo = await screen.findByRole("dialog", { name: "Parto" });
 expect(within(dialogo).getByText("Parto segundo · sítio 7")).toBeTruthy();
 fireEvent.click(within(dialogo).getByRole("button", { name: "Fechar" }));
 expect(window.location.pathname + window.location.search + window.location.hash).toBe(retorno);
 await screen.findByRole("table", { name: "Histórico reprodutivo" });
 expect(new URLSearchParams(window.location.search).get("historicoCiclo")).toBe("primeiro");
 expect(screen.getByRole("combobox", { name: "Trocar ciclo" })).toBeTruthy();
 fireEvent.click(screen.getByRole("button", {name:"Opções do histórico"}));
 expect((screen.getByRole("searchbox", {name:"Buscar evento"}) as HTMLInputElement).value).toBe("Nascimento");
 expect(await screen.findByRole("heading", { name: "Fase atual" })).toBeTruthy();
 expect(screen.queryByRole("button", { name: "Registrar tentativa" })).toBeNull();
});
it("distingue início desconhecido sem tentativas de resumo ausente", async () => {
 const dados = painel(); dados.animais[0].resumoAcompanhamento = {dataReferencia:getHojeISO(),tentativas:0,referencia:null};
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 const {unmount} = render(<ReproducaoIndividual animalId="a" podeLancar={false}/>);
 await abrirTentativas();
 expect(screen.getByText("Início não comprovado")).toBeTruthy();
 unmount(); dados.animais[0].resumoAcompanhamento = undefined;
 render(<ReproducaoIndividual animalId="a" podeLancar={false}/>);
 await abrirTentativas();
 expect(screen.getByText("Contagem não informada")).toBeTruthy();
 expect(screen.getByText("Referência não informada")).toBeTruthy();
});

function painelGestante(previsaoParto: string | null) {
 const dados = painel();
 const gestacao = { id: "g1", status: "VALIDO", confirmadaEm: "2026-04-08", previsaoParto, tentativaId: previsaoParto ? "t0" : null };
 Object.assign(dados.animais[0], { situacao: "GESTANTE", propriedadeId: 1, gestacao });
 dados.animais[0].resumoAcompanhamento!.dataReferencia = "2026-12-12";
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 vi.mocked(reqV4).mockImplementation(async url => {
   if (url.includes("/previsao-parto?")) return { gestacao: {
     ...gestacao, tecnica: previsaoParto ? "TE" : null,
     tentativaTecnica: previsaoParto ? "TE" : null, tentativaData: previsaoParto ? "2026-03-08" : null,
     previsaoPartoOrigem: previsaoParto ? "CALCULADA" : null,
     previsaoPartoDataBase: previsaoParto ? "2026-03-08" : null,
     previsaoPartoDuracaoDias: previsaoParto ? 283 : null,
     previsaoPartoIdadeEmbriaoDias: previsaoParto ? 7 : null,
     previsaoPartoFonteIdadeEmbriao: previsaoParto ? "SITIO" : null,
     revisoes: previsaoParto ? [{ id: "r1", previsaoAnterior: "2026-12-09", previsaoNova: "2026-12-10", criadoEm: "2026-12-01", motivo: "Revisão veterinária", autor: "Ana" }] : [],
   } };
   if (url.startsWith("/reproducao/acompanhamento?")) return paginaDemandas([]);
   return [];
 });
}

it.each([
 ["2026-12-11", "Após a previsão", "1 dia"],
 ["2026-12-12", "Prazo", "Hoje"],
 ["2026-12-13", "Falta", "1 dia"],
 ["2026-12-14", "Faltam", "2 dias"],
])("mostra a previsão %s com o prazo da data de referência", async (data, titulo, valor) => {
 painelGestante(data);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const fase = within(await screen.findByRole("region", {name:"Situação atual"}));
 expect(fase.getByRole("button", { name:"Fase · Gestação" }).getAttribute("aria-current")).toBe("step");
 expect(fase.getByText(titulo)).toBeTruthy();
 expect(fase.getByText(valor)).toBeTruthy();
});

it.each([true, false])("consulta a previsão ultrapassada e sua origem em modo de leitura (lançar: %s)", async podeLancar => {
 painelGestante("2026-12-10");
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={podeLancar}/>);
 const data = await screen.findByRole("button", { name: "10/12/2026" });
 expect(screen.getByTitle("Previsão passou há 2 dias · sem parto registrado")).toBeTruthy();
 fireEvent.click(data);
 await screen.findByText("D7 · estimada pelo sítio");
 const dialogo = within(screen.getByRole("dialog"));
 expect(dialogo.getByText("08/03/2026 + 276 dias")).toBeTruthy();
 expect(dialogo.getByText("Revisão veterinária")).toBeTruthy();
 expect(dialogo.getByText("01/12/2026 · Ana")).toBeTruthy();
 expect(dialogo.queryByRole("button", { name: "Revisar previsão" })).toBeNull();
 expect(reqV4).toHaveBeenCalledWith("/reproducao/animais/a/previsao-parto?data=2026-12-12&propriedadeId=1", undefined, "GET", 1, expect.any(AbortSignal));
});

it("identifica a data de confirmação da gestação na fase atual", async () => {
 painelGestante("2026-12-12");
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const fase = within(await screen.findByRole("region", { name: "Situação atual" }));
 expect(await fase.findByText("Confirmada em 08/04/2026")).toBeTruthy();
 expect(fase.queryByText("Desde 08/04/2026")).toBeNull();
});

it.each([true, false])("mantém os desfechos juntos na gestação e respeita a permissão de lançamento (%s)", async podeLancar => {
 painelGestante("2026-12-12");
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={podeLancar}/>);
 const modal = within(await abrirConsulta("Gestação"));
 expect(modal.getByText("Hoje")).toBeTruthy();
 expect(modal.queryByRole("button", { name: "12/12/2026" })).toBeNull();
 expect(modal.getByRole("button", { name: "Detalhes da previsão" })).toBeTruthy();
 expect(!!modal.queryByRole("button", { name: "Reverter gestação" })).toBe(podeLancar);
 const perda = modal.queryByRole("button", { name: "Registrar perda" });
 const parto = modal.queryByRole("button", { name: "Registrar parto" });
 if (!podeLancar) {
   expect(perda).toBeNull();
   expect(parto).toBeNull();
   expect(modal.queryByRole("button", { name: "Editar previsão" })).toBeNull();
   return;
 }
 expect(perda).toBeTruthy();
 expect(parto).toBeTruthy();
 expect(perda?.nextElementSibling).toBe(parto);
 fireEvent.click(perda!);
 expect(await screen.findByRole("dialog", { name: "Registrar perda gestacional" })).toBeTruthy();
});

it("mostra a previsão pendente somente para consulta mesmo com permissão de lançamento", async () => {
 painelGestante(null);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar/>);
 const modal = within(await abrirConsulta("Gestação"));
 expect(modal.getByText("A definir")).toBeTruthy();
 expect(modal.getByText("Tentativa vinculada").nextElementSibling?.textContent).toBe("Não informada");
 expect(modal.queryByRole("button", { name: "Detalhes da previsão" })).toBeNull();
 expect(screen.queryByRole("button", { name: "Informar previsão" })).toBeNull();
});

it("mostra a data observada, a origem e o desvio da previsão vigente à época do parto", async () => {
 const dados = painel();
 dados.partos = [{
   id: "parto-1", animalId: "a", data: "2020-10-08", desfecho: "NASCIMENTO", status: "VALIDO",
   gestacaoId: "g1", tentativaConfirmadaId: "t0", previsaoPartoNaData: "2020-10-09",
 }];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByRole("heading", { name: "Vida reprodutiva" });
 const historico = within(secao("Vida reprodutiva"));
 expect(historico.getByTitle("08/10/2020").getAttribute("datetime")).toBe("2020-10-08");
 expect(historico.getByText("Transferência de embrião")).toBeTruthy();
 expect(historico.getByText(/Previsão 09\/10\/2020 · 1 dia antes/)).toBeTruthy();
});


it("abre consultas por botões focáveis e retorna ao atalho pelo teclado", async () => {
 vi.mocked(obterReproducao).mockResolvedValue(painel());
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 for (const nome of ["Aptidão e restrições", "Partos e crias", "Intervalos", "Custos diretos"]) {
   const modal = await abrirConsulta(nome);
   if (nome === "Intervalos") expect(within(modal).getByText("Liberação até primeira tentativa")).toBeTruthy();
   if (nome === "Custos diretos") expect(within(modal).getByText("Custos REPRODUCAO")).toBeTruthy();
   fireEvent.keyDown(modal, {key:"Escape", code:"Escape"});
   await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", {name:nome})));
 }
});


it("abre o relato de parto no mesmo padrão de diálogo da cronologia", async () => {
 const dados = painel();
 dados.tentativas = [];
 const relato: PartoDeclarado = {
   id: "parto-declarado", propriedadeId: 1, versao: 1, fonteData: "RELATO",
   referencia: "2020-09-08", saldoAnterior: "INCLUIDO", nascimentoEstimado: false,
   criadoEm: "2020-10-01", observacao: "Relato registrado na ficha", crias: [],
 };
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 vi.mocked(reqV4).mockImplementation(async url => url === "/reproducao/maternidade/a" ? [relato] : paginaDemandas([]));
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const abrir = await screen.findByRole("button", { name: "Ver relato" });
 fireEvent.click(within(abrir.closest("tr")!).getByTitle("08/09/2020"));
 const dialogo = within(await screen.findByRole("dialog", { name: "Parto declarado" }));
 expect(dialogo.getByText("Incluído no saldo anterior")).toBeTruthy();
 expect(dialogo.getByRole("region", { name: "Dados do registro" })).toBeTruthy();
 expect(dialogo.getByText("Relato registrado na ficha")).toBeTruthy();
 fireEvent.click(dialogo.getByRole("button", { name: "Fechar" }));
 expect(screen.queryByRole("dialog", { name: "Parto declarado" })).toBeNull();
});

function consultarVinculos(dialogo: HTMLElement) {
 expect(within(dialogo).getByRole("region", { name: "Eventos relacionados" })).toBeTruthy();
 return within(dialogo);
}

it("atravessa exame, gestação confirmada e perda pelo vínculo mesmo fora do filtro, retomando foco e painel", async () => {
 detalhesReais.ativo = true;
 window.history.replaceState(null, "", "/?historicoCiclo=anterior&historicoTipos=Avalia%C3%A7%C3%A3o&historicoVisual=tabela#reproducao");
 const dados = painel();
 dados.avaliacoes = [{ id: "dg", propriedadeId: 1, animalId: "a", data: "2020-10-10", status: "VALIDO",
   resultado: "POSITIVO", gestacaoId: "g", gestacaoCriada: true, tentativaId: "t0",
   exame: { id: "exame-criador", finalidades: ["DIAGNOSTICO"], finalidadePrincipal: "DIAGNOSTICO",
     realizacao: "REALIZADO", responsavel: null, formatoSnapshot: {}, resultados: [] },
 }];
 dados.gestacoes = [{ id: "g", propriedadeId: 1, animalId: "a", status: "VALIDO", tentativaId: "t0",
   confirmadaEm: "2020-10-10", encerradaEm: "2020-11-10", tipoEncerramento: "PERDA" }];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 let liberarProtocolos!: (resposta: { itens: []; total: number; porPagina: number; pagina: number }) => void;
 listarProtocolosAnimal.mockImplementationOnce(() => new Promise(r => { liberarProtocolos = r; }));
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const linha = await screen.findByRole("button", { name: "Ver avaliação" });
 fireEvent.click(linha);
 const exame = await screen.findByRole("dialog", { name: "Diagnóstico de gestação" });
 await waitFor(() => expect(document.activeElement).toBe(within(exame).getByRole("heading", { name: "Diagnóstico de gestação" })));
 fireEvent.click(consultarVinculos(exame).getByRole("button", { name: /Confirmada por este exame/ }));
 const gestacao = await screen.findByRole("dialog", { name: "Gestação confirmada" });
 const paraPerda = consultarVinculos(gestacao).getByRole("button", { name: /Encerramento da gestação.*Perda gestacional/ });
 fireEvent.click(paraPerda);
 const perda = await screen.findByRole("dialog", { name: "Perda gestacional" });
 expect(new URLSearchParams(window.location.search).get("fatoId")).toBe("gestacao:encerramento:g");
 await act(async () => liberarProtocolos({ itens: [], total: 0, porPagina: 10, pagina: 1 }));
 expect(screen.getByRole("dialog", { name: "Perda gestacional" })).toBe(perda);
 fireEvent.click(within(perda).getByRole("button", { name: "Voltar" }));
 const gestacaoRestaurada = await screen.findByRole("dialog", { name: "Gestação confirmada" });
 expect(within(gestacaoRestaurada).getByRole("region", { name: "Eventos relacionados" })).toBeTruthy();
 await waitFor(() => expect(document.activeElement).toBe(within(gestacaoRestaurada).getByRole("button", { name: /Encerramento da gestação/ })));
 fireEvent.keyDown(gestacaoRestaurada, { key: "Escape", code: "Escape" });
 await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
 await waitFor(() => expect(document.activeElement).toBe(linha));
 expect(window.location.search).toBe("?historicoCiclo=anterior&historicoTipos=Avalia%C3%A7%C3%A3o&historicoVisual=tabela");

 window.history.replaceState(null, "", "/?fatoId=gestacao%3Aencerramento%3Ag#reproducao");
 fireEvent(window, new PopStateEvent("popstate"));
 const perdaViaUrl = await screen.findByRole("dialog", { name: "Perda gestacional" });
 expect(within(perdaViaUrl).queryByRole("button", { name: "Voltar" })).toBeNull();
 fireEvent.click(within(perdaViaUrl).getByRole("button", { name: "Fechar" }));
 expect(new URLSearchParams(window.location.search).has("fatoId")).toBe(false);
});

it("abre demanda resolvida fora da primeira página e encontra o exame pelo ID da resolução", async () => {
 detalhesReais.ativo = true;
 window.history.replaceState(null, "", "/?demandaId=demanda-antiga#reproducao");
 const dados = painel();
 dados.avaliacoes = [{
   id: "resultado", animalId: "a", propriedadeId: 1, data: "2020-11-20", status: "VALIDO", resultado: "NEGATIVO", tentativaId: "t0",
   exame: { id: "exame-real", finalidades: ["DIAGNOSTICO"], finalidadePrincipal: "DIAGNOSTICO",
     realizacao: "REALIZADO", responsavel: null, formatoSnapshot: {}, resultados: [] },
 }];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 vi.mocked(reqV4).mockImplementation(async url => {
   if (!url.startsWith("/reproducao/acompanhamento?")) return [];
   const pagina = Number(new URL(url, window.location.origin).searchParams.get("pagina"));
   const itens: DemandaAcompanhamento[] = pagina === 1
     ? Array.from({ length: 10 }, (_, i) => ({ ...demandaPendente, id: `sem-vinculo-${i}`, tentativaId: null }))
     : [{ ...demandaPendente, id: "demanda-antiga", animalId: "a", propriedadeOrigemId: 1,
       estado: "RESOLVIDA", resolucaoSnapshot: { exameId: "exame-real" } }];
   return { ...paginaDemandas(itens), pagina, total: 11 };
 });
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const retorno = await screen.findByRole("dialog");
 expect(within(retorno).getByRole("heading", { name: /Diagnóstico/ })).toBeTruthy();
 fireEvent.click(consultarVinculos(retorno).getByRole("button", { name: /Exame que resolveu o retorno/ }));
 const exame = await screen.findByRole("dialog", { name: "Diagnóstico de gestação" });
 expect(within(exame).getByText(/Resultado negativo/)).toBeTruthy();
 expect(new URLSearchParams(window.location.search).get("fatoId")).toBe("Avaliação:resultado");
 expect(new URLSearchParams(window.location.search).has("demandaId")).toBe(false);
});

it.each(["Escape", "Fechar"])("fecha só o detalhe da cria e devolve o foco à origem ao usar %s", async acao => {
 const dados = painel();
 dados.tentativas = [];
 const relato: PartoDeclarado = {
   id: "maternidade", propriedadeId: 1, versao: 1, fonteData: "NASCIMENTO_CRIAS", nascimentoEstimado: false,
   criadoEm: "2020-10-01", referencia: "2020-09-08", saldoAnterior: "INCLUIDO",
   crias: [{ animalId: "cria", cria: { id: "cria", brinco: "R-421", nome: "Luz", sexo: "F",
     dataNascimento: "2020-09-08", nascimentoEstimado: false } }],
 };
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 vi.mocked(reqV4).mockImplementation(async url => url === "/reproducao/maternidade/a" ? [relato] : paginaDemandas([]));
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const linha = await screen.findByRole("button", { name: "Ver relato" });
 screen.getByRole("region", { name: "Registros do ciclo" }).focus();
 fireEvent.click(within(linha.closest("tr")!).getByTitle("08/09/2020"));
 const maternidade = await screen.findByRole("dialog", { name: "Maternidade informada" });
 const cria = consultarVinculos(maternidade).getByRole("button", { name: /Cria da declaração.*R-421/ });
 cria.focus();
 fireEvent.click(cria);
 const dialogo = await screen.findByRole("dialog", { name: /Cria.*R-421/ });
 if (acao === "Escape") fireEvent.keyDown(dialogo, { key: "Escape", code: "Escape" });
 else fireEvent.click(within(dialogo).getByRole("button", { name: acao }));
 await waitFor(() => expect(screen.queryByRole("dialog", { name: /Cria.*R-421/ })).toBeNull());
 const origem = await screen.findByRole("dialog", { name: "Maternidade informada" });
 await waitFor(() => expect(document.activeElement).toBe(cria));
 fireEvent.click(within(origem).getByRole("button", { name: "Fechar" }));
 await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
 await waitFor(() => expect(document.activeElement).toBe(linha));
});

it("consulta vínculos na localização histórica da matriz e não oferece lançamento no sítio anterior", async () => {
 window.history.replaceState(null, "", "/?demandaId=d#reproducao");
 const dados = painel();
 dados.animais = [];
 dados.tentativas = [{ id: "t0", animalId: "a", propriedadeId: 7, data: "2020-09-12", tipo: "IA", status: "VALIDO" }];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 vi.mocked(reqV4).mockImplementation(async url => url.startsWith("/reproducao/acompanhamento?")
   ? paginaDemandas([{ ...demandaPendente, animalId: "a", propriedadeOrigemId: 2 }]) : []);
 render(<ReproducaoIndividual animalId="a" identificacaoAnimal="M-214 · Amora" propriedadeId={7} podeLancar/>);
 await waitFor(() => expect(reqV4).toHaveBeenCalledWith(
   expect.stringMatching(/acompanhamento.*data=2020-09-12/), undefined, "GET", 7));
 const retorno = await screen.findByRole("dialog", { name: "Diagnóstico" }, { timeout: 5000 });
 expect(within(retorno).getByText("M-214 · Amora")).toBeTruthy();
 expect(within(retorno).queryByRole("button", { name: "Registrar avaliação" })).toBeNull();
 expect(consultarVinculos(retorno).getByRole("button", { name: /Tentativa de origem/ })).toBeTruthy();
});

it.each([
 ["agendado", "t11", true, [demandaPendente], true],
 ["antigo", "t3", true, [demandaPendente], false],
 ["sem permissão", "t11", false, [demandaPendente], false],
 ["ambíguo", "t11", true, [demandaPendente, { ...demandaPendente, id: "outro" }], false],
 ["origem inválida", "t11", true, [{ ...demandaPendente, pendencias: ["EXAME_ORIGEM_INVALIDO"] }], false],
] as const)("abre diagnóstico pelo histórico somente com vínculo seguro (%s)", async (_, id, podeLancar, retornos, permitir) => {
 detalhesReais.ativo = true;
 const dados = painel();
 dados.animais[0].situacao = "AGUARDANDO_DIAGNOSTICO";
 dados.animais[0].ultimaTentativa = dados.tentativas.at(-1);
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 vi.mocked(reqV4).mockImplementation(async url => url.startsWith("/reproducao/acompanhamento?")
   ? paginaDemandas(retornos.map(r => ({ ...r, tentativaId: "t11" }))) : []);
 window.history.replaceState(null,"","/?fatoId=Tentativa%3A" + id);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={podeLancar}/>);
 const detalhe = within(await screen.findByRole("dialog"));
 const registrar = { name: "Registrar diagnóstico" };
 if (!permitir) {
   expect(detalhe.queryByRole("button", registrar)).toBeNull();
   return;
 }
 fireEvent.click(await detalhe.findByRole("button", registrar));
 expect(await screen.findByText("Formulário preservado")).toBeTruthy();
 expect(screen.getByText(demandaPendente.id)).toBeTruthy();
});

it("não abre a previsão do parto pela data de um retorno avulso da gestante", async () => {
 painelGestante("2027-08-24");
 vi.mocked(reqV4).mockImplementation(async url => url.startsWith("/reproducao/acompanhamento?") ? {
   ...paginaDemandas([]),
   retornosAvulsos: [{ avaliacaoId: "dg", finalidade: "DIAGNOSTICO", previstaPara: "2026-12-11", dataReferencia: "2026-11-12" }],
 } : []);
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 const fase = within(await screen.findByRole("region", { name: "Situação atual" }));
 await fase.findByRole("button", { name: "Ver retornos" });
 expect(fase.getByText("Retorno de diagnóstico")).toBeTruthy();
 expect(fase.queryByRole("button", { name: "11/12/2026" })).toBeNull();
 expect(fase.getByText("Em atraso")).toBeTruthy();
 expect(fase.queryByText("Após a previsão")).toBeNull();
});


it("organiza as ações de Partos e crias no rodapé e conserva a identificação da matriz", async () => {
 const dados = painel();
 dados.partos = [{ id: "parto", animalId: "a", data: "2020-09-08", tipo: "NORMAL", status: "VALIDO",
   crias: [{ viva: true, sexo: "F", animalId: "cria", brinco: "R-214" }] }];
 vi.mocked(obterReproducao).mockResolvedValue(dados);
 render(<ReproducaoIndividual animalId="a" identificacaoAnimal="M-880 · Amora" propriedadeId={1} podeLancar/>);
 const dialogo = await abrirConsulta("Partos e crias");
 expect(within(dialogo).getByText("M-880 · Amora")).toBeTruthy();
 expect(within(dialogo).getByRole("button", { name: /Ver parto e cuidados.*R-214/ })).toBeTruthy();
 for (const name of ["Informar parto anterior", "Registrar parto avulso"]) {
   expect(within(dialogo).getByRole("button", { name }).closest('[data-slot="dialog-footer"]')).toBeTruthy();
 }
});

it("conserva a consulta sem gestação e oferece as tentativas no rodapé", async () => {
 vi.mocked(obterReproducao).mockResolvedValue(painel());
 render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar={false}/>);
 fireEvent.click(await screen.findByRole("button", { name: "Fase · Gestação" }));
 const gestacao = await screen.findByRole("dialog", { name: "Gestação" });
 expect(within(gestacao).getByText("Sem gestação em andamento neste histórico")).toBeTruthy();
 const ir = within(gestacao).getByRole("button", { name: "Consultar tentativas e diagnósticos" });
 expect(ir.closest('[data-slot="dialog-footer"]')).toBeTruthy();
 fireEvent.click(ir);
 const tentativas = await screen.findByRole("dialog", { name: "Tentativas no ciclo" });
 expect(within(tentativas).queryByRole("button", { name: "Registrar tentativa" })).toBeNull();
});

it("retira o ciclo anterior se falhar a atualização da mesma matriz e permite consultar novamente", async () => {
 vi.mocked(obterReproducao).mockResolvedValueOnce(painel())
   .mockRejectedValueOnce(new Error("Falha na atualização do ciclo")).mockResolvedValueOnce(painel());
 const { rerender } = render(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar/>);
 await screen.findByText("Tentativas no ciclo");
 rerender(<ReproducaoIndividual animalId="a" propriedadeId={1} podeLancar recarregarToken={1}/>);
 await screen.findByText("Falha na atualização do ciclo");
 expect(screen.queryByText("Tentativas no ciclo")).toBeNull();
 fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
 await screen.findByText("Tentativas no ciclo");
});

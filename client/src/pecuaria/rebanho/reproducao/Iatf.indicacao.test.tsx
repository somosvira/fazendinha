import { reqProtocolo } from "../protocolos/api";
// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Iatf } from "./Iatf";
import { reqV4, type AnimalReprodutivo } from "./api";
import { setPropriedadeAtiva } from "../../../propriedadeScope";
import { esperarOpcoes, mudarCampo } from "@/lib/controles.fixture";

vi.mock("./api", () => ({ reqV4: vi.fn() }));
vi.mock("../protocolos/api", async original => ({ ...await original<typeof import("../protocolos/api")>(), reqProtocolo: vi.fn().mockImplementation(async (path: string) => path.startsWith("/versoes") ? { itens: [{ id: "protocolo", nome: "Protocolo publicado", versao: 2 }], total: 1, pagina: 1, porPagina: 10 } : { itens: [], total: 0, pagina: 1, porPagina: 10 }) }));
vi.mock("../../../estoque/api", () => ({ listarProdutos: vi.fn().mockResolvedValue([]) }));
vi.mock("../api", () => ({ listarMaterialGenetico: vi.fn().mockResolvedValue([]) }));

vi.mock("../protocolos/useAcoesInicioProtocolo",()=>({useAcoesInicioProtocolo:()=>({etapas:[],erro:null,recarregar:vi.fn()})}));
const animal = (i: number): AnimalReprodutivo => ({
  animalId: `a${i}`, brinco: String(100 + i), nome: null, situacao: "VAZIA",
  partos: 0, tentativasCiclo: 0, gestacao: null, restricoes: [],
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reqProtocolo).mockImplementation(async (path, _sitio, body) => path === "/programacoes/previa" ? { protocolo:{nome:"Protocolo publicado",versao:2}, itens:[{id:"e1",nome:"Aplicação",previstaPara:"2026-10-18T00:00:00Z",precisaoTemporal:"DIA"}],total:1,pagina:1,porPagina:10,participantes:(body as {animaisIds:string[]}).animaisIds.map(id=>({id,brinco:id,nome:null})),avisos:["Conferência sem gravação"] } : path.startsWith("/versoes") ? {itens:[{id:"protocolo",nome:"Protocolo publicado",versao:2}],total:1,pagina:1,porPagina:10} : {itens:[],total:0,pagina:1,porPagina:10});
  window.history.replaceState(null, "", "/pecuaria/visitas/v");
  setPropriedadeAtiva(99);
  vi.mocked(reqV4).mockImplementation(async (path, body) => path.includes("/protocolos")
    ? [{ id: "protocolo", nome: "Protocolo publicado", versao: 2, publicado: true, ativo: true, etapas: [] }]
    : body ? {} : []);
});
afterEach(() => { cleanup(); setPropriedadeAtiva(null); });

it("abre programação com indicados, permite editar a seleção e grava no sítio explícito", async () => {
  render(<Iatf animais={[animal(0), animal(1)]} animaisIndicadosInicialmente={["a0", "a1"]}
    propriedadeId={7} podeLancar />);
  await screen.findByRole("dialog", { name: "Programar protocolo" });
  expect(screen.getByRole("checkbox", { name: "100" })).toHaveProperty("checked", true);
  expect(screen.getByRole("checkbox", { name: "101" })).toHaveProperty("checked", true);
  expect(vi.mocked(reqV4).mock.calls.every(([, body]) => !body)).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "101" }));
  mudarCampo(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Turma após visita" } });
  await esperarOpcoes(() => screen.getByRole("combobox", { name: "Versão publicada" }), o => o.some(i => i.texto === "Protocolo publicado · v2"));
  mudarCampo(screen.getByRole("combobox", { name: "Versão publicada" }), { target: { value: "protocolo" } });
  mudarCampo(screen.getByLabelText("Início previsto"), { target: { value: "2026-10-18" } });
  fireEvent.click(screen.getByRole("button", { name: "Conferir calendário" }));
  await screen.findByRole("button", {name:"Confirmar programação"});
  expect(vi.mocked(reqV4).mock.calls.filter(([,body]) => body)).toHaveLength(0);
  expect(reqProtocolo).toHaveBeenCalledWith("/programacoes/previa",7,expect.objectContaining({animaisIds:["a0"],protocoloId:"protocolo"}));
  fireEvent.click(screen.getByRole("button", {name:"Confirmar programação"}));
  await waitFor(() => expect(reqV4).toHaveBeenCalledWith("/reproducao/programacoes", expect.objectContaining({
    propriedadeId: 7, nome: "Turma após visita", protocoloId: "protocolo", inicioPrevisto: "2026-10-18",
    animais: [{ animalId: "a0" }],
  }), "POST", 7));
  expect(reqProtocolo).toHaveBeenCalledWith("/programacoes?tipo=REPRODUTIVO&pagina=1&porPagina=10", 7);
  expect(vi.mocked(reqV4).mock.calls.filter(([, body]) => body)).toHaveLength(1);
});

it("preserva todos os 101 indicados na programação", async () => {
  const animais = Array.from({ length: 101 }, (_, i) => animal(i));
  render(<Iatf animais={animais} animaisIndicadosInicialmente={animais.map(a => a.animalId)} propriedadeId={7} podeLancar />);
  await screen.findByRole("dialog", { name: "Programar protocolo" });
  expect(screen.getByText("Participantes: 101")).toBeTruthy();
  expect(screen.getAllByRole("checkbox").length).toBeLessThanOrEqual(11);
  mudarCampo(screen.getByLabelText("Buscar animais disponíveis"), { target: { value: "200" } });
  expect(screen.getByRole("checkbox", { name: "200" })).toHaveProperty("checked", true);
  expect(vi.mocked(reqV4).mock.calls.every(([, body]) => !body)).toBe(true);
});

it("consome indicação da URL e não reabre os animais ao mudar de sítio", async () => {
 window.history.replaceState(null,"","/pecuaria/reproducao?rotina=programacoes&sitio=7&acao=prepararIatf&animalIndicado=a1&retorno=%2Fpecuaria%2Freproducao");
 const view=render(<Iatf animais={[animal(0),animal(1)]} propriedadeId={7} podeLancar/>);
 await screen.findByRole("dialog",{name:"Programar protocolo"});
 expect(screen.getByRole("checkbox",{name:"101"})).toHaveProperty("checked",true);
 expect(screen.getByRole("checkbox",{name:"100"})).toHaveProperty("checked",false);
 expect(window.location.search).not.toContain("animalIndicado");
 expect(window.location.search).toContain("retorno=");
 view.rerender(<Iatf animais={[animal(0)]} propriedadeId={8} podeLancar/>);
 await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
});

it("aceita uma segunda preparação pós-DG na mesma montagem sem reaproveitar o pedido anterior",async()=>{
 const url=(pedido:string,id:string)=>`/pecuaria/reproducao?rotina=programacoes&sitio=7&acao=prepararIatf&pedidoPreparacao=${pedido}&animalIndicado=${id}`;
 window.history.replaceState(null,"",url("primeiro","a0"));
 const view=render(<Iatf animais={[animal(0),animal(1)]} propriedadeId={7} podeLancar/>);
 await screen.findByRole("dialog",{name:"Programar protocolo"});
 fireEvent.click(screen.getByRole("button",{name:"Fechar"}));
 window.history.replaceState(null,"",url("segundo","a1"));
 view.rerender(<Iatf animais={[animal(0),animal(1)]} propriedadeId={7} podeLancar/>);
 await screen.findByRole("dialog",{name:"Programar protocolo"});
 expect(screen.getByRole("checkbox",{name:"101"})).toHaveProperty("checked",true);
 expect(screen.getByRole("checkbox",{name:"100"})).toHaveProperty("checked",false);
 expect(window.location.search).not.toContain("pedidoPreparacao");
});

it("preserva o rascunho se a API devolver calendário sem identificação do modelo",async()=>{
 const respostaNormal=vi.mocked(reqProtocolo).getMockImplementation()!;
 vi.mocked(reqProtocolo).mockImplementation(async (...args)=>args[0]==="/programacoes/previa" ? {itens:[],participantes:[],avisos:[],total:0,pagina:1,porPagina:10} : respostaNormal(...args));
 render(<Iatf animais={[animal(0)]} animaisIndicadosInicialmente={["a0"]} propriedadeId={7} podeLancar/>);
 await screen.findByRole("dialog",{name:"Programar protocolo"});
 mudarCampo(screen.getByRole("textbox",{name:"Nome"}),{target:{value:"Grupo preservado"}});
 await esperarOpcoes(() => screen.getByRole("combobox", { name: "Versão publicada" }), o => o.some(i => i.texto === "Protocolo publicado · v2"));
 mudarCampo(screen.getByRole("combobox",{name:"Versão publicada"}),{target:{value:"protocolo"}});
 mudarCampo(screen.getByLabelText("Início previsto"),{target:{value:"2026-10-18"}});
 fireEvent.click(screen.getByRole("button",{name:"Conferir calendário"}));
 await screen.findAllByText(/A conferência retornou dados incompletos/);
 expect(screen.getByRole("textbox",{name:"Nome"})).toHaveProperty("value","Grupo preservado");
 expect(screen.getByRole("checkbox",{name:"100"})).toHaveProperty("checked",true);
 expect(screen.queryByRole("button",{name:"Confirmar programação"})).toBeNull();
 expect(vi.mocked(reqV4).mock.calls.filter(([,body])=>body)).toHaveLength(0);
 vi.mocked(reqProtocolo).mockImplementation(respostaNormal);
 fireEvent.click(screen.getByRole("button",{name:"Conferir calendário"}));
 await screen.findByRole("button",{name:"Confirmar programação"});
});

it("mostra e foca somente o primeiro campo pendente da identificação", async () => {
 render(<Iatf paginaProgramacao solicitarProgramacao propriedadeId={7} podeLancar />);
 const avancar = await screen.findByRole("button", { name: "Ir para animais" });
 expect(screen.getByText("0 animais")).toBeTruthy();
 const nome = screen.getByRole("textbox", { name: "Nome" });
 const modelo = screen.getByRole("button", { name: "Modelo do protocolo" });
 const inicio = screen.getByRole("textbox", { name: "Início previsto" });

 fireEvent.click(avancar);
 expect(screen.getByRole("alert").textContent).toBe("Informe o nome da programação.");
 expect(nome.getAttribute("aria-invalid")).toBe("true");
 expect(document.activeElement).toBe(nome);

 mudarCampo(nome, { target: { value: "Grupo de teste" } });
 expect(screen.queryByRole("alert")).toBeNull();
 fireEvent.click(avancar);
 expect(screen.getByRole("alert").textContent).toBe("Selecione um modelo publicado.");
 expect(document.activeElement).toBe(modelo);

 fireEvent.click(modelo);
 fireEvent.click(await screen.findByRole("button", { name: "Protocolo publicado · versão 2" }));
 fireEvent.click(avancar);
 const erroData = screen.getByRole("alert");
 expect(erroData.textContent).toBe("Informe a data de início prevista.");
 expect(inicio.getAttribute("aria-describedby")).toBe(erroData.id);
 expect(document.activeElement).toBe(inicio);
});

it("página dedicada confere o calendário antes da única gravação", async () => {
 const voltar = vi.fn();
 const abrir = vi.fn();
 const previaNormal = vi.mocked(reqProtocolo).getMockImplementation()!;
 vi.mocked(reqProtocolo).mockImplementation(async (...args) => {
   const resposta = await previaNormal(...args);
   return args[0] === "/programacoes/previa" ? {
     ...(resposta as object), avisosAptidao: [{ animalId: "a0", mensagem: "DEV-001: Aguarda exame", descricao: "Aguarda exame", motivos: ["EXAME_APTIDAO_NECESSARIO"] }],
     consumoPrevisto: { itens: [{ produtoId: "p1", produto: "Produto previsto", unidade: "ML", quantidade: "4", saldo: "10", falta: "0" }], pendentes: [] },
   } : resposta;
 });
 const normal = vi.mocked(reqV4).getMockImplementation()!;
 vi.mocked(reqV4).mockImplementation(async (...args) => args[0] === "/reproducao/programacoes" && args[1] ? {id:"grupo-criado"} : args[0].includes("/visitas/selecoes/opcoes") ? { lotes: [], categorias: [], racas: [], protocolos: [], tiposExame: [] } : args[0] === "/visitas/selecoes/previa" ? { animais: [], total: 0 } : normal(...args));
 render(<Iatf paginaProgramacao solicitarProgramacao onCancelarProgramacao={voltar} onAbrirProgramacao={abrir} animais={[animal(0), animal(1)]} animaisIndicadosInicialmente={["a0", "a1"]} propriedadeId={7} podeLancar/>);
 await screen.findByRole("heading", { name: "Programar protocolo" });
 expect(screen.queryByRole("dialog", { name: "Programar protocolo" })).toBeNull();
 mudarCampo(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Grupo da página" } });
 fireEvent.click(screen.getByRole("button", { name: "Modelo do protocolo" }));
 fireEvent.click(await screen.findByRole("button", { name: "Protocolo publicado · versão 2" }));
 expect(screen.getByText("Protocolo publicado · v2")).toBeTruthy();
 await waitFor(() => expect(reqV4).toHaveBeenCalledWith("/reproducao/acompanhamento/politicas", undefined, "GET", 7));
 mudarCampo(screen.getByLabelText("Início previsto"), { target: { value: "2026-10-18" } });
 fireEvent.click(screen.getByRole("button", { name: "Ir para animais" }));
 await screen.findByRole("region", { name: "Seleção de participantes" });
 fireEvent.click(screen.getByRole("button", { name: "Conferir insumos" }));
 fireEvent.click(await screen.findByRole("button", { name: "Ir para conferência" }));
 await screen.findByRole("switch", { name: "Estou ciente do aviso para 1 animal." });
 const conferencia = within(screen.getByRole("region", { name: "Conferência do início coletivo" }));
 expect(conferencia.getAllByRole("heading", { level: 3 }).map(titulo => titulo.textContent?.trim())).toEqual([
   "Avisos do grupo", "Calendário previsto", "Participantes", "Consumo previsto",
 ]);
 expect(document.activeElement?.classList.contains("programacao-conteudo")).toBe(true);
 fireEvent.keyDown(document.activeElement!, { key: " ", code: "Space" });
 expect(vi.mocked(reqV4).mock.calls.filter(([path]) => path === "/reproducao/programacoes")).toHaveLength(0);
 fireEvent.click(screen.getByRole("switch", { name: "Estou ciente do aviso para 1 animal." }));
 await screen.findByRole("button", { name: "Confirmar programação" });
 expect(vi.mocked(reqV4).mock.calls.filter(([path]) => path === "/reproducao/programacoes")).toHaveLength(0);
 const etapas = within(screen.getByRole("navigation", { name: "Etapas da programação" }));
 fireEvent.click(etapas.getByRole("button", { name: "Protocolo" }));
 expect(screen.getByRole("textbox", { name: "Nome" })).toHaveProperty("value", "Grupo da página");
 expect(screen.getByText("Protocolo publicado · v2")).toBeTruthy();
 expect(voltar).not.toHaveBeenCalled();
 fireEvent.click(etapas.getByRole("button", { name: "Conferência" }));
 expect(await screen.findByRole("switch", { name: "Estou ciente do aviso para 1 animal." })).toHaveProperty("checked", true);
 expect(vi.mocked(reqProtocolo).mock.calls.filter(([path]) => path === "/programacoes/previa")).toHaveLength(1);
 const retirarSegundoAnimal = async () => {
   fireEvent.click(etapas.getByRole("button", { name: "Animais" }));
   fireEvent.click(screen.getByRole("checkbox", { name: "Marcar 101" }));
   const abrirRetirada = screen.getByRole("button", { name: /Retirar marcados/ });
   expect(abrirRetirada.getAttribute("data-variant")).toBe("destructive");
   fireEvent.click(abrirRetirada);
   const retirada = within(await screen.findByRole("dialog", { name: "Retirar animais do grupo?" }));
   const tabela = within(retirada.getByRole("table", { name: "Participantes" }));
   expect(tabela.getByRole("cell", { name: "101" })).toBeTruthy();
   expect(tabela.queryByRole("cell", { name: "100" })).toBeNull();
   const confirmarRetirada = retirada.getByRole("button", { name: "Retirar" });
   expect(confirmarRetirada.getAttribute("data-variant")).toBe("destructive");
   fireEvent.click(confirmarRetirada);
 };
 await retirarSegundoAnimal();
 expect(etapas.getByRole("button", { name: "Insumos" })).toHaveProperty("disabled", true);
 expect(etapas.getByRole("button", { name: "Conferência" })).toHaveProperty("disabled", true);
 fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
 fireEvent.click(screen.getByRole("button", { name: "Conferir insumos" }));
 await screen.findByRole("button", { name: "Ir para conferência" });
 expect(vi.mocked(reqProtocolo).mock.calls.filter(([path]) => path === "/programacoes/previa").map(([, , body]) => body)).toMatchObject([
   { animaisIds: ["a0", "a1"] },
   { animaisIds: ["a0", "a1"] },
 ]);
 await retirarSegundoAnimal();
 fireEvent.click(screen.getByRole("button", { name: "Conferir insumos" }));
 fireEvent.click(await screen.findByRole("button", { name: "Ir para conferência" }));
 const cienciaAposRetirada = await screen.findByRole("switch", { name: "Estou ciente do aviso para 1 animal." });
 expect(cienciaAposRetirada).toHaveProperty("checked", false);
 expect(screen.getByRole("button", { name: "Confirmar programação" })).toHaveProperty("disabled", true);
 expect(vi.mocked(reqProtocolo).mock.calls.filter(([path]) => path === "/programacoes/previa").map(([, , body]) => body)).toMatchObject([
   { animaisIds: ["a0", "a1"] },
   { animaisIds: ["a0", "a1"] },
   { animaisIds: ["a0"] },
 ]);
 fireEvent.click(cienciaAposRetirada);
 await screen.findByRole("button", { name: "Confirmar programação" });
 fireEvent.submit(document.getElementById("novo-iatf")!);
 expect(vi.mocked(reqV4).mock.calls.filter(([path]) => path === "/reproducao/programacoes")).toHaveLength(0);
 fireEvent.click(screen.getByRole("button", { name: "Confirmar programação" }));
 await waitFor(() => expect(reqV4).toHaveBeenCalledWith("/reproducao/programacoes", expect.objectContaining({ propriedadeId: 7, nome: "Grupo da página", cienciaMotivosAptidao: [{ animalId: "a0", motivos: ["EXAME_APTIDAO_NECESSARIO"], descricao: "Aguarda exame" }], protocoloId: "protocolo", animais: [{animalId: "a0"}] }), "POST", 7));
 expect(abrir).toHaveBeenCalledWith("grupo-criado");
 expect(voltar).not.toHaveBeenCalled();
});

it("relança a prévia ao editar a identificação e bloqueia novas transições até receber a resposta", async () => {
 const normal = vi.mocked(reqProtocolo).getMockImplementation()!;
 let liberarPrevia: (() => void) | undefined;
 let revalidar = false;
 let descricaoAviso = "Aguarda exame";
 vi.mocked(reqProtocolo).mockImplementation(async (...args) => {
   const resposta = await normal(...args);
   if (args[0] !== "/programacoes/previa") return resposta;
   const motivos = ["EXAME_APTIDAO_NECESSARIO", "EXAME_ANULADO_REAVALIAR"];
   if (revalidar) await new Promise<void>(liberar => { liberarPrevia = liberar; });
   return {
     ...(resposta as object),
     avisosAptidao: [{
       animalId: "a0",
       mensagem: `${revalidar ? "Animal 100" : "100"}: ${descricaoAviso}`,
       descricao: descricaoAviso,
       motivos: revalidar ? motivos.reverse() : motivos,
     }],
   };
 });
 render(<Iatf paginaProgramacao solicitarProgramacao animais={[animal(0)]} animaisIndicadosInicialmente={["a0"]} propriedadeId={7} podeLancar/>);
 const etapas = within(await screen.findByRole("navigation", { name: "Etapas da programação" }));
 const passo = (name: string) => etapas.getByRole("button", { name });
 expect(passo("Animais")).toHaveProperty("disabled", true);
 expect(passo("Insumos")).toHaveProperty("disabled", true);
 expect(passo("Conferência")).toHaveProperty("disabled", true);
 mudarCampo(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Grupo em revisão" } });
 fireEvent.click(screen.getByRole("button", { name: "Modelo do protocolo" }));
 fireEvent.click(await screen.findByRole("button", { name: "Protocolo publicado · versão 2" }));
 mudarCampo(screen.getByLabelText("Início previsto"), { target: { value: "2026-10-18" } });
 fireEvent.click(screen.getByRole("button", { name: "Ir para animais" }));
 fireEvent.click(await screen.findByRole("button", { name: "Conferir insumos" }));
 fireEvent.click(await screen.findByRole("button", { name: "Ir para conferência" }));
 const acharCiencia = () => screen.findByRole("switch", { name: "Estou ciente do aviso para 1 animal." });
 fireEvent.click(await acharCiencia());
 fireEvent.click(passo("Protocolo"));
 mudarCampo(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "" } });
 fireEvent.click(passo("Conferência"));
 expect(await screen.findByText("Informe o nome da programação.")).toBeTruthy();
 expect(passo("Protocolo").getAttribute("aria-current")).toBe("step");
 mudarCampo(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Grupo revisado" } });
 revalidar = true;
 fireEvent.click(passo("Conferência"));
 expect(passo("Conferência")).toHaveProperty("disabled", true);
 expect(passo("Animais")).toHaveProperty("disabled", true);
 expect(screen.queryByRole("button", { name: "Confirmar programação" })).toBeNull();
 await waitFor(() => expect(liberarPrevia).toBeTypeOf("function"));
 await act(async () => liberarPrevia?.());
 expect(passo("Conferência").getAttribute("aria-current")).toBe("step");
 expect(within(screen.getByRole("complementary", { name: "Resumo da programação" })).getByRole("heading", { name: "Grupo revisado" })).toBeTruthy();
 expect(await acharCiencia()).toHaveProperty("checked", true);
 expect(screen.getByRole("button", { name: "Confirmar programação" })).toHaveProperty("disabled", false);
 expect(vi.mocked(reqProtocolo).mock.calls.filter(([path]) => path === "/programacoes/previa")).toHaveLength(2);
 expect(vi.mocked(reqV4).mock.calls.filter(([path]) => path === "/reproducao/programacoes")).toHaveLength(0);
 revalidar = false;
 descricaoAviso = "Exame anulado, reavaliar";
 fireEvent.click(passo("Protocolo"));
 mudarCampo(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Grupo com novo aviso" } });
 fireEvent.click(passo("Conferência"));
 expect(await acharCiencia()).toHaveProperty("checked", false);
 expect(screen.getByRole("button", { name: "Confirmar programação" })).toHaveProperty("disabled", true);
 fireEvent.click(passo("Protocolo"));
 mudarCampo(screen.getByLabelText("Início previsto"), { target: { value: "2026-11-18" } });
 expect(passo("Animais")).toHaveProperty("disabled", true);
 expect(passo("Conferência")).toHaveProperty("disabled", true);
});

it("protege o rascunho ao cancelar ou voltar pela página de programação", async () => {
 const voltar = vi.fn();
 render(<Iatf paginaProgramacao solicitarProgramacao onCancelarProgramacao={voltar} animais={[animal(0)]} propriedadeId={7} podeLancar/>);
 await screen.findByRole("heading", {name:"Programar protocolo"});
 mudarCampo(screen.getByRole("textbox", {name:"Nome"}), {target:{value:"Rascunho"}});
 fireEvent.click(screen.getByRole("button", {name:"Voltar"}));
 await screen.findByRole("dialog", {name:"Descartar programação?"});
 expect(voltar).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button", {name:"Continuar editando"}));
 await waitFor(() => expect(screen.queryByRole("dialog", {name:"Descartar programação?"})).toBeNull());
 fireEvent.click(screen.getByRole("button", {name:"Voltar"}));
 await screen.findByRole("dialog", {name:"Descartar programação?"});
 fireEvent.click(screen.getByRole("button", {name:"Descartar"}));
 await waitFor(() => expect(voltar).toHaveBeenCalledOnce());
});

it("destaca o grupo da consulta na primeira etapa e permite revisar na ordem recebida sem pular a identificação", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/nova?sitio=7&acao=prepararIatf&animalIndicado=a1&animalIndicado=a0&pedidoPreparacao=grupo");
  render(<StrictMode><Iatf paginaProgramacao solicitarProgramacao animais={[animal(0), animal(1)]} propriedadeId={7} podeLancar/></StrictMode>);
  const etapas = within(await screen.findByRole("navigation", { name: "Etapas da programação" }));
  const etapa = etapas.getByRole("button", { name: "Animais" });
  expect(etapa.parentElement?.getAttribute("data-preenchido")).toBe("true");
  expect(etapa.textContent).toContain("Animais (2)");
  expect(etapa).toHaveProperty("disabled", true);
  expect(window.location.search).not.toContain("animalIndicado");
  expect(screen.getByText("2 animais")).toBeTruthy();
  mudarCampo(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Turma" } });
  fireEvent.click(screen.getByRole("button", { name: "Modelo do protocolo" }));
  fireEvent.click(await screen.findByRole("button", { name: "Protocolo publicado · versão 2" }));
  mudarCampo(screen.getByLabelText("Início previsto"), { target: { value: "2026-10-18" } });
  fireEvent.click(screen.getByRole("button", { name: "Ir para animais" }));
  const selecao = within(await screen.findByRole("region", { name: "Seleção de participantes" }));
  expect(selecao.getAllByRole("checkbox", { name: /Marcar 10/ }).map(el => el.getAttribute("aria-label"))).toEqual(["Marcar 101", "Marcar 100"]);
  fireEvent.click(selecao.getByRole("checkbox", { name: "Marcar 101" }));
  expect(selecao.getByRole("button", { name: "Retirar marcados (1)" })).toBeTruthy();
  expect(vi.mocked(reqV4).mock.calls.filter(([path, body]) => path === "/reproducao/programacoes" && body)).toHaveLength(0);
});

it("volta à lista sem confirmar descarte se apenas recebeu animais e não houve edição", async () => {
  const voltar = vi.fn();
  window.history.replaceState(null, "", "/pecuaria/reproducao/programacoes/nova?sitio=7&acao=prepararIatf&animalIndicado=a1");
  render(<Iatf paginaProgramacao solicitarProgramacao animais={[animal(1)]} propriedadeId={7} podeLancar onCancelarProgramacao={voltar} />);
  await screen.findByText("1 animal");
  fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
  await waitFor(() => expect(voltar).toHaveBeenCalledOnce());
  expect(screen.queryByRole("dialog", { name: "Descartar programação?" })).toBeNull();
});

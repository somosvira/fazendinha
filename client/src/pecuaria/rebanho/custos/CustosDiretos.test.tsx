// @vitest-environment jsdom
import { alterarControle, esperarOpcoes, opcoesDoCampo } from "../../../lib/controles.fixture";
import { afterEach,beforeEach,describe,it,expect,vi } from "vitest";
import { cleanup,render,screen,fireEvent,waitFor } from "@testing-library/react";
import { RebanhoApiError } from "../api";
import { CustosDiretos } from "./CustosDiretos";
import { obterCustos,escreverCustos,obterPreparatorios,type CustosDTO } from "./api";
vi.mock("../../../lib/hoje",()=>({getHoje:()=>new Date(2026,9,18),getHojeISO:()=>"2026-10-18"}));
vi.mock("./api",()=>({obterCustos:vi.fn(),escreverCustos:vi.fn(),obterPreparatorios:vi.fn()}));
vi.mock("../../../lib/auth",()=>({getUsuario:()=>JSON.parse(localStorage.getItem("usuario-custos")??"null")}));
const dados=():CustosDTO=>({rotulo:"Custo direto registrado",cobertura:"COMPLETO",situacao:"COMPLETO",totalConhecido:"100.00",componentesPendentes:0,componentes:[{chave:"movimento:m",fonteId:"t",tipoFonte:"TENTATIVA",animalId:"a",data:"2026-10-01",descricao:"Tentativa IA",estadoFato:"VALIDO",participacaoId:"p",finalidade:"REPRODUCAO",natureza:"MATERIAL",estado:"CONHECIDO",valor:"50.00",origemId:"m"}],limitacoes:["Logística não atribuída"],escopo:"TENTATIVA",propriedadeId:1,periodo:{inicio:null,fim:null,referencia:"DATA_DO_FATO"},totalIntegral:null,totalComponentes:1,pagina:1,limite:25,fontes:[{id:"t",tipo:"TENTATIVA",descricao:"Tentativa IA",data:"2026-10-01",origemMaterial:"DOCUMENTADA",versaoClassificacao:2,documentoMaterial:{referencia:"NF 10",evidencia:"Gratuidade comprovada"},classificacao:{finalidade:"REPRODUCAO",materialNaoAplicavel:false,servicoNaoAplicavel:true,coberturaServico:"PROCEDIMENTO",valorMaterialDocumentado:"0.00"}}],atribuicoesPreparos:[]});
beforeEach(()=>{vi.clearAllMocks();localStorage.setItem("usuario-custos",JSON.stringify({dono:true,areas:[],flags:[]}));vi.mocked(obterCustos).mockResolvedValue(dados());vi.mocked(escreverCustos).mockResolvedValue({});vi.mocked(obterPreparatorios).mockResolvedValue({itens:[],total:0,pagina:1,porPagina:10});});
afterEach(()=>{cleanup();localStorage.clear();});
describe("composição de custos",()=>{
 it("mostra o custo direto e a limitação sem somar a visão inteira novamente",async()=>{render(<CustosDiretos tentativaId="t" propriedadeId={1} podeLancar/>);await screen.findByText(/100,00/);expect(screen.queryByText("Logística não atribuída")).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Ajuda sobre cobertura dos custos"}));expect(screen.getByText("Logística não atribuída")).toBeTruthy();expect(obterCustos).toHaveBeenCalledWith({tentativaId:"t"},1,"","",1,"",1,1);});
 it("leitor de Pecuária vê valores, navega por link com aparência secundária e conserva edição restrita",async()=>{
  localStorage.setItem("usuario-custos",JSON.stringify({dono:false,areas:["pecuaria"],flags:["lancar"]}));
  const d=dados();d.componentes[0]={...d.componentes[0],natureza:"SERVICO",origemId:"servico"};vi.mocked(obterCustos).mockResolvedValue(d);
  render(<CustosDiretos tentativaId="t" propriedadeId={1} podeLancar/>);
  await screen.findByText(/100,00/);
  expect(screen.queryByText("Classificação dos registros")).toBeNull();
  expect(screen.queryByText("Vincular preparatório à tentativa")).toBeNull();
  const origem=screen.getByRole("link",{name:"Ver fato de origem"});
  expect(origem.getAttribute("href")).toBe("/pecuaria/reproducao?animalId=a&propriedadeId=1&fatoId=t");
  expect(origem.className).toContain("border");
  expect(screen.queryByRole("link",{name:"Ver Serviço"})).toBeNull();
  expect(screen.getByText("Ver Serviço").getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByText("Ver Serviço").getAttribute("title")).toBe("Sem acesso a esta área");
 });
 it("valor oculto conserva estado próprio e não oferece editor monetário",async()=>{localStorage.setItem("usuario-custos",JSON.stringify({dono:false,areas:["pecuaria"],flags:["lancar"]}));vi.mocked(obterCustos).mockResolvedValue({...dados(),situacao:"OCULTO",totalConhecido:null,componentes:dados().componentes.map(c=>({...c,valor:null,origemId:null}))});render(<CustosDiretos tentativaId="t" propriedadeId={1} podeLancar/>);await screen.findByText("Valores ocultos",{selector:"strong"});expect(screen.queryByText(/100,00/)).toBeNull();expect(screen.queryByText("Classificação dos registros")).toBeNull();});
 it("desconhecido não aparece como custo zero e permite filtrar por data do fato",async()=>{vi.mocked(obterCustos).mockResolvedValue({...dados(),cobertura:"DESCONHECIDO",situacao:"DESCONHECIDO",totalConhecido:null});render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar/>);await screen.findByText(/Valor ainda não comprovado/);fireEvent.click(screen.getByRole("button",{name:"Personalizar período dos custos"}));await alterarControle(screen.getByLabelText("Data inicial"),{target:{value:"2026-09-01"}});fireEvent.click(screen.getByRole("button",{name:"Aplicar período"}));await waitFor(()=>expect(obterCustos).toHaveBeenLastCalledWith({animalId:"a"},1,"2026-09-01","2026-10-18",1,"",1,1));expect(screen.queryByText(/^R\$\s*0,00$/)).toBeNull();});
 it("corrige finalidade com versão e preserva prova documental de zero",async()=>{render(<CustosDiretos tentativaId="t" propriedadeId={1} podeLancar/>);await screen.findByText(/100,00/);await alterarControle(screen.getByLabelText("Fato a classificar"),{target:{value:"TENTATIVA:t"}});await alterarControle(screen.getByLabelText("Finalidade gerencial"),{target:{value:"SANIDADE"}});await alterarControle(screen.getByLabelText("Motivo da classificação"),{target:{value:"Finalidade conferida no atendimento"}});fireEvent.click(screen.getByRole("button",{name:"Salvar classificação"}));await waitFor(()=>expect(escreverCustos).toHaveBeenCalled());expect(vi.mocked(escreverCustos).mock.calls[0]).toEqual(["/classificacao",expect.objectContaining({fonteId:"t",tipo:"TENTATIVA",versao:2,finalidade:"SANIDADE",materialDocumentado:{valor:"0.00",referencia:"NF 10",evidencia:"Gratuidade comprovada"}}),1,"PUT"]);});
 it("preserva valores e chave depois da rejeição de uma parcela compartilhada",async()=>{vi.mocked(obterPreparatorios).mockResolvedValue({total:1,pagina:1,porPagina:10,itens:[{id:"h",tipo:"APLICACAO",descricao:"Hormônio",data:"2026-09-30",rotulo:"Custo direto registrado",cobertura:"COMPLETO",situacao:"COMPLETO",totalConhecido:"30.00",componentesPendentes:0,componentes:[],limitacoes:[]}]});vi.mocked(escreverCustos).mockRejectedValueOnce(new Error("Origem já atribuída"));render(<CustosDiretos tentativaId="t" propriedadeId={1} podeLancar/>);await screen.findByText(/100,00/);const det=screen.getByText("Vincular preparatório à tentativa").parentElement!;det.setAttribute("open","");fireEvent(det,new Event("toggle"));await esperarOpcoes(() => screen.getByLabelText("Preparatório"), o => o.some(i => /Hormônio/.test(i.texto)));await alterarControle(screen.getByLabelText("Preparatório"),{target:{value:"APLICACAO:h"}});await alterarControle(screen.getByLabelText("Atribuição"),{target:{value:"PARCELA"}});await alterarControle(screen.getByLabelText("Parcela do material (R$)"),{target:{value:"10.25"}});await alterarControle(screen.getByLabelText("Motivo do vínculo"),{target:{value:"Preparo compartilhado explicitamente"}});fireEvent.click(screen.getByRole("button",{name:"Confirmar vínculo"}));await screen.findByText("Origem já atribuída");const primeira=vi.mocked(escreverCustos).mock.calls[0][1];expect(screen.getByLabelText("Parcela do material (R$)")).toHaveProperty("value","10.25");fireEvent.click(screen.getByRole("button",{name:"Confirmar vínculo"}));await waitFor(()=>expect(escreverCustos).toHaveBeenCalledTimes(2));expect(vi.mocked(escreverCustos).mock.calls[1][1]).toEqual(primeira);});
});

it("ignora resposta antiga de outro alvo e sítio",async()=>{
 let resolver:(d:CustosDTO)=>void=()=>{};
 vi.mocked(obterCustos).mockImplementationOnce(()=>new Promise(resolve=>{resolver=resolve;})).mockResolvedValueOnce({...dados(),propriedadeId:2,totalConhecido:"200.00"});
 const {rerender}=render(<CustosDiretos tentativaId="a" propriedadeId={1} podeLancar/>);
 rerender(<CustosDiretos tentativaId="b" propriedadeId={2} podeLancar/>);
 await screen.findByText(/200,00/);resolver(dados());
 await new Promise(resolve=>setTimeout(resolve,0));
 expect(screen.queryByText(/100,00/)).toBeNull();expect(screen.getByText(/200,00/)).toBeTruthy();
});
it("falha no segundo sítio não mantém custo do primeiro",async()=>{
 vi.mocked(obterCustos).mockResolvedValueOnce(dados()).mockRejectedValueOnce(new Error("Sítio sem leitura autorizada"));
 const {rerender}=render(<CustosDiretos tentativaId="a" propriedadeId={1} podeLancar/>);await screen.findByText(/100,00/);
 rerender(<CustosDiretos tentativaId="b" propriedadeId={2} podeLancar/>);
 await screen.findByText("Sítio sem leitura autorizada");expect(screen.queryByText(/100,00/)).toBeNull();expect(screen.queryByText("Classificação dos registros")).toBeNull();
});
it("não reaproveita preparatórios carregados para outra tentativa",async()=>{
 const candidato=(id:string)=>({id,tipo:"APLICACAO" as const,descricao:`Hormônio ${id}`,data:"2026-09-30",rotulo:"Custo direto registrado",cobertura:"COMPLETO",situacao:"COMPLETO",totalConhecido:"30.00",componentesPendentes:0,componentes:[],limitacoes:[]});
 vi.mocked(obterPreparatorios).mockImplementation(async id=>({itens:[candidato(id)],total:1,pagina:1,porPagina:10}));
 const {rerender}=render(<CustosDiretos tentativaId="a" propriedadeId={1} podeLancar/>);await screen.findByText(/100,00/);
 fireEvent.click(screen.getByText("Vincular preparatório à tentativa"));await esperarOpcoes(() => screen.getByLabelText("Preparatório"), o => o.some(i => /Hormônio a/.test(i.texto)));
 rerender(<CustosDiretos tentativaId="b" propriedadeId={2} podeLancar/>);await screen.findByText(/100,00/);
 fireEvent.click(screen.getByText("Vincular preparatório à tentativa"));await esperarOpcoes(() => screen.getByLabelText("Preparatório"), o => o.some(i => /Hormônio b/.test(i.texto)));
 expect(opcoesDoCampo(screen.getByLabelText("Preparatório")).some(t => /Hormônio a/.test(t))).toBe(false);
});

it("abre animal nos doze meses inclusivos e aplica finalidade apenas quando informada",async()=>{
 const {rerender}=render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false} finalidadeInicial="REPRODUCAO"/>);
 await screen.findByText(/100,00/);
 expect(obterCustos).toHaveBeenLastCalledWith({animalId:"a"},1,"2025-10-19","2026-10-18",1,"REPRODUCAO",1,1);
 rerender(<CustosDiretos participacaoId="p" propriedadeId={1} podeLancar={false}/>);
 await waitFor(()=>expect(obterCustos).toHaveBeenLastCalledWith({participacaoId:"p"},1,"","",1,"",1,1));
});
it("permite repetir consulta com falha sem apresentar vazio ou valor antigo",async()=>{
 vi.mocked(obterCustos).mockRejectedValueOnce(new Error("Falha de leitura"));
 render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByText("Falha de leitura");
 expect(screen.queryByText("Nenhum componente registrado neste recorte.")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Tentar novamente"}));
 await screen.findByText(/100,00/);
 expect(screen.queryByText("Falha de leitura")).toBeNull();
});
it("organiza componentes em tabela, preservando links, finalidade e valor comprovado zero",async()=>{
 const d=dados(); d.componentes[0]={...d.componentes[0],descricao:"Tentativa IA · ciclo 2 · 1",valor:"0.00"};
 vi.mocked(obterCustos).mockResolvedValue(d);
 render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByRole("table");
 expect(screen.getByRole("columnheader",{name:"Finalidade"})).toBeTruthy();
 expect(screen.getByText("Tentativa IA · ordem 1")).toBeTruthy();
 expect(d.componentes[0].descricao).toBe("Tentativa IA · ciclo 2 · 1");
 expect(screen.getByText(/^R\$\s*0,00$/)).toBeTruthy();
 expect(screen.getByRole("link",{name:"Ver fato de origem"}).getAttribute("href")).toBe("/pecuaria/reproducao?animalId=a&propriedadeId=1&fatoId=t");
});
it("mantém paginação no servidor e reinicia ao trocar finalidade",async()=>{
 vi.mocked(obterCustos).mockResolvedValue({...dados(),totalComponentes:26});
 render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByRole("table");
 fireEvent.click(screen.getByRole("button",{name:"Próxima"}));
 await waitFor(()=>expect(obterCustos).toHaveBeenLastCalledWith({animalId:"a"},1,"2025-10-19","2026-10-18",2,"",1,1));
 await alterarControle(screen.getByLabelText("Finalidade do custo"),{target:{value:"SANIDADE"}});
 await waitFor(()=>expect(obterCustos).toHaveBeenLastCalledWith({animalId:"a"},1,"2025-10-19","2026-10-18",1,"SANIDADE",1,1));
});
it("período invertido fica no rascunho do seletor, sem consultar datas inválidas",async()=>{
 render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByRole("table");
 fireEvent.click(screen.getByRole("button",{name:"Personalizar período dos custos"}));
 await alterarControle(screen.getByLabelText("Data inicial"),{target:{value:"2026-10-18"}});
 await alterarControle(screen.getByLabelText("Data final"),{target:{value:"2026-10-01"}});
 expect(screen.getByRole("button",{name:"Aplicar período"})).toHaveProperty("disabled",true);
 expect(obterCustos).toHaveBeenCalledTimes(1);
});
it("mantém origem de aplicação, exame, participação e consumo sem inferir pelo texto",async()=>{
 const d=dados();
 d.componentes=(["APLICACAO","EXAME","PARTICIPACAO","NUTRICAO"] as const).map((tipoFonte,i)=>({...d.componentes[0],tipoFonte,fonteId:`fonte${i}`,chave:`componente${i}`,descricao:"Descrição preservada"}));
 vi.mocked(obterCustos).mockResolvedValue(d);
 render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false}/>);
 await screen.findByRole("table");
 expect(screen.getAllByRole("link",{name:"Ver fato de origem"}).map(a=>a.getAttribute("href"))).toEqual([
  "/pecuaria/sanidade?animalId=a&propriedadeId=1&detalheTipo=aplicacao&detalheId=fonte0",
  "/pecuaria/sanidade?animalId=a&propriedadeId=1&detalheTipo=exame&detalheId=fonte1",
  "/pecuaria/sanidade?animalId=a&propriedadeId=1&detalheTipo=execucao&detalheId=fonte2",
  "/pecuaria/rebanho/animais/a#nutricao",
 ]);
});

it("distingue recorte vazio de custo desconhecido e dispensa título repetido", async () => {
  vi.mocked(obterCustos).mockResolvedValue({ ...dados(), situacao: "DESCONHECIDO", cobertura: "DESCONHECIDO", componentes: [], totalComponentes: 0, totalConhecido: null });
  render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false} mostrarTitulo={false}/>);
  await screen.findByText("Nenhum custo neste recorte");
  expect(screen.queryByText(/Valor ainda não comprovado/)).toBeNull();
  expect(screen.queryByRole("heading", { name: "Custos diretos" })).toBeNull();
  expect(screen.queryByRole("navigation", { name: "Páginas dos componentes" })).toBeNull();
  expect(screen.queryByText("Nenhum componente registrado neste recorte.")).toBeNull();
});
it("mantém custo não comprovado quando há componentes com valor desconhecido", async () => {
  vi.mocked(obterCustos).mockResolvedValue({ ...dados(), situacao: "DESCONHECIDO", totalConhecido: null });
  render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar={false}/>);
  await screen.findByText(/Valor ainda não comprovado/);
  expect(screen.queryByText("Nenhum custo neste recorte")).toBeNull();
});

it("no detalhe omite só o fato consultado e o movimento já exibido, preservando outras origens", async () => {
 const d=dados();
 const base={...d.componentes[0],tipoFonte:"APLICACAO" as const,fonteId:"aplicacao",origemId:"m"};
 d.componentes=[base,{...base,chave:"outro",fonteId:"outra-aplicacao",origemId:"outro-movimento"},{...base,chave:"exame",tipoFonte:"EXAME",origemId:null}];
 d.totalComponentes=3;
 vi.mocked(obterCustos).mockResolvedValue(d);
 render(<CustosDiretos aplicacaoId="aplicacao" propriedadeId={1} podeLancar={false} fatoEmConsulta={{tipoFonte:"APLICACAO",fonteId:"aplicacao"}} linksJaExibidos={["/estoque?movimentoId=m&propriedadeId=1"]}/>);
 await screen.findByRole("table");
 expect(screen.getAllByRole("link",{name:"Ver fato de origem"}).map(a=>new URL(a.getAttribute("href")!,"http://localhost").searchParams.get("detalheTipo"))).toEqual(["aplicacao","exame"]);
 expect(screen.getAllByRole("link",{name:"Ver movimento"}).map(a=>a.getAttribute("href"))).toEqual(["/estoque?movimentoId=outro-movimento&propriedadeId=1"]);
 expect(obterCustos).toHaveBeenCalledWith({aplicacaoId:"aplicacao"},1,"","",1,"",1,1);
});
it("remove a coluna sem ações somente no detalhe que já apresenta ambos os destinos", async () => {
 const d=dados();d.componentes=[{...d.componentes[0],tipoFonte:"APLICACAO",fonteId:"aplicacao"}];
 vi.mocked(obterCustos).mockResolvedValue(d);
 const {rerender}=render(<CustosDiretos aplicacaoId="aplicacao" propriedadeId={1} podeLancar={false} fatoEmConsulta={{tipoFonte:"APLICACAO",fonteId:"aplicacao"}} linksJaExibidos={["/estoque?movimentoId=m&propriedadeId=1"]}/>);
 await screen.findByRole("table");
 expect(screen.queryByRole("columnheader",{name:"Ações"})).toBeNull();
 expect(screen.getByRole("columnheader",{name:"Valor"})).toBeTruthy();
 rerender(<CustosDiretos aplicacaoId="aplicacao" propriedadeId={1} podeLancar={false}/>);
 expect(await screen.findByRole("link",{name:"Ver fato de origem"})).toBeTruthy();
 expect(screen.getByRole("link",{name:"Ver movimento"})).toBeTruthy();
});

it("apresenta classificação diretamente e agrupa limitações junto ao resumo", async () => {
  render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar/>);
  expect(await screen.findByRole("heading", { name: "Classificação dos registros" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Fato a classificar" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name:"Ajuda sobre cobertura dos custos"}));
  expect(screen.getByText("Logística não atribuída")).toBeTruthy();
});

it("mantém preparatórios pendentes legíveis e dispensa controles sem outra página", async () => {
  const d=dados();
  d.fontesPaginadas={total:1,pagina:1,porPagina:10};
  d.atribuicoesPaginadas={total:1,pagina:1,porPagina:10};
  d.atribuicoesPreparos=[{fonteId:"preparo1",tipo:"APLICACAO",descricao:"Preparo hormonal",aAtribuir:true,vinculos:[],parcelas:[{natureza:"MATERIAL",valorOrigem:"30.00",valorAtribuido:"10.00",restante:"20.00"}]}];
  vi.mocked(obterCustos).mockResolvedValue(d);
  render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar/>);
  await screen.findByRole("table");
  expect(screen.getByText("Preparo hormonal")).toBeTruthy();
  expect(screen.getByText(/Material:.*20,00 a atribuir/)).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Anterior"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Próxima"})).toBeNull();
  expect(screen.getByText("1 componente")).toBeTruthy();
});


it("explica a ausência de fontes e impede abrir o ajuste vazio", async () => {
  vi.mocked(obterCustos).mockResolvedValue({ ...dados(), fontes: [] });
  render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar mediaPorTentativa />);
  expect(await screen.findByText("Nenhum registro disponível para classificação.")).toBeTruthy();
  const ajuste = screen.getByRole<HTMLButtonElement>("button", { name: "Ajustar custos" });
  expect(ajuste.disabled).toBe(true);
  fireEvent.click(ajuste);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("permite ajustar uma fonte mesmo sem componentes na consulta e envia pelo rodapé", async () => {
  vi.mocked(obterCustos).mockResolvedValue({ ...dados(), componentes: [], totalComponentes: 0 });
  render(<CustosDiretos animalId="a" propriedadeId={1} podeLancar mediaPorTentativa identificacaoAnimal="101 · Brisa" />);
  const ajuste = screen.getByRole<HTMLButtonElement>("button", { name: "Ajustar custos" });
  await waitFor(() => expect(ajuste.disabled).toBe(false));
  fireEvent.click(ajuste);
  expect(screen.getByText("101 · Brisa")).toBeTruthy();
  await alterarControle(screen.getByLabelText("Fato a classificar"), { target: { value: "TENTATIVA:t" } });
  await alterarControle(screen.getByLabelText("Motivo da classificação"), { target: { value: "Conferência da origem" } });
  const envio = screen.getByRole("button", { name: "Salvar classificação" });
  expect(envio.closest(".modal-terrano-rodape")).toBeTruthy();
  fireEvent.click(envio);
  await waitFor(() => expect(escreverCustos).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(ajuste));
  expect(screen.queryByText("Descartar alterações?")).toBeNull();
  expect(obterCustos).toHaveBeenCalledTimes(2);
});


it("abre classificação e preparatórios em painéis separados na ficha de Reprodução", async () => {
  render(<CustosDiretos tentativaId="t" propriedadeId={1} podeLancar edicaoPorModal identificacaoAnimal="101 · Brisa" />);
  await screen.findByRole("list", { name: "Componentes do custo direto registrado" });
  fireEvent.click(screen.getByRole("button", { name: "Ajustar classificação" }));
  expect(screen.getByRole("dialog", { name: "Ajustar classificação" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Confirmar vínculo" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Voltar aos custos" }));
  fireEvent.click(screen.getByRole("button", { name: "Vincular preparatórios" }));
  expect(screen.getByRole("dialog", { name: "Vincular preparatório à tentativa" })).toBeTruthy();
  expect(await screen.findByText("Nenhum preparatório disponível para vincular.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Salvar classificação" })).toBeNull();
});


it("exige descartar e conferir a versão atual depois de conflito, sem reaplicar o rascunho antigo", async () => {
  const atualizados = dados();
  atualizados.fontes[0].versaoClassificacao = 3;
  atualizados.fontes[0].classificacao!.finalidade = "ROTINA";
  vi.mocked(obterCustos).mockResolvedValueOnce(dados()).mockResolvedValue(atualizados);
  vi.mocked(escreverCustos).mockRejectedValueOnce(new RebanhoApiError("A classificação mudou no servidor", 409, "CONFLITO"));
  render(<CustosDiretos tentativaId="t" propriedadeId={1} podeLancar edicaoPorModal />);
  await screen.findByRole("list", { name: "Componentes do custo direto registrado" });
  fireEvent.click(screen.getByRole("button", { name: "Ajustar classificação" }));
  await alterarControle(screen.getByLabelText("Fato a classificar"), { target: { value: "TENTATIVA:t" } });
  await alterarControle(screen.getByLabelText("Finalidade gerencial"), { target: { value: "SANIDADE" } });
  await alterarControle(screen.getByLabelText("Motivo da classificação"), { target: { value: "Minha alteração" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar classificação" }));
  await screen.findByText("A classificação mudou no servidor");
  expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Salvar classificação" }).disabled).toBe(true);
  expect(obterCustos).toHaveBeenCalledTimes(1);
  expect(escreverCustos).toHaveBeenCalledWith("/classificacao", expect.objectContaining({ versao: 2, finalidade: "SANIDADE" }), 1, "PUT");
  fireEvent.click(screen.getByRole("button", { name: "Descartar rascunho e recarregar" }));
  await alterarControle(await screen.findByLabelText("Fato a classificar"), { target: { value: "TENTATIVA:t" } });
  expect(screen.getByLabelText("Finalidade gerencial").textContent).toContain("Rotina/manutenção");
  expect(screen.getByLabelText("Motivo da classificação")).toHaveProperty("value", "");
  await alterarControle(screen.getByLabelText("Motivo da classificação"), { target: { value: "Conferência na versão atual" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar classificação" }));
  await waitFor(() => expect(escreverCustos).toHaveBeenCalledTimes(2));
  expect(escreverCustos).toHaveBeenLastCalledWith("/classificacao", expect.objectContaining({ versao: 3, finalidade: "ROTINA" }), 1, "PUT");
});

it("na ficha abre em Reprodução e permite conferir todas as finalidades do animal", async () => {
  render(<CustosDiretos mediaPorTentativa animalId="a" propriedadeId={1} finalidadeInicial="REPRODUCAO" podeLancar={false} />);
  await waitFor(() => expect(obterCustos).toHaveBeenLastCalledWith({ animalId: "a" }, 1, "2025-10-19", "2026-10-18", 1, "REPRODUCAO", 1, 1));
  await alterarControle(screen.getByLabelText("Finalidade do custo"), { target: { value: "" } });
  await waitFor(() => expect(obterCustos).toHaveBeenLastCalledWith({ animalId: "a" }, 1, "2025-10-19", "2026-10-18", 1, "", 1, 1));
});

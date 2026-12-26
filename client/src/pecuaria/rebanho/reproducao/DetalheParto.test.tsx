// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DetalheParto, type PartoOperacional } from "./DetalheParto";
import { reqV4 } from "./api";
import { consultarBezerreiro } from "../bezerreiro/api";
vi.mock("../bezerreiro/api", async importOriginal => ({
  ...await importOriginal<typeof import("../bezerreiro/api")>(),
  consultarBezerreiro: vi.fn(),
}));
vi.mock("./api",()=>({reqV4:vi.fn()}));
vi.mock("./CorrigirFato",()=>({CorrigirFato:({id,propriedadeId,complementoInicial,onSalvo,onFechar}:{id:string;propriedadeId:number;complementoInicial?:string;onSalvo:()=>void;onFechar:()=>void})=><div role="dialog" aria-label="Correção do parto"><span>{id} · sítio {propriedadeId} · complemento {complementoInicial}</span><button onClick={onSalvo}>Concluir correção de teste</button><button onClick={onFechar}>Cancelar correção de teste</button></div>}));
vi.mock("./AnularFato",()=>({AnularFato:({id,propriedadeId,onFechar}:{id:string;propriedadeId:number;onFechar:()=>void})=><div role="dialog" aria-label="Anulação do parto"><span>{id} · sítio {propriedadeId}</span><button onClick={onFechar}>Cancelar anulação de teste</button></div>}));
const parto:PartoOperacional={id:"p",versao:1,propriedadeId:1,status:"VALIDO",matriz:{id:"a",brinco:"V4-011",nome:null},data:"2026-10-07",ocorridoEm:null,horarioEstimado:false,desfecho:"NASCIMENTO",tipo:"DISTOCICO",induzido:null,dificuldade:true,assistenciaDescricao:null,retencaoPlacenta:true,responsavel:null,observacao:null,lancador:null,criadoEm:"2026-10-07",ocorrenciasRetencaoPlacenta:[],pesosMatriz:[],escoresMatriz:[{id:"e",data:"2026-10-07",responsavel:null,resultados:[{campo:"ESCORE",valor:0},{campo:"ESCALA_MAX",valor:5}]}],crias:[{id:"c",animalId:null,ordem:1,sexo:"F",viva:false,filiacaoSnapshot:{},pesos:[],colostro:[]}]};
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(consultarBezerreiro).mockResolvedValue({ itens: [], total: 0, pagina: 1, tamanho: 10 });
});
it("consulta somente o parto solicitado e apresenta dados clínicos sem chaves técnicas",async()=>{
 vi.mocked(reqV4).mockResolvedValue(parto);render(<DetalheParto id="p" propriedadeId={1}/>);
 await screen.findByRole("heading",{name:"Parto de V4-011"});
 expect(reqV4).toHaveBeenCalledWith("/reproducao/partos/p",undefined,"GET",1);
 expect(screen.getByText(/Nascimento · Distócico/)).toBeTruthy();expect(screen.queryByText("ESCALA_MAX")).toBeNull();
 expect(screen.getAllByText("Máximo da escala").length).toBeGreaterThan(0);
 expect(screen.getAllByText("0").length).toBeGreaterThan(0);
 expect(vi.mocked(reqV4).mock.calls.every(c=>c[2]==="GET")).toBe(true);
});
it("ordena as pesagens do parto numericamente antes da paginação", async () => {
  vi.mocked(reqV4).mockResolvedValue({ ...parto, pesosMatriz: [
    ...Array.from({length: 10}, (_, i) => ({ id: `w${i}`, data: "2026-10-07", pesoKg: String(i + 2) })),
    { id: "maior", data: "2026-10-08", pesoKg: "100.5" },
  ] });
  render(<DetalheParto id="p" propriedadeId={1}/>);
  const tabela = within(await screen.findByRole("table", { name: "Pesos do parto" }));
  expect(tabela.queryByText("100,5 kg")).toBeNull();
  fireEvent.click(tabela.getByRole("columnheader", { name: "Peso" }));
  expect(tabela.getAllByRole("row")[1].textContent).toContain("2 kg");
  fireEvent.click(tabela.getByRole("columnheader", { name: "Peso" }));
  expect(tabela.getAllByRole("row")[1].textContent).toContain("100,5 kg");
  expect(tabela.getByRole("columnheader", { name: "Peso" }).getAttribute("aria-sort")).toBe("descending");
  const escores = within(screen.getByRole("table", { name: "Escores da matriz" }));
  expect(escores.getByRole("columnheader", { name: "Valor" }).hasAttribute("data-ordenavel")).toBe(false);
});

it("resposta antiga não substitui o contexto do sítio atual",async()=>{
 let resolver:(v:PartoOperacional)=>void=()=>{};
 vi.mocked(reqV4).mockReturnValueOnce(new Promise(resolve=>{resolver=resolve;})).mockResolvedValueOnce({...parto,propriedadeId:2,matriz:{...parto.matriz,brinco:"Destino"}});
 const {rerender}=render(<DetalheParto id="p" propriedadeId={1}/>);rerender(<DetalheParto id="p" propriedadeId={2}/>);
 await screen.findByRole("heading",{name:"Parto de Destino"});resolver(parto);
 await waitFor(()=>expect(screen.queryByRole("heading",{name:"Parto de V4-011"})).toBeNull());
});
it("falha de leitura não vira ausência de crias",async()=>{
 vi.mocked(reqV4).mockRejectedValue(new Error("Parto não encontrado neste sítio"));render(<DetalheParto id="p" propriedadeId={2}/>);
 await screen.findByText("Parto não encontrado neste sítio");expect(screen.getByRole("button",{name:"Tentar novamente"})).toBeTruthy();expect(screen.queryByText("Nenhum registro informado.")).toBeNull();
});

it("reutiliza correção, anulação e colostro no detalhe com permissão de lançamento",async()=>{
 const comCriaViva={...parto,crias:[{...parto.crias[0],viva:true,animalId:"cria"}]};
 vi.mocked(reqV4).mockImplementation(async path=>path.startsWith("/reproducao/colostro?")?[]:comCriaViva);
 render(<DetalheParto id="p" propriedadeId={1} podeLancar/>);
 await screen.findByRole("heading",{name:"Parto de V4-011"});
 fireEvent.click(screen.getByRole("button",{name:"Corrigir / completar parto"}));
 expect(screen.getByRole("dialog",{name:"Correção do parto"}).textContent).toContain("p · sítio 1");
 fireEvent.click(screen.getByRole("button",{name:"Concluir correção de teste"}));
 await waitFor(()=>expect(screen.queryByRole("dialog",{name:"Correção do parto"})).toBeNull());
 await screen.findByRole("heading",{name:"Parto de V4-011"});
 expect(vi.mocked(reqV4).mock.calls.filter(c=>c[0]==="/reproducao/partos/p")).toHaveLength(2);
 fireEvent.click(screen.getByRole("button",{name:"Conferir anulação"}));
 expect(screen.getByRole("dialog",{name:"Anulação do parto"}).textContent).toContain("p · sítio 1");
 fireEvent.click(screen.getByRole("button",{name:"Cancelar anulação de teste"}));
 fireEvent.click(screen.getAllByRole("button",{name:"Gerenciar colostro da cria 1"})[0]);
 await screen.findByRole("button",{name:"Adicionar fornecimento"});
 expect(reqV4).toHaveBeenCalledWith("/reproducao/colostro?criaId=c&propriedadeId=1",undefined,"GET",1);
});
it.each([false,true])("oculta escritas para leitor ou parto anulado (anulado=%s)",async anulado=>{
 vi.mocked(reqV4).mockResolvedValue({...parto,status:anulado?"ANULADO":"VALIDO",crias:[{...parto.crias[0],viva:true}]});
 render(<DetalheParto id="p" propriedadeId={1} podeLancar={anulado}/>);
 await screen.findByRole("heading",{name:"Parto de V4-011"});
 expect(screen.queryByRole("button",{name:"Corrigir / completar parto"})).toBeNull();
 expect(screen.queryByRole("button",{name:"Conferir anulação"})).toBeNull();
 expect(screen.queryByRole("button",{name:"Registrar retirada de colostro"})).toBeNull();
 expect(screen.queryByRole("button",{name:/Gerenciar colostro/})).toBeNull();
});

it("avaliação de escore conserva parto e sítio mesmo sem avaliações anteriores",async()=>{
 vi.mocked(reqV4).mockResolvedValue({...parto,escoresMatriz:[],acompanhamentos:[]});
 render(<DetalheParto id="p" propriedadeId={1} podeLancar/>);
 fireEvent.click(await screen.findByRole("button",{name:"Registrar escore de condição corporal (ECC)"}));
 expect(screen.getByRole("dialog",{name:"Registrar escore de condição corporal (ECC)"}).textContent).toContain("V4-011");
 expect(screen.getByLabelText("Valor do escore")).toBeTruthy();
 expect(vi.mocked(reqV4).mock.calls.every(c=>c[2]==="GET")).toBe(true);
});

it("inicia retirada no bezerreiro conservando o parto e sem gravar produção",async()=>{
 vi.mocked(reqV4).mockResolvedValue(parto);render(<DetalheParto id="p" propriedadeId={1} podeLancar/>);
 fireEvent.click(await screen.findByRole("button",{name:"Registrar retirada de colostro"}));
 expect(location.pathname).toBe("/pecuaria/bezerreiro");
 const params=new URLSearchParams(location.search);expect(params.get("aba")).toBe("colostragem");expect(params.get("partoId")).toBe("p");expect(params.get("propriedadeId")).toBe("1");expect(params.get("novaRetirada")).toBe("1");
 expect(vi.mocked(reqV4).mock.calls.every(c=>c[2]==="GET")).toBe(true);
});

it("abre a tentativa vinculada preservando o ciclo e o modo de consulta da ficha", async () => {
  vi.mocked(reqV4).mockResolvedValue({ ...parto, tentativaConfirmadaId: "t" });
  render(<DetalheParto id="p" propriedadeId={1} retornoFicha="/pecuaria/rebanho/animais/a?sitio=1&fatoId=p&historicoCiclo=fechado&historicoVisual=tabela#reproducao" />);
  fireEvent.click(await screen.findByRole("button", { name: "Abrir tentativa vinculada" }));
  expect(location.pathname).toBe("/pecuaria/rebanho/animais/a");
  expect(location.hash).toBe("#reproducao");
  expect(Object.fromEntries(new URLSearchParams(location.search))).toEqual({ sitio: "1", historicoCiclo: "fechado", historicoVisual: "tabela", tentativaId: "t" });
});

it("registra ECC com vírgula e contexto do parto sem motivo", async () => {
 vi.mocked(reqV4).mockResolvedValue({...parto,escoresMatriz:[]});
 render(<DetalheParto id="p" propriedadeId={1} podeLancar/>);
 fireEvent.click(await screen.findByRole("button",{name:"Registrar escore de condição corporal (ECC)"}));
 fireEvent.change(screen.getByLabelText("Data real da avaliação"), {target:{value:"07/10/2026"}});
 fireEvent.change(screen.getByLabelText("Valor do escore"), {target:{value:"3,5"}});
 fireEvent.click(screen.getByRole("button",{name:"Registrar escore"}));
 await waitFor(()=>expect(reqV4).toHaveBeenCalledWith("/reproducao/partos/p/escore",expect.objectContaining({propriedadeId:1,data:"2026-10-07",valor:3.5,chave:expect.any(String)}),"POST",1));
});

it("não oferece inclusão quando já existe ECC vigente", async () => {
 vi.mocked(reqV4).mockResolvedValue(parto); render(<DetalheParto id="p" propriedadeId={1} podeLancar/>);
 await screen.findByRole("heading", {name:"Parto de V4-011"});
 expect(screen.queryByRole("button", {name:"Registrar escore de condição corporal (ECC)"})).toBeNull();
});

it("abre a gêmea exata sem ficha e devolve o foco à ocorrência no parto", async () => {
  vi.mocked(reqV4).mockResolvedValue({
    ...parto,
    crias: [
      { ...parto.crias[0], id: "cria-1", animalId: "animal-1", viva: true, filiacaoSnapshot: { brincoInformado: "R-421", pesoKg: 28 } },
      { ...parto.crias[0], id: "cria-2", ordem: 2, filiacaoSnapshot: { brincoInformado: "R-421", pesoKg: 34 } },
    ],
  });
  render(<DetalheParto id="p" propriedadeId={1} emModal
    modal={{ titulo: "3º parto", data: "07/10/2026", fechar: vi.fn(), temTentativaNaFicha: false }}/>);
  await screen.findByRole("region", { name: "Eventos relacionados" });
  const segunda = screen.getByRole("button", { name: /Cria 2 · R-421/ });
  expect(segunda.getAttribute("data-vinculo")).toBe("cria-2");
  fireEvent.click(segunda);
  const cria = within(await screen.findByRole("dialog", { name: "Cria 2" }));
  expect(cria.getByText("34 kg")).toBeTruthy();
  expect(cria.queryByText("28 kg")).toBeNull();
  expect(cria.queryByRole("link", { name: "Ver ficha da cria" })).toBeNull();
  fireEvent.click(cria.getByRole("button", { name: "Voltar" }));
  await waitFor(() => expect(document.activeElement).toBe(segunda));
  expect(screen.getByRole("region", { name: "Eventos relacionados" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Cria 1 · R-421/ }));
  const ficha = within(await screen.findByRole("dialog", { name: "Cria 1" })).getByRole<HTMLAnchorElement>("link", { name: "Ver ficha da cria" });
  const destino = new URL(ficha.href);
  expect(destino.pathname).toBe("/pecuaria/rebanho/animais/animal-1");
  expect(destino.searchParams.get("sitio")).toBe("1");
});

it.each([
  { tentativaDesconhecida: true, esperado: "Parto acompanhado sem tentativa vinculada." },
  { tentativaVinculadaForaDoSitio: true, esperado: "Tentativa vinculada em outro sítio." },
])("mantém avisos do parto sem criar vínculos vazios", async ({ esperado, ...aviso }) => {
  vi.mocked(reqV4).mockResolvedValue({ ...parto, crias: [], ...aviso });
  render(<DetalheParto id="p" propriedadeId={1} emModal
    modal={{ titulo: "Parto", data: "07/10/2026", fechar: vi.fn(), temTentativaNaFicha: false }}/>);
  expect(await screen.findByText(esperado)).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Eventos relacionados" })).toBeNull();
});

it("abre o pós-parto e a cria diretamente da síntese e devolve o foco ao cartão", async () => {
  vi.mocked(reqV4).mockResolvedValue(parto);
  render(<DetalheParto id="p" propriedadeId={1} emModal podeLancar
    modal={{ titulo: "3º parto", data: "07/10/2026", fechar: vi.fn(), temTentativaNaFicha: false }}/>);
  const posParto = await screen.findByRole("button", { name: "Ver pós-parto" });
  expect(posParto.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(posParto);
  expect(screen.getByRole("button", { name: "Corrigir / completar parto" })).toBeTruthy();
  const abrir = screen.getByRole("button", { name: "Ver dados da cria" });
  fireEvent.click(abrir);
  const detalhe = within(await screen.findByRole("dialog", { name: "Cria 1" }));
  fireEvent.click(detalhe.getByRole("button", { name: "Voltar" }));
  await waitFor(() => expect(document.activeElement).toBe(abrir));
  expect(posParto.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(posParto);
  expect(screen.queryByRole("button", { name: "Corrigir / completar parto" })).toBeNull();
});


it("mostra as retiradas confirmadas de um parto uma vez cada, com Brix zero distinto de ausente", async () => {
  vi.mocked(reqV4).mockResolvedValue(parto);
  vi.mocked(consultarBezerreiro).mockResolvedValue({ itens: [
    { id: "r1", data: parto.data, quantidadeLitros: "2.5", brix: { resultado: 0 } },
    { id: "r2", data: parto.data, quantidadeLitros: "1", brix: { resultado: null } },
  ], total: 2, pagina: 1, tamanho: 10 });
  render(<DetalheParto id="p" propriedadeId={1} emModal
    modal={{ titulo: "3º parto", data: "07/10/2026", fechar: vi.fn(), temTentativaNaFicha: false }} />);
  const retiradas = within(await screen.findByRole("region", { name: "Colostro retirado" }));
  expect(await retiradas.findByText("2,5 L")).toBeTruthy();
  expect(retiradas.getAllByRole("listitem")).toHaveLength(2);
  expect(retiradas.getByText("0% Brix")).toBeTruthy();
  expect(retiradas.getByText("Brix não informado")).toBeTruthy();
  expect(consultarBezerreiro).toHaveBeenCalledWith("/colostro/origens?partoId=p&tipo=NAO_ENRIQUECIDO&pagina=1&tamanho=10", 1);
});

it("mostra o ECC decimal recebido como texto no padrão brasileiro na ficha e no pós-parto", async () => {
  vi.mocked(reqV4).mockResolvedValue({
    ...parto, criadoEm: "2026-10-08T00:30:00Z", escoresMatriz: [{ ...parto.escoresMatriz[0], resultados: [
      { campo: "ESCORE", valor: "3.25" }, { campo: "ESCALA_MAX", valor: "5" },
    ] }],
  });
  render(<DetalheParto id="p" propriedadeId={1} emModal
    modal={{ titulo: "Parto", data: "07/10/2026", fechar: vi.fn(), temTentativaNaFicha: false }}/>);
  expect(await screen.findByText("3,25 / 5")).toBeTruthy();
  expect(screen.getByText("Versão 1 · 07/10/2026")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver pós-parto" }));
  expect(await screen.findByText("3,25")).toBeTruthy();
});

it("mantém a pesagem corrigida no parto e no detalhe da cria, distinguindo o peso original", async () => {
  const cria = { ...parto.crias[0], animalId: "animal-1", viva: true, filiacaoSnapshot: { pesoKg: 28 },
    pesos: [{ id: "peso", data: parto.data, pesoKg: "30.5" }] };
  vi.mocked(reqV4).mockImplementation(async path => path.startsWith("/reproducao/colostro?") ? [] : { ...parto, crias: [cria] });
  render(<DetalheParto id="p" propriedadeId={1} emModal
    modal={{ titulo: "Parto", data: "07/10/2026", fechar: vi.fn(), temTentativaNaFicha: false }} />);
  expect(await screen.findByText("30,5 kg")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver dados da cria" }));
  const detalhe = within(await screen.findByRole("dialog", { name: "Cria 1" }));
  expect(detalhe.getByText("Peso ao nascer").nextElementSibling?.textContent).toBe("30,5 kg");
  expect(detalhe.getByText("Peso informado originalmente").nextElementSibling?.textContent).toBe("28 kg");
});

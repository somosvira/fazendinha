// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lactacaoSecagem } from "./PesoSecagem.fixture";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { reqV4, type PainelReprodutivo } from "./api";
vi.mock("./api", () => ({reqV4: vi.fn()}));
vi.mock("../../../propriedadeScope", () => ({getPropriedadeAtiva: () => 1}));
afterEach(cleanup);
beforeEach(() => { vi.mocked(reqV4).mockReset(); });
it("permite consultar a explicação e as evidências preservadas sem permissão de lançamento", () => {
  const painel: PainelReprodutivo = { animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [],
    gestacoes: [{ id: "g", animalId: "a", animal: { id: "a", brinco: "Matriz transferida 42", nome: null }, status: "VALIDO", tipoEncerramento: "PERDA", encerradaEm: "2026-10-17", motivoEncerramento: "Perda observada durante a visita", causaClinica: { estado: "SUSPEITA", descricao: "Achado ainda em investigação", evidencias: ["Laudo demonstrativo 42"] } }] };
  render(<AcoesReprodutivas painel={painel} podeLancar={false} onMudou={vi.fn()} />);
  fireEvent.click(screen.getByText("Perdas gestacionais registradas"));
  expect(screen.getByText(/Matriz transferida 42/)).toBeTruthy();
  expect(screen.getByText("Perda observada durante a visita")).toBeTruthy();
  expect(screen.getByText(/Causa clínica: Suspeita/)).toBeTruthy();
  expect(screen.getByText("Laudo demonstrativo 42")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Registrar perda" })).toBeNull();
});

it("conserva evidências e explicação da perda no reenvio, sem herdar referências na próxima perda", async () => {
  vi.mocked(reqV4).mockReset().mockRejectedValueOnce(new Error("Resposta perdida")).mockResolvedValue({});
  const painel: PainelReprodutivo = { animais: [{ animalId: "a", brinco: "100", nome: null, situacao: "GESTANTE", partos: 0, tentativasCiclo: 1, gestacao: { id: "g", status: "VALIDO" }, restricoes: [] }], tentativas: [], avaliacoes: [], partos: [], restricoes: [] };
  render(<AcoesReprodutivas painel={painel} podeLancar onMudou={vi.fn().mockResolvedValue(undefined)} />);
  fireEvent.click(screen.getByRole("button", { name: "Registrar perda" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Motivo" }), { target: { value: "Perda observada na avaliação; causa ainda desconhecida" } });
  fireEvent.change(screen.getByRole("textbox", { name: /Evidências e referências/ }), { target: { value: "  Avaliação de campo 17/10\n\nLaudo demonstrativo 42  " } });
  fireEvent.submit(document.getElementById("acao-reproducao")!);
  await screen.findByText("Resposta perdida");
  fireEvent.submit(document.getElementById("acao-reproducao")!);
  await waitFor(() => expect(reqV4).toHaveBeenCalledTimes(2));
  const corpos = vi.mocked(reqV4).mock.calls.map(c => c[1]);
  expect(corpos[0]).toMatchObject({ causaClinica: { estado: "DESCONHECIDA", evidencias: ["Avaliação de campo 17/10", "Laudo demonstrativo 42"] } });
  expect(corpos[1]).toEqual(corpos[0]);
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "Motivo" })).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Registrar perda" }));
  expect((screen.getByRole("textbox", { name: /Evidências e referências/ }) as HTMLTextAreaElement).value).toBe("");
});

it("mantém chave no retry da perda e gera outra para a próxima intenção", async () => {
  vi.mocked(reqV4).mockRejectedValueOnce(new Error("Resposta perdida")).mockResolvedValue({});
  const painel: PainelReprodutivo = {animais: [{animalId:"a", brinco:"100",nome:null,situacao:"GESTANTE",partos:0,tentativasCiclo:1,gestacao:{id:"g",status:"VALIDO"},restricoes:[]}],tentativas:[],avaliacoes:[],partos:[],restricoes:[]};
  render(<AcoesReprodutivas painel={painel} podeLancar onMudou={vi.fn().mockResolvedValue(undefined)} />);
  const registrar = () => fireEvent.click(screen.getByRole("button", {name:"Registrar perda"}));
  const preencher = () => fireEvent.change(screen.getByRole("textbox", {name:"Motivo"}), {target:{value:"Perda confirmada"}});
  registrar(); preencher();
  fireEvent.submit(document.getElementById("acao-reproducao")!);
  await screen.findByText("Resposta perdida");
  fireEvent.submit(document.getElementById("acao-reproducao")!);
  await waitFor(() => expect(screen.queryByRole("textbox", {name:"Motivo"})).toBeNull());
  registrar(); preencher(); fireEvent.submit(document.getElementById("acao-reproducao")!);
  await waitFor(() => expect(reqV4).toHaveBeenCalledTimes(3));
  const corpos = vi.mocked(reqV4).mock.calls.map(c => c[1] as {chave:string});
  expect(corpos[0].chave).toBe(corpos[1].chave);
  expect(corpos[2].chave).not.toBe(corpos[1].chave);
});


it.each(["SEM_LACTACAO", "NAO_INFORMADA"] as const)("apresenta lactação %s como não informada", (situacaoProdutiva) => {
  const painel: PainelReprodutivo = { animais: [{ animalId: "a", brinco: "100", nome: null, situacao: "VAZIA", partos: 0, tentativasCiclo: 0, gestacao: null, restricoes: [], situacaoProdutiva }], tentativas: [], avaliacoes: [], partos: [], restricoes: [] };
  render(<AcoesReprodutivas painel={painel} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("Não informada")).toBeTruthy();
  expect(screen.queryByText("Seca")).toBeNull();
});

it("expõe o encerramento com peso opcional e a manutenção apenas para quem pode lançar", async () => {
  const painel: PainelReprodutivo = { animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [], lactacoes: [{ ...lactacaoSecagem, encerradaEm: null, vinculosPesagemSecagem: [] }] };
  render(<AcoesReprodutivas painel={painel} podeLancar onMudou={vi.fn()} propriedadeId={7} />);
  fireEvent.click(screen.getByRole("button", { name: "Encerrar lactação" }));
  expect(await screen.findByLabelText("Como deseja informar o peso?")).toBeTruthy();
});
it("leitura da lactação mostra peso e histórico sem permitir manutenção", () => {
  const painel: PainelReprodutivo = { animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [], lactacoes: [lactacaoSecagem] };
  render(<AcoesReprodutivas painel={painel} podeLancar={false} onMudou={vi.fn()} propriedadeId={7} />);
  expect(screen.getByText("512 kg")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Manter vínculo de peso" })).toBeNull();
});

it("gestação na ficha usa o vínculo completo do fato e separa a lactação", () => {
  const painel: PainelReprodutivo = { animais: [{ animalId: "a", brinco: "100", nome: null, situacao: "GESTANTE", partos: 1, tentativasCiclo: 1, gestacao: { id: "g", status: "VALIDO" }, restricoes: [], situacaoProdutiva: "LACTANTE", del: 12 }], tentativas: [{id:"t",animalId:"a",data:"2026-07-16",tipo:"IA",status:"VALIDO"}], avaliacoes: [{id:"e",animalId:"a",data:"2026-10-14",tipo:"RECONFIRMACAO",gestacaoId:"g",status:"VALIDO"}], partos: [], restricoes: [], gestacoes: [{id:"g",animalId:"a",status:"VALIDO",confirmadaEm:"2026-08-15",previsaoParto:"2027-04-25",tentativaId:"t"}] };
  const consultaGestacao = { hoje: "2027-04-25", abrirDetalhes: vi.fn(), abrirPerda: { current: null } };
  render(<AcoesReprodutivas modo="gestacao" animalId="a" painel={painel} propriedadeId={7}
    podeLancar={false} onMudou={vi.fn()} consultaGestacao={consultaGestacao}/>);
  expect(screen.getByRole("heading", { name: "Dados da gestação" })).toBeTruthy();
  expect(screen.getByText("Inseminação artificial · 16/07/2026")).toBeTruthy();
  expect(screen.getByText("14/10/2026")).toBeTruthy();
  expect(screen.getByText("15/08/2026")).toBeTruthy();
  expect(screen.getByText("25/04/2027")).toBeTruthy();
  expect(screen.getByText("Hoje")).toBeTruthy();
  expect(screen.queryByText("Lactante")).toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Detalhes da previsão" }));
  expect(consultaGestacao.abrirDetalhes).toHaveBeenCalledOnce();
  expect(consultaGestacao.abrirPerda.current).toBeNull();
});

it("preserva a previsão pendente na data da ficha mesmo se o fato já tiver uma revisão posterior", () => {
  const gestacao = { id: "g", animalId: "a", status: "VALIDO", previsaoParto: null };
  const painel: PainelReprodutivo = {
    animais: [{ animalId: "a", brinco: "100", nome: null, situacao: "GESTANTE", partos: 1,
      tentativasCiclo: 1, gestacao, restricoes: [] }],
    tentativas: [], avaliacoes: [], partos: [], restricoes: [],
    gestacoes: [{ ...gestacao, previsaoParto: "2027-04-25" }],
  };
  render(<AcoesReprodutivas modo="gestacao" animalId="a" painel={painel} podeLancar={false} onMudou={vi.fn()}
    consultaGestacao={{ hoje: "2026-10-14", abrirPerda: { current: null } }}/>);
  expect(screen.getByText("Pendente")).toBeTruthy();
  expect(screen.getByText("A definir")).toBeTruthy();
  expect(screen.queryByText("25/04/2027")).toBeNull();
});

it.each([
  ["2027-04-24", "Em atraso", "1 dia"],
  ["2027-04-26", "Falta", "1 dia"],
  ["2027-04-27", "Faltam", "2 dias"],
])("calcula o prazo de %s a partir da data da ficha", (previsaoParto, rotulo, valor) => {
  const painel: PainelReprodutivo = {
    animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [],
    gestacoes: [{ id: "g", animalId: "a", status: "VALIDO", previsaoParto }],
  };
  render(<AcoesReprodutivas modo="gestacao" animalId="a" painel={painel} podeLancar={false} onMudou={vi.fn()}
    consultaGestacao={{ hoje: "2027-04-25", abrirPerda: { current: null } }}/>);
  expect(screen.getByText(rotulo)).toBeTruthy();
  expect(screen.getByText(valor)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("distingue a tentativa ausente do vínculo fora do histórico e restaura o foco ao fechar", async () => {
  const painel: PainelReprodutivo = {
    animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [],
    gestacoes: [{ id: "g", animalId: "a", status: "VALIDO" }],
  };
  const props = { animalId: "a", podeLancar: true, onMudou: vi.fn(), propriedadeId: 7 };
  const { rerender } = render(<AcoesReprodutivas modo="gestacao" painel={painel} {...props}/>);
  expect(screen.getByText("Pendente")).toBeTruthy();
  expect(screen.getByText("A definir")).toBeTruthy();
  expect(screen.getAllByText("Não informada")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Detalhes da previsão" })).toBeNull();
  const vincular = screen.getByRole("button", { name: "Vincular tentativa" });
  fireEvent.click(vincular);
  const formulario = await screen.findByRole("dialog", { name: "Vincular tentativa" });
  expect(within(formulario).getByRole("button", { name: "Vincular tentativa" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(() => expect(document.activeElement).toBe(vincular));
  const gestacoes = [{ id: "g", animalId: "a", status: "VALIDO", temTentativaVinculada: true }];
  rerender(<AcoesReprodutivas modo="gestacao" painel={{ ...painel, gestacoes }} {...props}/>);
  expect(screen.getByText("Vínculo fora deste histórico")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Corrigir vínculo" })).toBeTruthy();
});

it("abre a perda pelo rodapé somente enquanto houver permissão e gestação em andamento", async () => {
  const painel: PainelReprodutivo = {
    animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [],
    gestacoes: [{ id: "g", animalId: "a", status: "VALIDO" }],
  };
  const abrirPerda = { current: null as (() => void) | null };
  const ficha = (podeLancar: boolean) => <>
    <AcoesReprodutivas modo="gestacao" painel={painel} animalId="a" podeLancar={podeLancar} onMudou={vi.fn()}
      consultaGestacao={{ hoje: "2027-04-25", abrirPerda }}/>
    <button onClick={() => abrirPerda.current?.()}>Registrar perda</button>
  </>;
  const { rerender } = render(ficha(true));
  const botao = screen.getByRole("button", { name: "Registrar perda" });
  botao.focus();
  fireEvent.click(botao);
  await screen.findByRole("dialog", { name: "Registrar perda gestacional" });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(() => expect(document.activeElement).toBe(botao));
  rerender(ficha(false));
  expect(abrirPerda.current).toBeNull();
});

it("permite editar a previsão diretamente, conferindo a data vigente", async () => {
  vi.mocked(reqV4).mockResolvedValue({});
  const painel: PainelReprodutivo = {
    animais: [{ animalId: "a", brinco: "100", nome: "Aurora", situacao: "GESTANTE", partos: 0, tentativasCiclo: 1, restricoes: [],
      gestacao: { id: "g", status: "VALIDO", confirmadaEm: "2026-08-15", previsaoParto: "2027-04-25", propriedadeId: 1 } }],
    tentativas: [], avaliacoes: [], partos: [], restricoes: [],
  };
  render(<AcoesReprodutivas modo="gestacao" animalId="a" painel={painel} propriedadeId={7}
    podeLancar onMudou={vi.fn().mockResolvedValue(undefined)}/>);
  expect(screen.queryByRole("button", { name: "Gerenciar gestação" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Editar previsão" }));
  await screen.findByRole("dialog", { name: "Editar previsão de parto" });
  fireEvent.change(screen.getByRole("textbox", { name: "Previsão (vazio remove a previsão)" }), { target: { value: "28/04/2027" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Motivo" }), { target: { value: "Confirmada por exame posterior" } });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(await screen.findByRole("dialog", { name: "Descartar alterações?" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
  expect(screen.getByRole("textbox", { name: "Motivo" })).toHaveProperty("value", "Confirmada por exame posterior");
  fireEvent.submit(document.getElementById("acao-reproducao")!);
  await waitFor(() => expect(reqV4).toHaveBeenCalledWith("/reproducao/gestacoes/g/previsao", {
    propriedadeId: 7, previsaoParto: "2027-04-28", previsaoAnteriorConferida: "2027-04-25",
    motivo: "Confirmada por exame posterior", origem: "CORRECAO",
  }));
});
it("lactação na Produção conserva desconhecimento e põe encerramento no menu autorizado", async () => {
  const painel: PainelReprodutivo = {animais:[],tentativas:[],avaliacoes:[],partos:[],restricoes:[],lactacoes:[{...lactacaoSecagem,animalId:"a",encerradaEm:null,vinculosPesagemSecagem:[]}]};
  render(<AcoesReprodutivas modo="lactacao" animalId="a" painel={painel} propriedadeId={7} podeLancar onMudou={vi.fn()}/>);
  expect(screen.getByText("Não informada")).toBeTruthy();
  expect(screen.queryByText("Seca")).toBeNull();
  fireEvent.keyDown(screen.getByRole("button",{name:"Gerenciar lactação"}),{key:"Enter"});
  expect((await screen.findByRole("menu")).classList.contains("z-[1300]")).toBe(true);
  fireEvent.click(await screen.findByRole("menuitem",{name:"Encerrar lactação"}));
  expect(await screen.findByLabelText("Como deseja informar o peso?")).toBeTruthy();
});

it("oculta gestação encerrada sem eliminar o histórico de perdas", () => {
  const painel: PainelReprodutivo = {
    animais: [], tentativas: [], avaliacoes: [], partos: [], restricoes: [],
    gestacoes: [{ id: "g", animalId: "a", status: "VALIDO", encerradaEm: "2026-10-24",
      tipoEncerramento: "PERDA", motivoEncerramento: "Perda confirmada na visita" }],
  };
  const abrirPerda = { current: null };
  render(<AcoesReprodutivas modo="gestacao" animalId="a" painel={painel} propriedadeId={7} podeLancar
    onMudou={vi.fn()} consultaGestacao={{ hoje: "2027-04-25", abrirPerda }}/>);
  expect(screen.queryByRole("heading", { name: "Dados da gestação" })).toBeNull();
  expect(screen.getByText("Histórico de perdas")).toBeTruthy();
  expect(screen.getByText("Perda confirmada na visita")).toBeTruthy();
  expect(abrirPerda.current).toBeNull();
});

it("traduz as restrições e permite antecipar um prazo vigente somente com permissão de lançamento", async () => {
  const restricao = { id: "r", tipo: "TEMPORARIA", acoes: ["IA","TE","COBERTURA","IATF"], motivo: "Reavaliar", data: "2025-01-01", ate: "2099-01-01", animalId: "a", propriedadeId: 1 };
  const painel: PainelReprodutivo = {
    animais: [{ animalId: "a", brinco: "100", nome: null, situacao: "VAZIA", partos: 0, tentativasCiclo: 0, restricoes: [restricao], gestacao: null }],
    tentativas: [], avaliacoes: [], partos: [], restricoes: [restricao],
  };
  const props = { animalId: "a", painel, propriedadeId: 1, onMudou: vi.fn().mockResolvedValue(undefined) };
  const { rerender } = render(<AcoesReprodutivas modo="restricoes" {...props} podeLancar={false}/>);
  expect(screen.getByText("Temporária")).toBeTruthy();
  expect(screen.getByText(/Inseminação artificial, Transferência de embrião, Cobertura, IATF/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Encerrar restrição" })).toBeNull();
  rerender(<AcoesReprodutivas modo="restricoes" {...props} podeLancar/>);
  vi.mocked(reqV4).mockResolvedValue({});
  fireEvent.click(screen.getByRole("button", { name: "Encerrar restrição" }));
  await screen.findByRole("dialog", { name: "Encerrar restrição" });
  fireEvent.change(screen.getByRole("textbox", { name: /Data do encerramento/ }), { target: { value: "01/01/2025" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Motivo" }), { target: { value: "Liberada no exame" } });
  fireEvent.submit(document.getElementById("acao-reproducao")!);
  await waitFor(() => expect(reqV4).toHaveBeenCalledWith("/reproducao/restricoes/r/encerramento", {
    propriedadeId: 1, data: "2025-01-01", motivo: "Liberada no exame",
  }));
});

it.each([true, false])("preserva vínculo da gestação ao editar, tentativa visível: %s", async visivel => {
 const painel: PainelReprodutivo = {animais:[{animalId:"a",brinco:"100",nome:null,situacao:"GESTANTE",partos:0,tentativasCiclo:1,gestacao:{id:"g",status:"VALIDO"},restricoes:[]}],tentativas:visivel?[{id:"t",animalId:"a",data:"2026-10-04",tipo:"IA",status:"VALIDO"}]:[],avaliacoes:[],partos:[],restricoes:[],gestacoes:[{id:"g",animalId:"a",status:"VALIDO",tentativaId:"t",previsaoParto:"2027-07-01"}]};
 render(<AcoesReprodutivas modo="gestacao" animalId="a" painel={painel} propriedadeId={7} podeLancar onMudou={vi.fn()}/>);
 fireEvent.click(screen.getByRole("button",{name:"Corrigir vínculo"}));
 expect((await screen.findByRole("combobox", { name: /Tentativa comprovada/ }) as HTMLSelectElement).value).toBe("t");
 if (!visivel) expect(screen.getAllByText("Vínculo atual fora deste histórico").length).toBeGreaterThan(0);
});

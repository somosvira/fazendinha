import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { exigeArea } from "../../middleware/permissao.js";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({ catalogo:vi.fn(), criarCatalogo:vi.fn(), obterContexto:vi.fn(), previaAvaliacao:vi.fn(), leitura: vi.fn(), escrita: vi.fn(), painel: vi.fn(), tentativa: vi.fn(), avaliacao: vi.fn(), detalheVisita: vi.fn(), sugestoes: vi.fn(), confirmar: vi.fn(), programacoes: vi.fn(), programar: vi.fn(), iniciar: vi.fn(), reprogramar: vi.fn(), executar: vi.fn(), agenda: vi.fn(), previaPlanner: vi.fn(), tarefaVisita: vi.fn(), emitir: vi.fn(), obterEmissao: vi.fn(), indicadores: vi.fn(), partos: vi.fn(), manejoAptidao: vi.fn(), pesoSecagem: vi.fn(), encerrarLactacao: vi.fn() }));
const reverterAbertura = vi.hoisted(() => vi.fn());
vi.mock("../../services/pecuaria/reproducao/lactacoes.js", async original => ({
  ...await original<typeof import("../../services/pecuaria/reproducao/lactacoes.js")>(), reverterAbertura,
}));
const reversao = vi.hoisted(() => ({ previa: vi.fn(), confirmar: vi.fn() }));
vi.mock("../../services/pecuaria/reproducao/reversao-gestacao.js", async original => ({
  ...await original<typeof import("../../services/pecuaria/reproducao/reversao-gestacao.js")>(),
  previaReversao: reversao.previa,
  reverterGestacao: reversao.confirmar,
}));
const configuracaoPrevisao = vi.hoisted(() => ({ obter: vi.fn(), salvar: vi.fn() }));
vi.mock("../../services/pecuaria/reproducao/previsao-parto.js", async original => ({
  ...await original<typeof import("../../services/pecuaria/reproducao/previsao-parto.js")>(),
  obterConfiguracaoPrevisaoPartoTx: configuracaoPrevisao.obter,
  salvarConfiguracaoPrevisaoParto: configuracaoPrevisao.salvar,
}));
vi.mock("../../services/pecuaria/reproducao/avaliacao-contextual.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/avaliacao-contextual.js")>(), catalogoAvaliacao:mocks.catalogo, criarCatalogoAvaliacao:mocks.criarCatalogo, obterAvaliacaoContextual:mocks.obterContexto }));
vi.mock("../../services/pecuaria/reproducao/manejo-aptidao.js", () => ({ consultarManejoAptidao: mocks.manejoAptidao }));
vi.mock("../../services/propriedade.js", async original => ({ ...await original<typeof import("../../services/propriedade.js")>(), resolverEscopoLeitura: mocks.leitura, resolverEscopoEscrita: mocks.escrita }));
vi.mock("../../services/pecuaria/reproducao/registros.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/registros.js")>(), painelReproducao: mocks.painel, criarTentativa: mocks.tentativa, criarAvaliacao: mocks.avaliacao, previaAvaliacaoContextual: mocks.previaAvaliacao, encerrarLactacao: mocks.encerrarLactacao }));
vi.mock("../../services/pecuaria/reproducao/visitas.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/visitas.js")>(), detalheVisita: mocks.detalheVisita, sugestoesVisita: mocks.sugestoes, confirmarAtividade: mocks.confirmar, tarefaParticipanteVisita: mocks.tarefaVisita }));
vi.mock("../../services/pecuaria/reproducao/iatf.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/iatf.js")>(), listarProgramacoes: mocks.programacoes, criarProgramacao: mocks.programar, iniciarParticipante: mocks.iniciar, reprogramarTarefa: mocks.reprogramar, executarTarefa: mocks.executar }));
vi.mock("../../services/pecuaria/reproducao/planner.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/planner.js")>(), consultarAgenda: mocks.agenda, previaGrupoPlanner: mocks.previaPlanner }));
vi.mock("../../services/pecuaria/reproducao/emissoes-relatorios.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/emissoes-relatorios.js")>(), criarEmissaoReprodutiva: mocks.emitir, obterEmissaoReprodutiva: mocks.obterEmissao }));
vi.mock("../../services/pecuaria/reproducao/indicadores.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/indicadores.js")>(), consultarIndicadoresReprodutivos: mocks.indicadores }));
vi.mock("../../services/pecuaria/reproducao/relatorio-partos.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/relatorio-partos.js")>(), emitirRelatorioPartos: mocks.partos }));
vi.mock("../../services/pecuaria/reproducao/peso-secagem.js", async original => ({ ...await original<typeof import("../../services/pecuaria/reproducao/peso-secagem.js")>(), manterPesoSecagem: mocks.pesoSecagem }));
import { rebanhoRouter } from "./rebanho.js";
import { PropriedadeError } from "../../services/propriedade.js";
import { RebanhoError } from "../../services/pecuaria/rebanho/regras.js";

const usuario: { id: number; dono: boolean; areas: string[]; flags: string[]; abas: string[] } = { id: 7, dono: false, areas: ["pecuaria"], flags: ["lancar"], abas: [] };
const app = (u: typeof usuario | null = usuario) => new Hono().use("*", async (c, next) => { if (u) c.set("usuario" as never, u as never); await next(); }).use("*", exigeArea("pecuaria")).route("/", rebanhoRouter);
const json = { "content-type": "application/json" };
const base = { chave: uid(1), animalId: uid(2), propriedadeId: 2, data: "2026-10-01" };
const payloadTentativa = { ...base, tipo: "IA", materialId: uid(3), origem: "DOCUMENTADA", justificativaSemOrigem: "Material documentado na ficha" };
const usuarioFinanceiro = { ...usuario, areas: ["pecuaria", "financeiro"], flags: ["lancar", "verValores"] };

beforeEach(() => {
  vi.resetAllMocks(); mocks.leitura.mockResolvedValue(2); mocks.escrita.mockResolvedValue(2);
  mocks.painel.mockResolvedValue({ animais: [], tentativas: [{ id: uid(1), quantidade: "1", valorProdutoAtribuido: "42.50", valorServicoAtribuido: "20" }] });
  mocks.tentativa.mockResolvedValue({ id: uid(1), quantidade: "1", valorProdutoAtribuido: "42.50", valorServicoAtribuido: "20" });
});

describe("V4: autorização e exposição de custos", () => {
  it("consulta e configura a previsão de parto por sítio com autorização e autoria", async () => {
    const rota = "/reproducao/configuracao-previsao-parto";
    const leitura = app({ ...usuario, flags: [] });
    const padrao = { duracaoGestacaoDias: 283, idadeEmbriaoReferenciaDias: 7 };
    configuracaoPrevisao.obter.mockResolvedValue(padrao);
    const resposta = await leitura.request(rota);
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual(padrao);
    expect(configuracaoPrevisao.obter).toHaveBeenCalledWith(expect.anything(), 2);

    const parametros = { duracaoGestacaoDias: 280, idadeEmbriaoReferenciaDias: 8 };
    const escrita = (corpo: typeof parametros) => ({
      method: "PUT", headers: json, body: JSON.stringify({ propriedadeId: 9, ...corpo }),
    });
    expect((await leitura.request(rota, escrita(parametros))).status).toBe(403);
    const rejeicao = await app().request(rota, escrita({ ...parametros, idadeEmbriaoReferenciaDias: 280 }));
    expect(rejeicao.status).toBe(422);
    expect(await rejeicao.json()).toMatchObject({ campo: "idadeEmbriaoReferenciaDias" });
    expect(configuracaoPrevisao.salvar).not.toHaveBeenCalled();

    mocks.escrita.mockResolvedValueOnce(9);
    configuracaoPrevisao.salvar.mockResolvedValueOnce(parametros);
    expect((await app().request(rota, escrita(parametros))).status).toBe(200);
    expect(mocks.escrita).toHaveBeenCalledWith(expect.anything(), 9);
    expect(configuracaoPrevisao.salvar).toHaveBeenCalledWith(9, parametros, 7);
  });

  it("protege catálogo e prévia e aplica escopo e autoria", async () => {
    const dados = { ...base, tipoExameId:uid(3), resultado:"NAO_AVALIADO", avaliacaoContextual:{catalogoId:uid(4),itens:[],condutas:[]} };
    const cat = { chave:uid(1), propriedadeId:2, tipoExameId:uid(3), versaoEsperada:0, itens:[{codigo:"APTIDAO",rotulo:"Aptidão",tipo:"APTIDAO",contextos:["NOVILHA"]}], condutas:[] };
    for (const [rota,corpo] of [["/reproducao/avaliacoes/contexto/catalogo",cat],["/reproducao/avaliacoes/contexto/previa",dados]] as const)
      expect((await app({...usuario,flags:[]}).request(rota,{method:"POST",headers:json,body:JSON.stringify(corpo)})).status).toBe(403);
    mocks.catalogo.mockResolvedValue({catalogo:null,sugeridos:[]});
    expect((await app().request("/reproducao/avaliacoes/contexto/catalogo?contexto=NOVILHA")).status).toBe(200);
    expect(mocks.catalogo).toHaveBeenCalledWith(2,"NOVILHA");
    mocks.obterContexto.mockResolvedValue({id:uid(5)});
    expect((await app().request(`/reproducao/avaliacoes/${uid(5)}/contexto`)).status).toBe(200);
    expect(mocks.obterContexto).toHaveBeenCalledWith(uid(5),2);
    mocks.criarCatalogo.mockResolvedValue({id:uid(4)});
    expect((await app().request("/reproducao/avaliacoes/contexto/catalogo",{method:"POST",headers:json,body:JSON.stringify(cat)})).status).toBe(403);
    expect((await app({...usuario,id:0,dono:true}).request("/reproducao/avaliacoes/contexto/catalogo",{method:"POST",headers:json,body:JSON.stringify(cat)})).status).toBe(403);
    expect(mocks.criarCatalogo).not.toHaveBeenCalled();
    expect((await app({...usuario,abas:["cadastros"]}).request("/reproducao/avaliacoes/contexto/catalogo",{method:"POST",headers:json,body:JSON.stringify(cat)})).status).toBe(201);
    expect(mocks.criarCatalogo).toHaveBeenCalledWith(expect.objectContaining({propriedadeId:2}),7);
    mocks.previaAvaliacao.mockResolvedValue({revisao:"a".repeat(64)});
    expect((await app().request("/reproducao/avaliacoes/contexto/previa",{method:"POST",headers:json,body:JSON.stringify(dados)})).status).toBe(200);
    expect(mocks.previaAvaliacao).toHaveBeenCalledWith(expect.objectContaining({propriedadeId:2}),7);
  });

  it("exige sessão e área, inclusive nas consultas", async () => {
    expect((await app(null).request("/reproducao")).status).toBe(401);
    expect((await app({ ...usuario, areas: ["estoque"] }).request("/reproducao")).status).toBe(403);
    expect(mocks.painel).not.toHaveBeenCalled();
  });
  it("bloqueia lançamento e confirmação coletiva sem a ação existente", async () => {
    const somenteLeitura = app({ ...usuario, flags: [] });
    for (const rota of ["/reproducao/tentativas", `/visitas/${uid(5)}/atividades/${uid(6)}/confirmacao`]) {
      expect((await somenteLeitura.request(rota, { method: "POST", headers: json, body: JSON.stringify(payloadTentativa) })).status).toBe(403);
    }
    expect(mocks.tentativa).not.toHaveBeenCalled(); expect(mocks.confirmar).not.toHaveBeenCalled();
  });
  it("expõe custos atribuídos na leitura e resposta de gravação para usuários de Pecuária", async () => {
    for (const u of [usuario, { ...usuario, flags: ["lancar", "verValores"] }, { ...usuario, areas: ["pecuaria", "financeiro"] }]) {
      const leitura = await app(u).request("/reproducao");
      expect(await leitura.json()).toMatchObject({ tentativas: [{ quantidade: "1", valorProdutoAtribuido: "42.50", valorServicoAtribuido: "20" }] });
      const escrita = await app(u).request("/reproducao/tentativas", { method: "POST", headers: json, body: JSON.stringify(payloadTentativa) });
      expect(escrita.status).toBe(201);
      expect(await escrita.json()).toMatchObject({ quantidade: "1", valorProdutoAtribuido: "42.50", valorServicoAtribuido: "20" });
    }
    expect(await (await app(usuarioFinanceiro).request("/reproducao")).json()).toMatchObject({ tentativas: [{ valorProdutoAtribuido: "42.50" }] });
  });
  it("impede atribuir ou limpar custo sem permissão, inclusive nos dados coletivos", async () => {
    for (const valorServicoAtribuido of [20, 0, null]) {
      expect((await app().request("/reproducao/tentativas", { method: "POST", headers: json, body: JSON.stringify({ ...payloadTentativa, valorServicoAtribuido }) })).status).toBe(403);
    }
    const item = { participanteId: uid(9), dados: { ...payloadTentativa, valorServicoAtribuido: 20 } };
    expect((await app().request(`/visitas/${uid(5)}/atividades/${uid(6)}/confirmacao`, { method: "POST", headers: json, body: JSON.stringify({ propriedadeId: 2, chave: uid(8), itens: [item] }) })).status).toBe(403);
    expect(mocks.tentativa).not.toHaveBeenCalled(); expect(mocks.confirmar).not.toHaveBeenCalled();
  });
  it.each([
    ["filas-manejo", "as filas de manejo"],
    ["partos-previstos", "os partos previstos"],
    ["regras-sanitarias", "as regras sanitárias"],
  ])("orienta a seleção do sítio para o recorte %s", async (recorte, consulta) => {
    mocks.leitura.mockResolvedValue(null);
    const resposta = await app().request("/reproducao?recorte=" + recorte);
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({
      code: "VALIDACAO", campo: "propriedadeId", error: `Selecione um sítio para consultar ${consulta}.`,
    });
    expect(mocks.painel).not.toHaveBeenCalled();
  });
  it("mantém a leitura consolidada do painel reprodutivo", async () => {
    mocks.leitura.mockResolvedValue(null);
    expect((await app().request("/reproducao")).status).toBe(200);
    expect(mocks.painel).toHaveBeenCalledWith(null, undefined);
  });
  it("transmite escopo resolvido e autoria ao serviço", async () => {
    await app().request("/reproducao/tentativas", { method: "POST", headers: json, body: JSON.stringify(payloadTentativa) });
    expect(mocks.escrita).toHaveBeenCalledWith(expect.anything(), 2);
    expect(mocks.tentativa).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 2, animalId: uid(2) }), 7);
    await app().request(`/reproducao/animais/${uid(2)}`);
    expect(mocks.painel).toHaveBeenCalledWith(2, uid(2));
  });
  it("mantém estado clínico transversal sem expor custo do sítio anterior", async () => {
    mocks.painel.mockResolvedValue({
      animais: [{ ultimaTentativa: { propriedadeId: 3, valorProdutoAtribuido: "999.00", valorServicoAtribuido: "20.00", data: "2026-01-01" } }],
      tentativas: [{ propriedadeId: 2, valorProdutoAtribuido: "0.00", valorServicoAtribuido: null }],
    });
    for (const u of [{ ...usuario, flags: [] }, usuarioFinanceiro]) {
      const resposta = await app(u).request(`/reproducao/animais/${uid(2)}`);
      expect(resposta.status).toBe(200);
      expect(await resposta.json()).toEqual({
        animais: [{ ultimaTentativa: { propriedadeId: 3, valorProdutoAtribuido: null, valorServicoAtribuido: null, data: "2026-01-01" } }],
        tentativas: [{ propriedadeId: 2, valorProdutoAtribuido: "0.00", valorServicoAtribuido: null }],
      });
    }
  });
  it("recusa escopo inválido antes da escrita e não expõe fato de outro sítio", async () => {
    mocks.escrita.mockRejectedValue(new PropriedadeError("ESCOPO_INVALIDO", "Sítio inválido"));
    expect((await app().request("/reproducao/tentativas", { method: "POST", headers: json, body: JSON.stringify(payloadTentativa) })).status).toBe(400);
    expect(mocks.tentativa).not.toHaveBeenCalled();
    mocks.detalheVisita.mockRejectedValue(new RebanhoError("NAO_ENCONTRADO", "Visita não encontrada neste sítio"));
    expect((await app().request(`/visitas/${uid(5)}`)).status).toBe(404);
    expect(mocks.detalheVisita).toHaveBeenCalledWith(uid(5), 2);
  });
  it("mascara snapshots aninhados de visitas e conserva anotações e quantidades", async () => {
    mocks.detalheVisita.mockResolvedValue({ atividades: [{ contexto: { valorTotal: "500" }, participantes: [{ rascunho: { quantidade: 1, valorServicoAtribuido: "30", anotacaoOriginal: "P+" } }] }] });
    expect(await (await app().request(`/visitas/${uid(5)}`)).json()).toEqual({ atividades: [{ contexto: { valorTotal: null }, participantes: [{ rascunho: { quantidade: 1, valorServicoAtribuido: "30", anotacaoOriginal: "P+" } }] }] });
  });
  it("protege custos nas programações e responde 404 para uma programação ausente no escopo", async () => {
    mocks.programacoes.mockResolvedValue([{ id: uid(4), participantes: [{ tarefas: [{ realizado: { quantidade: 1, valorServicoAtribuido: "30" } }] }] }]);
    const resposta = await app().request(`/reproducao/programacoes/${uid(4)}`);
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ participantes: [{ tarefas: [{ realizado: { quantidade: 1, valorServicoAtribuido: "30" } }] }] });
    expect(mocks.programacoes).toHaveBeenCalledWith(2, uid(4));
    mocks.programacoes.mockResolvedValue([]);
    expect((await app().request(`/reproducao/programacoes/${uid(4)}`)).status).toBe(404);
  });
  it("recusa resultados desconhecidos e lotes acima de 100 sem gravar", async () => {
    expect((await app().request("/reproducao/avaliacoes", { method: "POST", headers: json, body: JSON.stringify({ ...base, resultado: "IATFCL" }) })).status).toBe(422);
    expect(mocks.avaliacao).not.toHaveBeenCalled();
    const itens = Array.from({ length: 101 }, (_, i) => ({ participanteId: uid(100 + i), status: "NAO_ATENDIDO", motivo: "Animal ausente" }));
    expect((await app().request(`/visitas/${uid(5)}/atividades/${uid(6)}/confirmacao`, { method: "POST", headers: json, body: JSON.stringify({ propriedadeId: 2, chave: uid(8), itens }) })).status).toBe(422);
    expect(mocks.confirmar).not.toHaveBeenCalled();
  });
});

it("IATF aceita somente data nos quatro fluxos HTTP e preserva autoria e escopo", async()=>{
  for(const f of [mocks.programar,mocks.iniciar,mocks.reprogramar,mocks.executar])f.mockResolvedValue({id:uid(8)});
  const entradas = [
    {rota:"/reproducao/programacoes",corpo:{chave:uid(1),propriedadeId:2,protocoloId:uid(3),nome:"Programação",inicioPrevisto:"2026-10-01",animais:[{animalId:uid(2)}]}},
    {rota:`/reproducao/participantes-iatf/${uid(3)}/inicio`,corpo:{propriedadeId:2,inicioEfetivo:"2026-10-01"}},
    {rota:`/reproducao/tarefas-iatf/${uid(3)}/reprogramacao`,corpo:{propriedadeId:2,previstaEm:"2026-10-01",motivo:"Agenda revisada pela equipe"}},
    {rota:`/reproducao/tarefas-iatf/${uid(3)}/execucao`,corpo:{chave:uid(1),propriedadeId:2,realizadaEm:"2026-10-01",dados:{}}},
  ];
  for(const {rota,corpo} of entradas){
    const r=await app().request(rota,{method:"POST",headers:json,body:JSON.stringify(corpo)});
    expect(r.status).toBeLessThan(300);
  }
  expect(mocks.programar).toHaveBeenCalledWith(expect.objectContaining({inicioPrevisto:"2026-10-01",propriedadeId:2}),7);
  expect(mocks.iniciar).toHaveBeenCalledWith(uid(3),2,"2026-10-01",7,undefined);
  expect(mocks.executar).toHaveBeenCalledWith(uid(3),expect.objectContaining({realizadaEm:"2026-10-01",propriedadeId:2}),7);
});

describe("manejo: consultas disponíveis ao leitor e emissão autorizada", () => {
  it("consulta planner, tarefa futura específica, indicadores e partos sem lançar", async () => {
    const leitor = app({ ...usuario, flags: [] });
    mocks.previaPlanner.mockResolvedValue({ total: 1, animais: [] });
    mocks.tarefaVisita.mockResolvedValue({ origem: "REPRODUTIVA", tarefa: { valorServicoAtribuido: 42, quantidade: 1 } });
    mocks.indicadores.mockResolvedValue({ periodos: [] });
    mocks.partos.mockResolvedValue({ partos: [] });
    const grupo = { origem: "PROTOCOLO", identidade: "a".repeat(64) };
    const consulta = new URLSearchParams({ grupo: JSON.stringify(grupo), propriedadeId: "999", data: "2026-10-14" });
    expect((await leitor.request(`/visitas/planner/previa?${consulta}`)).status).toBe(200);
    expect(mocks.previaPlanner).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 2, grupo }));
    const tarefa = await leitor.request(`/visitas/${uid(1)}/participantes/${uid(2)}/tarefa?propriedadeId=999`);
    expect(tarefa.status).toBe(200);
    expect(await tarefa.json()).toMatchObject({ tarefa: { valorServicoAtribuido: 42, quantidade: 1 } });
    expect(mocks.tarefaVisita).toHaveBeenCalledWith(uid(1), uid(2), 2);
    expect((await leitor.request("/reproducao/indicadores?inicio=2026-01-01&fim=2026-01-21&corte=2026-03-01")).status).toBe(200);
    expect((await leitor.request("/reproducao/relatorios/partos?inicio=2026-01-01&fim=2026-01-21")).status).toBe(200);
  });
  it("recusa prévia malformada e protege snapshots por sítio sem recalcular", async () => {
    expect((await app().request("/visitas/planner/previa?data=2026-10-14&grupo=%7B")).status).toBe(422);
    expect(mocks.previaPlanner).not.toHaveBeenCalled();
    mocks.obterEmissao.mockRejectedValue(new RebanhoError("NAO_ENCONTRADO", "Emissão não encontrada neste sítio"));
    expect((await app({ ...usuario, flags: [] }).request(`/reproducao/relatorios/emissoes/${uid(8)}`)).status).toBe(404);
    expect(mocks.obterEmissao).toHaveBeenCalledWith(uid(8), 2);
    expect(mocks.indicadores).not.toHaveBeenCalled(); expect(mocks.partos).not.toHaveBeenCalled();
  });
  it("salvar emissão exige lançamento, autoria e escopo de escrita", async () => {
    const body = { chave: uid(3), propriedadeId: 2, tipo: "PARTOS", filtros: { inicio: "2026-01-01", fim: "2026-01-21" } };
    const request = { method: "POST", headers: json, body: JSON.stringify(body) };
    expect((await app({ ...usuario, flags: [] }).request("/reproducao/relatorios/emissoes", request)).status).toBe(403);
    expect(mocks.emitir).not.toHaveBeenCalled();
    mocks.emitir.mockResolvedValue({ id: uid(8) });
    expect((await app().request("/reproducao/relatorios/emissoes", request)).status).toBe(201);
    expect(mocks.emitir).toHaveBeenCalledWith(body, 7);
  });
});

describe("agenda e seleção livre autorizadas",()=>{
 it("mantém agenda exclusiva em consulta de leitura",async()=>{
  mocks.agenda.mockResolvedValue({grupos:[],totalGrupos:0,totais:{animaisUnicos:0,procedimentos:0}});
  const r=await app({...usuario,flags:[]}).request("/visitas/agenda?data=2026-10-14");expect(r.status).toBe(200);expect(mocks.agenda).toHaveBeenCalledWith(expect.objectContaining({propriedadeId:2,data:"2026-10-14"}));
 });
 it("prévia livre é leitura mesmo com POST e nunca aceita outro sítio",async()=>{
  const grupo={origem:"LIVRE",nome:"Grupo teste",tipo:"AVALIACAO_REPRODUTIVA",criterios:{versao:2,todas:[],qualquer:[],ordenacao:[{campo:"BRINCO",direcao:"ASC"}],politicaDesconhecidos:"EXCLUIR"}};
  mocks.previaPlanner.mockResolvedValue({total:0,animais:[]});const leitor=app({...usuario,flags:[]});
  expect((await leitor.request("/visitas/selecoes/previa",{method:"POST",headers:json,body:JSON.stringify({propriedadeId:2,data:"2026-10-14",grupo})})).status).toBe(200);
  expect(mocks.escrita).not.toHaveBeenCalled();mocks.previaPlanner.mockClear();
  expect((await leitor.request("/visitas/selecoes/previa",{method:"POST",headers:json,body:JSON.stringify({propriedadeId:3,data:"2026-10-14",grupo})})).status).toBe(422);expect(mocks.previaPlanner).not.toHaveBeenCalled();
  expect((await app(null).request("/visitas/selecoes/previa",{method:"POST",headers:json,body:"{}"})).status).toBe(401);
 });
});

it("participações da ficha exigem animal válido e sessão, aplicam escopo e apresentam custos atribuídos", async () => {
  const caminho = `/reproducao/participacoes?animalId=${uid(2)}`;
  expect((await app(null).request(caminho)).status).toBe(401);
  expect((await app({ ...usuario, areas: ["estoque"] }).request(caminho)).status).toBe(403);
  expect((await app().request("/reproducao/participacoes?animalId=invalido")).status).toBe(422);
  expect(mocks.programacoes).not.toHaveBeenCalled();
  mocks.programacoes.mockResolvedValue([{ id:uid(4),participantes:[{animalId:uid(2),tarefas:[{realizadoSnapshot:{valorServicoAtribuido:"30"}}]}] }]);
  const resposta = await app().request(caminho);
  expect(resposta.status).toBe(200);
  expect(mocks.programacoes).toHaveBeenCalledWith(2,undefined,uid(2));
  expect(await resposta.json()).toMatchObject([{participantes:[{tarefas:[{realizadoSnapshot:{valorServicoAtribuido:"30"}}]}]}]);
});

it("reversão exige autoria, autorização, motivo e a chave de reenvio", async () => {
  const caminho = `/reproducao/lactacoes/${uid(3)}/reversao-abertura`;
  const input = { chave: uid(1), animalId: uid(2), propriedadeId: 9, motivo: "Matriz sem abertura confirmada" };
  const pedido = (dados: object) => ({ method: "POST", headers: json, body: JSON.stringify(dados) });
  expect((await app(null).request(caminho, pedido(input))).status).toBe(401);
  expect((await app({ ...usuario, flags: [] }).request(caminho, pedido(input))).status).toBe(403);
  expect((await app().request(caminho, pedido({ ...input, motivo: "  " }))).status).toBe(422);
  expect((await app().request(caminho, pedido({ ...input, chave: undefined }))).status).toBe(422);
  expect(reverterAbertura).not.toHaveBeenCalled();
  reverterAbertura.mockResolvedValue({ id: uid(3), revertida: true });
  expect((await app().request(caminho, pedido(input))).status).toBe(200);
  expect(mocks.escrita).toHaveBeenCalledWith(expect.anything(), 9);
  expect(reverterAbertura).toHaveBeenCalledWith(uid(3), { ...input, propriedadeId: 2 }, 7);
});

describe("peso da secagem: rota e contrato autorizado", () => {
  const caminho = `/reproducao/lactacoes/${uid(2)}/peso-secagem`;
  const input = { chave: uid(1), propriedadeId: 2, motivo: "Vincular peso conferido no encerramento", pesoSecagem: { acao: "VINCULAR", pesagemId: uid(3) } };
  it("conserva sessão/área/lançar, escopo e autoria reais no envelope", async () => {
    expect((await app(null).request(caminho,{method:"POST",headers:json,body:JSON.stringify(input)})).status).toBe(401);
    expect((await app({...usuario,flags:[]}).request(caminho,{method:"POST",headers:json,body:JSON.stringify(input)})).status).toBe(403);
    expect(mocks.pesoSecagem).not.toHaveBeenCalled();
    mocks.pesoSecagem.mockResolvedValue({id:uid(2),vinculosPesagemSecagem:[]});
    expect((await app().request(caminho,{method:"POST",headers:json,body:JSON.stringify(input)})).status).toBe(200);
    expect(mocks.pesoSecagem).toHaveBeenCalledWith(uid(2),expect.objectContaining(input),7);
  });
  it("valida chave e preserva conflito de associação como 409", async () => {
    expect((await app().request(caminho,{method:"POST",headers:json,body:JSON.stringify({...input,chave:undefined})})).status).toBe(422);
    expect(mocks.pesoSecagem).not.toHaveBeenCalled();
    mocks.pesoSecagem.mockRejectedValue(new RebanhoError("CONFLITO","Outro peso ativo neste encerramento","pesoSecagem"));
    expect((await app().request(caminho,{method:"POST",headers:json,body:JSON.stringify(input)})).status).toBe(409);
  });
  it("encaminha a hora local de secagem quando informada", async () => {
    mocks.encerrarLactacao.mockResolvedValue({id:uid(2)});
    const body = JSON.stringify({ ...input, data: "2026-10-20", horario: "11:59" });
    const r = await app().request(`/reproducao/lactacoes/${uid(2)}/encerramento`, { method:"POST", headers:json, body });
    expect(r.status).toBe(200);
    expect(mocks.encerrarLactacao).toHaveBeenCalledWith(uid(2), 2, "2026-10-20", input.motivo, 7, expect.objectContaining({ horario: "11:59" }));
  });
  it("encerramento encaminha a opção opcional de peso e a chave sem mudar sua identidade", async () => {
    mocks.encerrarLactacao.mockResolvedValue({id:uid(2)});
    const r=await app().request(`/reproducao/lactacoes/${uid(2)}/encerramento`,{method:"POST",headers:json,body:JSON.stringify({...input,data:"2026-10-20"})});
    expect(r.status).toBe(200);
    expect(mocks.encerrarLactacao).toHaveBeenCalledWith(uid(2),2,"2026-10-20",input.motivo,7,{chave:uid(1),pesoSecagem:input.pesoSecagem});
  });
});

it("consulta filas de aptidão no sítio autorizado, sem exigir lançamento e com data válida", async () => {
  mocks.leitura.mockResolvedValue(2);
  mocks.manejoAptidao.mockResolvedValue({ propriedadeId: 2, dataReferencia: "2026-10-29", itens: [] });
  const resposta = await app({ ...usuario, flags: [] }).request("/reproducao/filas-aptidao?data=2026-10-29&propriedadeId=999");
  expect(resposta.status).toBe(200);
  expect(mocks.manejoAptidao).toHaveBeenCalledWith(2, "2026-10-29");
  expect((await app().request("/reproducao/filas-aptidao?data=invalida")).status).toBe(422);
});

it.each([
  ["lista", "/reproducao/programacoes", undefined],
  ["detalhe", `/reproducao/programacoes/${uid(4)}`, uid(4)],
  ["participações", `/reproducao/participacoes?animalId=${uid(2)}`, undefined],
] as const)("%s protege referências financeiras do modelo e mantém dados operacionais", async (_nome, caminho, programacaoId) => {
  const referencia = { servico: { valorUnitario: "123.45", unidade: "POR_ATENDIMENTO", origem: "Tabela", data: "2026-01-01" } };
  const registro = { id: uid(4), propriedadeId: 2, protocolo: { id: uid(5), etapas: [{ nome: "Aplicação", planoAplicacao: { dose: "2", unidadeDose: "ML" }, referenciasCusto: referencia }] }, participantes: [{ animalId: uid(2), tarefas: [{ planejadoSnapshot: { etapa: { referenciasCusto: referencia, nome: "Dose" } }, realizadoSnapshot: { resultado: "POSITIVO", valorServicoAtribuido: "30" } }] }] };
  mocks.programacoes.mockResolvedValue([registro]);
  for (const [u, financeiro] of [[usuario, false], [usuarioFinanceiro, true]] as const) {
    const resposta = await app(u).request(caminho);
    expect(resposta.status).toBe(200);
    const corpo = await resposta.json();
    const item = programacaoId ? corpo : corpo[0];
    expect(item).toMatchObject({ id: uid(4), protocolo: { etapas: [{ nome: "Aplicação", planoAplicacao: { dose: "2", unidadeDose: "ML" } }] }, participantes: [{ animalId: uid(2), tarefas: [{ planejadoSnapshot: { etapa: { nome: "Dose" } }, realizadoSnapshot: { resultado: "POSITIVO", valorServicoAtribuido: "30" } }] }] });
    expect(JSON.stringify(item).includes("123.45")).toBe(financeiro);
    expect("referenciasCusto" in item.protocolo.etapas[0]).toBe(financeiro);
    expect("referenciasCusto" in item.participantes[0].tarefas[0].planejadoSnapshot.etapa).toBe(financeiro);
  }
  if (_nome === "participações") expect(mocks.programacoes).toHaveBeenCalledWith(2, undefined, uid(2));
  else if (programacaoId) expect(mocks.programacoes).toHaveBeenCalledWith(2, programacaoId);
  else expect(mocks.programacoes).toHaveBeenCalledWith(2);
});

it("protege o planejamento de tarefa reprodutiva na visita sem alterar a sanitária", async () => {
  const tarefa = { id: uid(5), planejadoSnapshot: { etapa: { nome: "Aplicação", referenciasCusto: { servico: { valorUnitario: "123.45" } } } }, quantidade: "2" };
  const caminho = `/visitas/${uid(1)}/participantes/${uid(2)}/tarefa`;
  for (const origem of ["REPRODUTIVA", "SANITARIA"] as const) for (const [u, podeVer] of [[usuario, false], [usuarioFinanceiro, true]] as const) {
    mocks.tarefaVisita.mockResolvedValue({ origem, tarefa });
    const resposta = await app(u).request(caminho);
    expect(resposta.status).toBe(200);
    const corpo = await resposta.json();
    expect(corpo.tarefa).toMatchObject({ id: uid(5), quantidade: "2", planejadoSnapshot: { etapa: { nome: "Aplicação" } } });
    expect(JSON.stringify(corpo).includes("123.45")).toBe(origem === "SANITARIA" || podeVer);
  }
});

it.each([
  ["reprogramação", "reprogramacao", { propriedadeId: 2, previstaEm: "2026-10-01", motivo: "Agenda revisada pela equipe" }, mocks.reprogramar],
  ["execução", "execucao", { chave: uid(1), propriedadeId: 2, realizadaEm: "2026-10-01", dados: {} }, mocks.executar],
] as const)("%s de tarefa reprodutiva protege referência e preserva snapshot", async (_descricao, acao, entrada, servico) => {
  servico.mockResolvedValue({ id: uid(4), planejadoSnapshot: { etapa: { nome: "IA", referenciasCusto: { servico: { valorUnitario: "123.45" } } } } });
  for (const [u, financeiro] of [[usuario, false], [usuarioFinanceiro, true]] as const) {
    const resposta = await app(u).request(`/reproducao/tarefas-iatf/${uid(4)}/${acao}`, { method: "POST", headers: json, body: JSON.stringify(entrada) });
    expect(resposta.status).toBe(200);
    const corpo = await resposta.json();
    expect(corpo).toMatchObject({ id: uid(4), planejadoSnapshot: { etapa: { nome: "IA" } } });
    expect(JSON.stringify(corpo).includes("123.45")).toBe(financeiro);
  }
});

it("visita oculta apenas a referência do snapshot reprodutivo para quem não vê valores", async () => {
  const referencia = { servico: { valorUnitario: "123.45" } };
  const tarefaPlanejada = (origem: string) => ({ origem, tarefa: { planejadoSnapshot: { etapa: { nome: "Dose", referenciasCusto: referencia } } } });
  mocks.detalheVisita.mockResolvedValue({ atividades: [{ participantes: [{ snapshot: { tarefaPlanejada: tarefaPlanejada("REPRODUTIVA") } }, { snapshot: { tarefaPlanejada: tarefaPlanejada("SANITARIA") } }] }] });
  for (const [u, autorizado] of [[usuario, false], [usuarioFinanceiro, true]] as const) {
    const resposta = await app(u).request(`/visitas/${uid(5)}`);
    expect(resposta.status).toBe(200);
    const itens = (await resposta.json()).atividades[0].participantes;
    const repro = itens[0].snapshot.tarefaPlanejada.tarefa.planejadoSnapshot.etapa;
    const sanitaria = itens[1].snapshot.tarefaPlanejada.tarefa.planejadoSnapshot.etapa;
    expect(repro.nome).toBe("Dose");
    expect("referenciasCusto" in repro).toBe(autorizado);
    expect(sanitaria.referenciasCusto).toEqual(referencia);
  }
});

it("sugestões da visita protegem versões e tarefas reprodutivas sem ocultar a parte sanitária", async () => {
  const referencia = { servico: { valorUnitario: "123.45" } };
  mocks.sugestoes.mockResolvedValue({ protocolosIatf: [{ etapas: [{ referenciasCusto: referencia }] }], tarefasIatf: [{ planejadoSnapshot: { etapa: { referenciasCusto: referencia, nome: "IA" } } }], protocolosSanitarios: [{ etapas: [{ referenciasCusto: referencia }] }] });
  for (const [u, autorizado] of [[usuario, false], [usuarioFinanceiro, true]] as const) {
    const resposta = await app(u).request("/visitas/sugestoes?data=2026-10-01");
    expect(resposta.status).toBe(200);
    const corpo = await resposta.json();
    expect("referenciasCusto" in corpo.protocolosIatf[0].etapas[0]).toBe(autorizado);
    expect("referenciasCusto" in corpo.tarefasIatf[0].planejadoSnapshot.etapa).toBe(autorizado);
    expect(corpo.tarefasIatf[0].planejadoSnapshot.etapa.nome).toBe("IA");
    expect(corpo.protocolosSanitarios[0].etapas[0].referenciasCusto).toEqual(referencia);
  }
});

describe("Reversão da gestação", () => {
  const rota = `/reproducao/gestacoes/${uid(15)}/reversao`;
  const previa = { propriedadeId: 2, destino: "RESTAURAR" };
  const confirmar = { ...previa, chave: uid(41), fingerprint: "a".repeat(64),
    motivo: "Erro de lançamento", justificativa: "Registrado na ficha incorreta" };
  const post = (dados: object) => ({ method: "POST", headers: json, body: JSON.stringify(dados) });

  it.each([["/previa", previa], ["", confirmar]] as const)("protege área, sessão e permissão de lançamento em %s", async (url, dados) => {
    expect((await app(null).request(rota + url, post(dados))).status).toBe(401);
    expect((await app({ ...usuario, flags: [] }).request(rota + url, post(dados))).status).toBe(403);
    expect((await app({ ...usuario, areas: [] }).request(rota + url, post(dados))).status).toBe(403);
    expect(reversao.previa).not.toHaveBeenCalled();
    expect(reversao.confirmar).not.toHaveBeenCalled();
  });

  it("confere o sítio e encaminha a autoria nas duas etapas", async () => {
    mocks.escrita.mockResolvedValue(8);
    reversao.previa.mockResolvedValue({ impedimentos: [] });
    reversao.confirmar.mockResolvedValue({ situacaoDepois: "VAZIA" });
    expect((await app().request(rota + "/previa", post(previa))).status).toBe(200);
    expect(reversao.previa).toHaveBeenCalledWith(uid(15), { ...previa, propriedadeId: 8 }, 7);
    expect((await app().request(rota, post(confirmar))).status).toBe(200);
    expect(reversao.confirmar).toHaveBeenCalledWith(uid(15), { ...confirmar, propriedadeId: 8 }, 7);
  });

  it("rejeita confirmação sem conferência, sem justificativa ou sem data do negativo", async () => {
    for (const dados of [previa, { ...confirmar, justificativa: " " }, { ...confirmar, destino: "VAZIA" }]) {
      expect((await app().request(rota, post(dados))).status).toBe(422);
    }
    expect(reversao.confirmar).not.toHaveBeenCalled();
  });
});

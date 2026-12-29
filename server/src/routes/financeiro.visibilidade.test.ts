import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ obter: vi.fn(), listar: vi.fn(), criar: vi.fn(), transacao: vi.fn(), transferencia: vi.fn(), estornar: vi.fn(), modos: vi.fn(), sitios: vi.fn(), configuracoes: vi.fn(), parceiros: vi.fn(), gerenciais: vi.fn(), categorias: vi.fn(), produtos: vi.fn(), leitura: vi.fn(), escrita: vi.fn(), rascunho: vi.fn(), descartar: vi.fn() }));
vi.mock("../db.js", () => ({ prisma: { propriedade: { findMany: mocks.sitios } } }));
vi.mock("../services/financeiro/operacoes.js", () => ({ envolveAnimais: () => false, contarAnimaisOperacao: async () => 0, obterOperacao: mocks.obter, listarOperacoes: mocks.listar, criarOperacao: mocks.criar, criarTransacaoAvulsa: mocks.transacao, transferir: mocks.transferencia, estornarTransacao: mocks.estornar }));
vi.mock("../services/financeiro/configuracao-gastos.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/financeiro/configuracao-gastos.js")>(), listarModosFinanceiros: mocks.modos,
}));
vi.mock("../services/financeiro/contas.js", () => ({ listarContas: mocks.configuracoes }));
vi.mock("../services/financeiro/parceiros.js", () => ({ listarParceiros: mocks.parceiros }));
vi.mock("../services/financeiro/cadastros-gerenciais.js", () => ({ listarCadastrosGerenciais: mocks.gerenciais, listarCategoriasVisaoGeral: mocks.categorias }));
vi.mock("../services/estoque/produtos.js", () => ({ listarProdutosCadastro: mocks.produtos }));
vi.mock("../services/financeiro/rascunhos.js", () => ({ lerPreviaRascunho: async () => ({ envolveAnimais: false, animais: 0 }), obterRascunho: mocks.rascunho, descartarRascunho: mocks.descartar }));
vi.mock("../services/propriedade.js", () => ({ resolverEscopoLeitura: mocks.leitura, resolverEscopoEscrita: mocks.escrita, exigirSitioDocumentoFinanceiro: mocks.escrita, sitioLeituraRascunho: mocks.leitura, escopoInformado: () => null }));
import { SaldoNegativoError } from "../services/financeiro/saldo-negativo.js";
import { financeiroRouter } from "./financeiro.js";
import { uid } from "../lib/uid.fixture.js";
const op = { id: uid(1), tipo: "COMPRA_ESTOQUE", valorTotal: "987.65", itens: [{ quantidade: "2", valorUnitario: "987.65", valorTotal: "987.65" }], movimentosEstoque: [{ origem: "COMPRA", quantidade: "2", custoUnitario: "987.65", valorTotal: "987.65" }], compromissos: [], transacoes: [] };
function app(flags: string[] = [], dono = false, areas = ["financeiro"], abas = ["relatorio"]) { return new Hono().use("*", async (c, next) => { c.set("usuario" as never, { id: 7, dono, areas, flags, abas, status: "ATIVO" } as never); await next(); }).route("/", financeiroRouter); }
beforeEach(() => { vi.clearAllMocks(); mocks.obter.mockResolvedValue(op); mocks.listar.mockResolvedValue([op]); mocks.leitura.mockResolvedValue(3); mocks.modos.mockResolvedValue({ 3: "CONTAS" }); mocks.escrita.mockResolvedValue(3); mocks.configuracoes.mockResolvedValue([{ id: "conta", saldoAbertura: "987.65", saldoAtual: "987.65", temMovimentos: true }]); mocks.parceiros.mockResolvedValue([]); mocks.gerenciais.mockResolvedValue({}); mocks.produtos.mockResolvedValue([]); mocks.criar.mockResolvedValue(op); });
describe("perfis e escopo dos DTOs financeiros", () => {
  it("retorna cobertura vazia e nenhum rascunho antes do primeiro sítio", async () => {
    mocks.leitura.mockResolvedValueOnce(null);
    mocks.sitios.mockResolvedValueOnce([]);
    const api = app(["verValores"]);
    const cobertura = await api.request("/financeiro/configuracao-gastos/cobertura");
    expect(cobertura.status).toBe(200);
    expect(await cobertura.json()).toEqual({ modosPorPropriedade: {}, modosHistoricos: {} });
    const r = await api.request("/financeiro/operacoes/rascunho");
    expect(r.status).toBe(200);
    expect(await r.json()).toBeNull();
    expect(mocks.rascunho).not.toHaveBeenCalled();
    expect(mocks.escrita).not.toHaveBeenCalled();
  });
  it("separa a cobertura do histórico da operacional em uma única leitura", async () => {
    mocks.sitios.mockResolvedValueOnce([
      { id: 1, ativo: false, modoFinanceiro: "CONTAS" }, { id: 3, ativo: true, modoFinanceiro: "GASTOS" },
    ]);
    const resposta = await app(["verValores"]).request("/financeiro/configuracao-gastos/cobertura");
    expect(await resposta.json()).toEqual({ modosPorPropriedade: { 3: "GASTOS" }, modosHistoricos: { 1: "CONTAS" } });
    expect(mocks.sitios).toHaveBeenCalledTimes(1);
    expect(mocks.sitios).toHaveBeenCalledWith({
      where: { OR: [{ ativo: true }, { relatoriosFinanceiros: { some: {} } }] },
      select: { id: true, ativo: true, modoFinanceiro: true },
    });
    expect(mocks.modos).not.toHaveBeenCalled();
  });
  it.each([
    { flags: [], areas: ["financeiro"], abas: ["relatorio"] },
    { flags: ["verValores"], areas: ["financeiro"], abas: [] },
    { flags: ["verValores"], areas: ["pecuaria"], abas: ["relatorio"] },
  ])("preserva apenas sítios ativos sem permissão para o histórico ($flags, $areas, $abas)", async ({ flags, areas, abas }) => {
    const resposta = await app(flags, false, areas, abas).request("/financeiro/configuracao-gastos/cobertura");
    expect(await resposta.json()).toEqual({ modosPorPropriedade: { 3: "CONTAS" } });
    expect(mocks.sitios).not.toHaveBeenCalled();
  });
  it("consulta o rascunho no sítio resolvido para o próprio usuário", async () => {
    mocks.rascunho.mockResolvedValueOnce(null);
    const r = await app(["verValores"]).request("/financeiro/operacoes/rascunho");
    expect(r.status).toBe(200);
    expect(mocks.rascunho).toHaveBeenCalledWith(3, 7);
  });
  it.each(["", `/documentos/${uid(11)}`])("orienta o cadastro sem descartar o rascunho ou anexo sem sítio em %s", async sufixo => {
    mocks.escrita.mockRejectedValueOnce(Object.assign(new Error("Cadastre um sítio antes de continuar."), { code: "ESCOPO_INVALIDO" }));
    const resposta = await app(["verValores", "lancar"]).request(`/financeiro/operacoes/rascunho${sufixo}`, { method: "DELETE" });
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ code: "ESCOPO_INVALIDO", error: expect.stringContaining("Cadastre um sítio") });
    expect(mocks.rascunho).not.toHaveBeenCalled();
    expect(mocks.descartar).not.toHaveBeenCalled();
  });
  it.each([{ flags: [], dono: false, areas: ["financeiro"], visivel: false }, { flags: ["verValores"], dono: false, areas: ["pecuaria"], visivel: false }, { flags: ["verValores"], dono: false, areas: ["financeiro"], visivel: true }, { flags: [], dono: true, areas: [], visivel: true }])("lista/detalhe respeitam perfil $visivel e sítio", async ({ flags, dono, areas, visivel }) => {
    const api = app(flags, dono, areas);
    const detalhe = await (await api.request(`/financeiro/operacoes/${uid(1)}`)).json();
    expect(detalhe.valorTotal).toBe(visivel ? "987.65" : null);
    expect(detalhe.itens[0].quantidade).toBe("2");
    expect(detalhe.itens[0].valorUnitario).toBe(visivel ? "987.65" : null);
    expect(mocks.obter).toHaveBeenCalledWith(uid(1), 3, visivel, visivel);
    expect((await (await api.request("/financeiro/operacoes")).json())[0].valorTotal).toBe(visivel ? "987.65" : null);
    expect(mocks.listar).toHaveBeenCalledWith(3, undefined, undefined, visivel, visivel);
  });
  it("exige destino para o avulso sem conta no consolidado e rejeita sítios divergentes", async () => {
    const entrada = { tipo: "PAGAMENTO", valor: 50, data: "2026-09-10", descricao: "Frete" };
    const registrar = (dados: typeof entrada & { propriedadeId?: number }) => app(["lancar"]).request("/financeiro/transacoes", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(dados),
    });
    mocks.leitura.mockResolvedValueOnce(null);
    expect((await registrar(entrada)).status).toBe(422);
    mocks.leitura.mockResolvedValueOnce(3);
    expect((await registrar({ ...entrada, propriedadeId: 4 })).status).toBe(422);
    expect(mocks.transacao).not.toHaveBeenCalled();
    mocks.leitura.mockResolvedValueOnce(4);
    mocks.transacao.mockResolvedValue({ id: uid(4), movimentos: [] });
    expect((await registrar(entrada)).status).toBe(201);
    expect(mocks.transacao).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 4 }));
  });
  it.each([false, true])("protege o saldo e a última operação da conta no catálogo conforme verValores=%s", async (verValores) => {
    const ultimaOperacao = { propriedadeId: 2, descricao: "Pagamento da ração", tipo: "PAGAMENTO", data: "2026-09-10" };
    const conta = { id: "conta", saldoAbertura: "0", saldoAtual: "50", temMovimentos: true, ultimaOperacao };
    mocks.configuracoes.mockResolvedValue([conta]);
    const r = await (await app(verValores ? ["verValores"] : []).request("/financeiro/configuracoes")).json();
    expect(r.modosPorPropriedade).toEqual({ 3: "CONTAS" });
    expect(r.contas).toEqual([verValores ? conta : { ...conta, saldoAbertura: null, saldoAtual: null, ultimaOperacao: null }]);
    expect(mocks.configuracoes).toHaveBeenCalledWith(3, true, verValores);
  });
  it.each([
    { query: "", listaLegada: true, cadastra: true },
    { query: "?produtos=cadastro", listaLegada: false, cadastra: true },
    { query: "?produtos=nenhum", listaLegada: false, cadastra: false },
  ])("consulta a configuração com o recorte de produtos $query", async ({ query, listaLegada, cadastra }) => {
    const ativo = { id: uid(70), nome: "Sêmen", ativo: true, materialGeneticoId: uid(71) };
    const inativo = { id: uid(72), nome: "Embalagem anterior", ativo: false, materialGeneticoId: null };
    mocks.produtos.mockResolvedValue([ativo, inativo]);
    const r = await app().request(`/financeiro/configuracoes${query}`);
    expect(r.status).toBe(200);
    const dto = await r.json();
    expect(dto).toMatchObject({ contas: [{ saldoAtual: null }], modosPorPropriedade: { 3: "CONTAS" }, propriedadeIdDestino: 3 });
    expect(mocks.produtos).toHaveBeenCalledTimes(cadastra ? 1 : 0);
    if (listaLegada) expect(dto.produtos).toEqual([{ ...ativo, materialGeneticoId: null }]);
    else expect(dto).not.toHaveProperty("produtos");
    if (cadastra) expect(dto.produtosCadastro).toEqual([{ ...ativo, materialGeneticoId: null }, inativo]);
    else expect(dto).not.toHaveProperty("produtosCadastro");
  });
  it.each([3, null])("limita a visão geral a categorias e modos no escopo %s, mesmo sem valores", async propriedadeId => {
    const categorias = [{ id: uid(75), nome: "Alimentação" }];
    const modosPorPropriedade = propriedadeId === null ? { 3: "CONTAS", 5: "GASTOS" } : { 3: "CONTAS" };
    mocks.leitura.mockResolvedValueOnce(propriedadeId);
    mocks.modos.mockResolvedValueOnce(modosPorPropriedade);
    mocks.categorias.mockResolvedValueOnce(categorias);
    const r = await app().request("/financeiro/configuracoes?visao=geral&produtos=nenhum");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ categorias, modosPorPropriedade });
    expect(mocks.modos).toHaveBeenCalledWith(propriedadeId);
    expect(mocks.categorias).toHaveBeenCalledOnce();
    for (const chamada of [mocks.configuracoes, mocks.parceiros, mocks.gerenciais, mocks.produtos]) expect(chamada).not.toHaveBeenCalled();
  });
  it.each(["visao=outra", "visao=geral&produtos=cadastro"])("recusa recorte inválido antes de ler os cadastros: %s", async query => {
    const r = await app(["verValores"]).request(`/financeiro/configuracoes?${query}`);
    expect(r.status).toBe(422);
    expect(mocks.leitura).not.toHaveBeenCalled();
    expect(mocks.categorias).not.toHaveBeenCalled();
    expect(mocks.produtos).not.toHaveBeenCalled();
  });
  it("mantém alterações de escopo e genética autorizada no recorte de cadastro", async () => {
    const produto = { id: uid(70), nome: "Sêmen", ativo: true, materialGeneticoId: uid(71) };
    mocks.produtos.mockResolvedValue([produto]);
    const r = await app(["verValores"], false, ["financeiro", "pecuaria"]).request("/financeiro/configuracoes?produtos=cadastro");
    expect(await r.json()).toMatchObject({ produtosCadastro: [produto], contas: [{ saldoAtual: "987.65" }] });
    expect(mocks.configuracoes).toHaveBeenCalledWith(3, true, true);
    expect(mocks.produtos).toHaveBeenCalledOnce();
  });
  it("rejeita um recorte de produtos desconhecido antes de carregar os cadastros", async () => {
    const r = await app(["verValores"]).request("/financeiro/configuracoes?produtos=invalido");
    expect(r.status).toBe(422);
    expect(mocks.produtos).not.toHaveBeenCalled();
    expect(mocks.configuracoes).not.toHaveBeenCalled();
  });
  it("envia o modo Gastos do sítio no catálogo usado pelo formulário de compra", async () => {
    mocks.modos.mockResolvedValue({ 3: "GASTOS" });
    mocks.configuracoes.mockResolvedValue([]);
    const r = await app(["verValores"]).request("/financeiro/configuracoes");
    expect(await r.json()).toMatchObject({ modosPorPropriedade: { 3: "GASTOS" }, contas: [] });
    expect(mocks.modos).toHaveBeenCalledWith(3);
  });
  it.each(["dashboard", "analise-categorias", "contas", "extrato-geral", `contas/${uid(1)}/extrato`, "compromissos", `documentos/${uid(1)}/download`, "operacoes/rascunho"])("recusa leitura monetária %s antes de consultar dados", async path => {
    expect((await app(["lancar"]).request(`/financeiro/${path}`)).status).toBe(403);
    expect(mocks.rascunho).not.toHaveBeenCalled(); expect(mocks.leitura).not.toHaveBeenCalled();
  });
  it("grava operação com preços manuais, mas mascara também a resposta de escrita", async () => {
    const r = await app(["lancar"]).request("/financeiro/operacoes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tipo: "COMPRA_ESTOQUE", data: "2026-09-10", propriedadeId: 3, descricao: "Compra", parceiroId: uid(2), itens: [{ descricao: "Produto", produtoId: uid(3), quantidade: 2, unidade: "KG", valorTotal: 987.65, estocavel: true }], financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" } }) });
    expect(r.status).toBe(201); expect((await r.json()).valorTotal).toBeNull();
    expect(mocks.criar).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 3, usuarioId: 7 }), undefined);
  });
  it("oculta conta, movimento e valores na confirmação direta e no reenvio da mesma operação", async () => {
    const chave = uid(40);
    const transacao = { id: uid(8), valorTotal: "987.65", bancoReferencia: null, movimentos: [{ id: uid(9), seq: 99, contaId: uid(5), valor: "987.65" }] };
    mocks.criar.mockResolvedValue({ ...op, transacoes: [transacao], compromissos: [{ id: uid(10), liquidacoes: [{ valor: "987.65", transacao }] }] });
    const corpo = { chave, tipo: "SERVICO", data: "2026-09-10", descricao: "Serviço", parceiroId: uid(2), centroCustoId: uid(4), itens: [], valorTotal: 987.65, financeiro: { condicao: "A_VISTA", contaId: uid(5) } };
    const confirmar = (flags: string[]) => app(flags).request("/financeiro/operacoes", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo),
    });
    for (const resposta of [await confirmar(["lancar"]), await confirmar(["lancar"])]) {
      expect(resposta.status).toBe(201);
      const dto = await resposta.json();
      const protegida = { ...transacao, valorTotal: null, movimentos: [] };
      expect(dto).toMatchObject({ id: op.id, valorTotal: null,
        transacoes: [protegida], compromissos: [{ id: uid(10), liquidacoes: [{ valor: null, transacao: protegida }] }] });
      expect(JSON.stringify(dto)).not.toContain(uid(5));
      expect(JSON.stringify(dto)).not.toContain(uid(9));
    }
    expect(mocks.criar).toHaveBeenCalledTimes(2);
    expect(mocks.criar).toHaveBeenNthCalledWith(2, expect.objectContaining({ chave, financeiro: expect.objectContaining({ contaId: uid(5) }) }), undefined);
    const autorizada = await confirmar(["lancar", "verValores"]);
    expect(autorizada.status).toBe(201);
    expect(await autorizada.json()).toMatchObject({ transacoes: [transacao] });
  });
  it("entrega ciência apenas a quem vê valores e separa o token da intenção", async () => {
    const corpo = { tipo: "SERVICO", data: "2026-09-10", propriedadeId: 3, descricao: "Serviço", parceiroId: uid(2), centroCustoId: uid(4), itens: [], valorTotal: 100, financeiro: { condicao: "A_VISTA", contaId: uid(5) }, cienciaSaldoNegativo: "token-enviado" };
    const snapshot = { propriedadeId: 3, contaId: uid(5), saldoAtual: "50.00", valorPagamento: "100.00", saldoProjetado: "-50.00", token: "token-novo" };
    mocks.criar.mockRejectedValueOnce(new SaldoNegativoError(snapshot));
    const req = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) };
    const resposta = await app(["lancar", "verValores"]).request("/financeiro/operacoes", req);
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toMatchObject({ code: "SALDO_NEGATIVO", campo: "financeiro.contaId", saldoNegativo: snapshot });
    expect(mocks.criar).toHaveBeenLastCalledWith(expect.not.objectContaining({ cienciaSaldoNegativo: expect.anything() }), { origem: "direta", token: "token-enviado" });
    const oculta = await app(["lancar"]).request("/financeiro/operacoes", req);
    expect(oculta.status).toBe(201);
    expect(mocks.criar).toHaveBeenLastCalledWith(expect.not.objectContaining({ cienciaSaldoNegativo: expect.anything() }), undefined);
  });
  it.each([
    ["PUT", "/financeiro/operacoes/rascunho"], ["DELETE", "/financeiro/operacoes/rascunho"],
    ["POST", "/financeiro/operacoes/rascunho/confirmacao"], ["POST", "/financeiro/operacoes/rascunho/documentos/intencao"],
    ["POST", `/financeiro/operacoes/${uid(1)}/estorno`], ["POST", `/financeiro/transacoes/${uid(1)}/estorno`],
    ["POST", `/financeiro/compromissos/${uid(1)}/liquidacoes`], ["POST", "/financeiro/contas"], ["PATCH", `/financeiro/contas/${uid(1)}`],
  ])("sem valores recusa escrita que revisa fatos monetários %s %s antes de ler", async (method, path) => {
    expect((await app(["lancar"]).request(path, { method, headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(403);
    expect(mocks.escrita).not.toHaveBeenCalled(); expect(mocks.rascunho).not.toHaveBeenCalled();
  });
  it("recusa correção de operação oculta mesmo com lancar", async () => {
    const r = await app(["lancar"]).request("/financeiro/operacoes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tipo: "COMPRA_ESTOQUE", corrigeOperacaoId: uid(8), data: "2026-09-10", propriedadeId: 3, descricao: "Correção", parceiroId: uid(2), itens: [{ descricao: "Produto", produtoId: uid(3), quantidade: 2, unidade: "KG", valorTotal: 987.65, estocavel: true }], financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" } }) });
    expect(r.status).toBe(403); expect(mocks.criar).not.toHaveBeenCalled(); expect(mocks.escrita).not.toHaveBeenCalled();
  });
  it.each([
    ["/financeiro/transacoes", { tipo: "PAGAMENTO", contaId: uid(2), valor: 987.65, data: "2026-09-10", descricao: "Pagamento manual" }, "transacao"],
    ["/financeiro/transferencias", { contaOrigemId: uid(2), contaDestinoId: uid(3), valor: 987.65, data: "2026-09-10" }, "transferencia"],
  ] as const)("resposta de %s não revela nem total nem movimentos ao operador", async (path, body, mock) => {
    const movimento = { id: uid(5), seq: 50, valor: "987.65", contaId: uid(2) };
    mocks[mock].mockResolvedValue({ id: uid(4), valorTotal: "987.65", movimentos: [movimento] });
    const confirmar = (flags: string[]) => app(flags).request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const r = await confirmar(["lancar"]);
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ id: uid(4), valorTotal: null, movimentos: [] });
    expect(mocks[mock]).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 3, usuarioId: 7 }));
    expect(await (await confirmar(["lancar", "verValores"])).json()).toMatchObject({ movimentos: [movimento] });
  });
  it.each([
    { areas: ["financeiro"], dono: false, comSituacao: false },
    { areas: ["financeiro", "pecuaria"], dono: false, comSituacao: true },
    { areas: [], dono: true, comSituacao: true },
  ])("detalhe de compra de animais só traz situação, sexo, raça e finalidade do animal com a área Pecuária (areas=$areas, dono=$dono)", async ({ areas, dono, comSituacao }) => {
    const animal = { id: uid(5), brinco: "A1", nome: null, sexo: "F", rotuloComposicao: "1 NE", aptidao: "CORTE", situacao: { baixa: null, devolucao: null } };
    mocks.obter.mockResolvedValue({ ...op, tipo: "COMPRA_ANIMAIS", itens: [{ quantidade: "1", valorUnitario: "10", valorTotal: "10", animal }, { quantidade: "1", valorUnitario: "5", valorTotal: "5", animal: null }] });
    const detalhe = await (await app(["verValores"], dono, areas).request(`/financeiro/operacoes/${uid(1)}`)).json();
    const semSituacao = { id: animal.id, brinco: animal.brinco, nome: animal.nome };
    expect(detalhe.itens[0].animal).toEqual(comSituacao ? animal : semSituacao);
    expect(detalhe.itens[1].animal).toBeNull();
  });
});

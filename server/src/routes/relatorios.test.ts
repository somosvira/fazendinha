import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../lib/uid.fixture.js";
import type { UsuarioContexto } from "../services/auth/sessao.js";
import type { Definicao } from "../services/relatorios/consulta.js";
import { relatoriosRouter } from "./relatorios.js";

// Exercita o roteador, a resolução de sítio, o catálogo e os provedores reais.
const banco = vi.hoisted(() => ({
  indicadores: vi.fn(),
  propriedade: { findMany: vi.fn() },
  animal: { findMany: vi.fn() },
  categoriaAnimal: { findMany: vi.fn() },
  exameAnimal: { findMany: vi.fn() },
  centroCusto: { findMany: vi.fn() },
  operacao: { findMany: vi.fn() },
  modeloRelatorioCentral: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  emissaoRelatorioCentral: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
}));
vi.mock("../db.js", () => ({ prisma: banco }));
vi.mock("../services/pecuaria/reproducao/indicadores.js", () => ({
  consultarIndicadoresReprodutivos: banco.indicadores,
}));
const modelos = banco.modeloRelatorioCentral;
const emissoes = banco.emissaoRelatorioCentral;
const autor: UsuarioContexto = {
  id: 5,
  nome: "Teste",
  dono: false,
  email: "",
  status: "ATIVO",
  papel: "personalizado",
  areas: ["financeiro"],
  abas: ["relatorio", "caixinha"],
  flags: ["verValores", "exportar"],
};
const semValores = { ...autor, flags: ["exportar"] };
const sitios = [
  { id: 7, nome: "Sul", modoFinanceiro: "CONTAS" },
  { id: 8, nome: "Norte", modoFinanceiro: "GASTOS" },
];
function relatorio(fonte: string, campo: string): Definicao {
  return {
    versao: 1,
    nome: "Teste",
    descricao: "",
    inicio: "2026-10-01",
    fim: "2026-10-31",
    secoes: [{ fonte, colunas: [{ fonte, campo }], filtros: [] }],
  };
}
const definicao = relatorio("fin-operacoes", "valor");
const pedido = { definicao, solicitacao: uid(11) };
const operacao = (valorTotal: number) => ({
  data: new Date("2026-10-12"),
  tipo: "SERVICO",
  valorTotal,
  _count: { itens: 1, compromissos: 1, documentos: 0 },
});
function api(
  usuario: UsuarioContexto | null = autor,
  sitio: number | null = 7,
  extras: Record<string, string> = {},
) {
  const app = new Hono<{ Variables: { usuario: UsuarioContexto } }>()
    .use("*", async (c, next) => {
      if (usuario) c.set("usuario", usuario);
      await next();
    })
    .route("/api/relatorios", relatoriosRouter);
  return (caminho: string, corpo?: unknown, metodo = corpo === undefined ? "GET" : "POST") =>
    app.request("/api/relatorios/" + caminho, {
      method: metodo,
      headers: {
        "Content-Type": "application/json",
        ...extras,
        ...(sitio === null ? {} : { "X-Propriedade-Id": String(sitio) }),
      },
      body: JSON.stringify(corpo),
    });
}

beforeEach(() => {
  vi.resetAllMocks();
  banco.propriedade.findMany.mockResolvedValue(sitios);
  banco.operacao.findMany.mockResolvedValue([operacao(42.75)]);
  modelos.findMany.mockResolvedValue([]);
  emissoes.findMany.mockResolvedValue([]);
});

describe("Central de relatórios — autorização e escopo", () => {
  it("carrega modelos e histórico em paralelo depois de resolver o sítio", async () => {
    let concluir!: (itens: never[]) => void;
    modelos.findMany.mockReturnValueOnce(new Promise((resolve) => { concluir = resolve; }));
    const leitura = api()("catalogo");
    try {
      await vi.waitFor(() => expect(emissoes.findMany).toHaveBeenCalledTimes(1));
      expect(modelos.findMany).toHaveBeenCalledTimes(1);
    } finally {
      concluir([]);
    }
    expect((await leitura).status).toBe(200);
  });

  it("calcula os cinco recortes de reprodução uma vez por sítio e refaz o cálculo ao consultar de novo", async () => {
    const chamar = api({ ...autor, areas: ["pecuaria"] }, null);
    banco.indicadores.mockImplementation(async ({ propriedadeId }) => ({
      periodos: [],
      acompanhamento: {
        versao: 2,
        identificacoes: [{ id: "a", nome: "Matriz", brinco: String(propriedadeId) }],
        iep: { pares: [{ animalId: "a", abortosIntermediarios: [] }], semAnterior: [], pendencias: [] },
        espera: { coorte: [], resumoCoorte: {} },
        perdas: { coorte: [], contagens: {} },
        tentativasPorConcepcao: { estado: "CALCULADO", linhas: [] },
      },
    }));
    const d = relatorio("iep", "animal");
    for (const fonte of ["perdas", "espera", "concepcoes", "indicadores"])
      d.secoes.push(...relatorio(fonte, fonte === "indicadores" ? "inicio" : "animal").secoes);
    for (let vez = 1; vez <= 2; vez++) {
      const resposta = await chamar("consulta", { definicao: d });
      expect(resposta.status).toBe(200);
      const { tabelas } = await resposta.json();
      expect(tabelas).toHaveLength(10);
      expect(tabelas[0].linhas).toEqual([["7 · Matriz"]]);
      expect(tabelas[5].linhas).toEqual([["8 · Matriz"]]);
      expect(banco.indicadores).toHaveBeenCalledTimes(2 * vez);
    }
  });

  it("compara os resultados numéricos de exames sem arredondar ou converter opções textuais", async () => {
    const chamar = api({ ...autor, areas: ["pecuaria"] });
    banco.exameAnimal.findMany.mockResolvedValue(
      [7.1253, 7.1254, 0, "001", "1", "7,12540"].map((valor) => ({
        tipoExameId: "x",
        animal: { brinco: "001" },
        data: new Date("2026-10-03"),
        formatoSnapshot: { tipoResultado: typeof valor === "number" ? "NUMERO" : "TEXTO", nome: "Exame" },
        resultados: [],
        tipoExame: { contexto: "SANITARIO", nome: "Exame" },
        resultadoNumero: typeof valor === "number" ? { toNumber: () => valor } : null,
        resultadoTexto: typeof valor === "string" ? valor : null,
      })),
    );
    const d = relatorio("resultadosExames", "resultado");
    d.modelo = 65;
    async function filtrar(valor: string, op: "igual" | "diferente" | "contem" = "igual") {
      d.secoes[0].filtros = [{ indice: 0, op, valor }];
      const resposta = await chamar("consulta", { definicao: d });
      expect(resposta.status).toBe(200);
      return (await resposta.json()).tabelas[0].linhas;
    }
    expect(await filtrar("7,1254")).toEqual([[7.1254]]);
    expect(await filtrar("7.1254")).toEqual([[7.1254]]);
    expect(await filtrar("7,125")).toEqual([]);
    expect(await filtrar("7,1253", "contem")).toEqual([[7.1253]]);
    expect(await filtrar("0,0000")).toEqual([[0]]);
    expect(await filtrar("001")).toEqual([["001"]]);
    expect(await filtrar("1")).toEqual([["1"]]);
    expect(await filtrar("7,1254", "diferente")).toEqual([[7.1253], [0], ["001"], ["1"], ["7,12540"]]);
    d.secoes = relatorio("exames", "resultado").secoes;
    delete d.modelo;
    expect(await filtrar("7,1254")).toEqual([[7.1254]]);
    expect(await filtrar("001")).toEqual([["001"]]);
  });

  it("ordena medições por valor antes de paginar e encontra respostas Sim e Não sem misturar com zero", async () => {
    const chamar = api({ ...autor, areas: ["pecuaria"] });
    banco.exameAnimal.findMany.mockResolvedValue(
      [7.5, "001", -5, 7.0531, 0, 7.15, -9, true, false].map((valor) => ({
        tipoExameId: "x",
        formatoSnapshot: { nome: "Exame" },
        resultados: [{ campo: "RESULTADO", valor, unidade: null }],
        tipoExame: { contexto: "SANITARIO" },
      })),
    );
    const definicao = relatorio("resultadosExames", "resultado");
    const s = definicao.secoes[0];
    s.ordem = { indice: 0, direcao: "asc" };
    async function pagina(n: number, valor?: string) {
      s.filtros = valor ? [{ indice: 0, op: "igual", valor }] : [];
      const resposta = await chamar("consulta", { definicao, paginas: [n], porPagina: 3 });
      expect(resposta.status).toBe(200);
      return (await resposta.json()).tabelas[0].linhas;
    }
    expect(await pagina(1)).toEqual([[-9], [-5], [0]]);
    expect(await pagina(2)).toEqual([[7.0531], [7.15], [7.5]]);
    expect(await pagina(3)).toEqual([["001"], [false], [true]]);
    expect(await pagina(1, "Sim")).toEqual([[true]]);
    expect(await pagina(1, "Não")).toEqual([[false]]);
    expect(await pagina(1, "0")).toEqual([[0]]);
    s.ordem.direcao = "desc";
    expect(await pagina(2)).toEqual([[7.5], [7.15], [7.0531]]);
  });

  it("calcula arrobas por hectare apenas com a área do sítio selecionado", async () => {
    const usuario = { ...autor, areas: ["pecuaria"] };
    const d = relatorio("arrobas", "producao");
    d.modelo = 62;
    d.inicio = "2026-01-01";
    d.secoes[0].colunas.push({ fonte: "arrobas", campo: "area" }, { fonte: "arrobas", campo: "porHa" });
    banco.categoriaAnimal.findMany.mockResolvedValue([]);
    banco.animal.findMany.mockResolvedValue(Array.from({ length: 10 }, () => ({
      sexo: "M", origem: "COMPRADO", dataNascimento: new Date("2024-01-01"), dataEntrada: new Date("2025-01-01"),
      partosAntesDaEntrada: 0, categoriasManuais: [], baixas: [],
      localizacoes: [{ desde: new Date("2025-01-01"), ate: null }],
      pesagens: [
        { data: new Date(d.inicio), pesoKg: { toNumber: () => 200 } },
        { data: new Date(d.fim), pesoKg: { toNumber: () => 500 } },
      ],
    })));
    const todos = api(usuario, null);
    const invalida = await todos("consulta", { definicao: { ...d, areaHa: 10 } });
    expect(invalida.status).toBe(422);
    expect(await invalida.json()).toMatchObject({ error: expect.stringContaining("Selecione um sítio") });
    expect(banco.animal.findMany).not.toHaveBeenCalled();
    const geral = await todos("consulta", { definicao: d });
    expect(await geral.json()).toMatchObject({
      tabelas: [{ linhas: [[100, null, null]] }, { linhas: [[100, null, null]] }],
    });
    for (const [sitio, areaHa, porHa] of [[7, 10, 10], [8, 20, 5]]) {
      const parcial = await api(usuario, sitio)("consulta", { definicao: { ...d, areaHa } });
      expect(await parcial.json()).toMatchObject({ tabelas: [{ linhas: [[100, areaHa, porHa]] }] });
    }
  });

  it("rejeita nomes, datas e versões inválidos antes de chegar ao banco", async () => {
    const chamar = api();
    const modelo = "modelos/" + uid(3);
    const versao = 2147483648;
    expect((await chamar(modelo, { definicao, versao }, "PUT")).status).toBe(422);
    expect((await chamar(modelo + "?versao=" + versao, undefined, "DELETE")).status).toBe(422);
    expect((await chamar("modelos", { definicao: { ...definicao, nome: "Leite\0" } })).status).toBe(422);
    expect((await chamar("consulta", { definicao: { ...definicao, inicio: "0000-01-01" } })).status).toBe(422);
    expect(modelos.create).not.toHaveBeenCalled();
    expect(modelos.updateMany).not.toHaveBeenCalled();
    expect(modelos.deleteMany).not.toHaveBeenCalled();
    expect(banco.operacao.findMany).not.toHaveBeenCalled();
  });

  it("recusa sessão ausente, ponte compartilhada, conta inativa e conta sem área nem gestão", async () => {
    for (const u of [
      null,
      { ...autor, id: 0, dono: true },
      { ...autor, status: "INATIVO" },
      { ...autor, areas: [] },
    ]) {
      expect((await api(u)("catalogo")).status).toBe(403);
    }
    expect(modelos.findMany).not.toHaveBeenCalled();
    expect(emissoes.findMany).not.toHaveBeenCalled();
  });

  it("valida o sítio, recusa autoria ou escopo no corpo e não consulta dados nessa situação", async () => {
    expect((await api(autor, 0)("catalogo")).status).toBe(422);
    expect((await api(autor, 99)("consulta", { definicao })).status).toBe(403);
    expect(banco.propriedade.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { ativo: true } }));
    expect((await api()("modelos", { definicao, autorId: 9 })).status).toBe(422);
    expect((await api()("emissoes", { ...pedido, propriedadeId: 8 })).status).toBe(422);
    expect(banco.operacao.findMany).not.toHaveBeenCalled();
    expect(modelos.create).not.toHaveBeenCalled();
    expect(emissoes.upsert).not.toHaveBeenCalled();
  });

  it("bloqueia fonte, coluna e emissão sem verValores, mesmo com exportar", async () => {
    const chamar = api(semValores);
    expect((await chamar("consulta", { definicao })).status).toBe(403);
    const restrito = { definicao: relatorio("est-movimentos", "valor") };
    expect((await chamar("consulta", restrito)).status).toBe(403);
    expect((await chamar("modelos", restrito)).status).toBe(403);
    expect((await chamar("emissoes", pedido)).status).toBe(403);
    expect(banco.operacao.findMany).not.toHaveBeenCalled();
    expect(emissoes.findUnique).not.toHaveBeenCalled();
    expect(modelos.create).not.toHaveBeenCalled();
  });

  it("lê os cadastros da fazenda uma vez e preserva as seções e os totais por sítio", async () => {
    banco.centroCusto.findMany.mockResolvedValue([
      { nome: "Leite", ativo: true, ordem: 1, _count: { produtos: 2 } },
    ]);
    const d = relatorio("fin-centros", "centro");
    d.secoes.push(...definicao.secoes);
    const r = await api({ ...autor, abas: [...autor.abas, "cadastros"] }, null)("consulta", { definicao: d });
    expect(await r.json()).toMatchObject({
      tabelas: [{ fazenda: true, linhas: [["Leite"]] }, { total: 1 }, { fazenda: true, total: 0 }, { total: 1 }],
    });
    expect(banco.centroCusto.findMany).toHaveBeenCalledTimes(1);
    expect(banco.operacao.findMany).toHaveBeenCalledTimes(2);
  });
  it("no consolidado separa as leituras, restringe contas pelo modo e impede gravações", async () => {
    const chamar = api(autor, null);
    const catalogo = await chamar("catalogo");
    expect(catalogo.status).toBe(200);
    expect(catalogo.headers.get("cache-control")).toBe("private, no-store");
    expect(await catalogo.json()).toMatchObject({ propriedadeId: null, salvos: [], emissoes: [] });
    expect(modelos.findMany).not.toHaveBeenCalled();
    expect(emissoes.findMany).not.toHaveBeenCalled();
    expect((await chamar("consulta", { definicao: relatorio("fin-contas", "nome") })).status).toBe(403);
    banco.operacao.findMany.mockResolvedValueOnce([operacao(7)]).mockResolvedValueOnce([operacao(8)]);
    const consulta = await chamar("consulta", { definicao });
    expect(await consulta.json()).toMatchObject({ tabelas: [{ linhas: [[7]] }, { linhas: [[8]] }] });
    expect(banco.operacao.findMany.mock.calls.map(([q]) => q.where.propriedadeId)).toEqual([7, 8]);
    expect((await chamar("modelos", { definicao })).status).toBe(422);
    expect((await chamar("emissoes", pedido)).status).toBe(422);
    expect(modelos.create).not.toHaveBeenCalled();
    expect(emissoes.upsert).not.toHaveBeenCalled();
  });
});

describe("Central de relatórios — modelos", () => {
  it("lista somente modelos próprios ou compartilhados do sítio e omite definições inacessíveis", async () => {
    const permitido = relatorio("est-movimentos", "produto");
    const proprio = { id: uid(1), versao: 2, autorId: autor.id, compartilhado: false, definicao: permitido };
    const compartilhado = { ...proprio, id: uid(2), autorId: 6, compartilhado: true };
    modelos.findMany.mockResolvedValue([
      proprio,
      compartilhado,
      { ...compartilhado, id: uid(3), definicao },
      { ...compartilhado, id: uid(4), definicao: { ...permitido, animalId: uid(90) } },
      { ...compartilhado, id: uid(5), definicao: relatorio("est-movimentos", "valor") },
    ]);
    const resposta = await api(semValores)("catalogo");
    expect(modelos.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { propriedadeId: 7, OR: [{ autorId: autor.id }, { compartilhado: true }] },
      }),
    );
    expect(await resposta.json()).toMatchObject({
      salvos: [
        { id: uid(1), proprio: true, compartilhado: false, definicao: permitido },
        { id: uid(2), proprio: false, compartilhado: true, definicao: permitido },
      ],
    });
  });

  it("cria um modelo privado por padrão e atualiza somente com autor, sítio e versão correspondentes", async () => {
    const chamar = api();
    const id = uid(1);
    modelos.create.mockResolvedValue({ id, versao: 1 });
    expect((await chamar("modelos", { definicao })).status).toBe(201);
    expect(modelos.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { autorId: autor.id, propriedadeId: 7, compartilhado: false, definicao },
      }),
    );
    modelos.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 });
    const alteracao = { definicao, versao: 1, compartilhado: true };
    const resposta = await chamar("modelos/" + id, alteracao, "PUT");
    expect(await resposta.json()).toEqual({ id, versao: 2 });
    expect(modelos.updateMany).toHaveBeenCalledWith({
      where: { id, versao: 1, autorId: autor.id, propriedadeId: 7 },
      data: { definicao, compartilhado: true, versao: { increment: 1 } },
    });
    expect((await chamar("modelos/" + id, alteracao, "PUT")).status).toBe(409);
    modelos.deleteMany.mockResolvedValue({ count: 0 });
    expect((await api({ ...autor, id: 6 })("modelos/" + id + "?versao=2", undefined, "DELETE")).status).toBe(409);
    expect(modelos.deleteMany).toHaveBeenCalledWith({ where: { id, versao: 2, autorId: 6, propriedadeId: 7 } });
  });
});

describe("Central de relatórios — emissões", () => {
  it("permite prévia sem exportar e recusa gerar, listar resultados ou baixar uma emissão", async () => {
    const chamar = api({ ...autor, flags: ["verValores"] });
    expect((await chamar("consulta", { definicao })).status).toBe(200);
    expect(await (await chamar("catalogo")).json()).toMatchObject({ podeExportar: false, emissoes: [] });
    expect((await chamar("emissoes", pedido)).status).toBe(403);
    expect((await chamar("emissoes/" + uid(12))).status).toBe(403);
    expect(emissoes.findMany).not.toHaveBeenCalled();
    expect(emissoes.findFirst).not.toHaveBeenCalled();
    expect(emissoes.findUnique).not.toHaveBeenCalled();
  });

  it("preserva a emissão original no reenvio e limita a leitura ao autor e ao sítio", async () => {
    const id = uid(12);
    const chave = { autorId: autor.id, propriedadeId: 7, solicitacao: pedido.solicitacao };
    emissoes.findUnique.mockResolvedValueOnce(null).mockResolvedValue({ id });
    emissoes.upsert.mockImplementation(({ create }) => {
      emissoes.findFirst.mockResolvedValue({ ...create, id, criadoEm: new Date("2026-10-31") });
      return { id };
    });
    const chamar = api();
    const inicial = await chamar("emissoes", pedido);
    expect(inicial.status).toBe(201);
    const resultado = await inicial.json();
    expect(resultado).toMatchObject({ id, definicao, tabelas: [{ total: 1, linhas: [[42.75]] }] });
    expect(await (await chamar("emissoes", pedido)).json()).toEqual(resultado);
    expect((await chamar("emissoes", { ...pedido, definicao: { ...definicao, nome: "Alterado" } })).status).toBe(
      409,
    );
    expect(emissoes.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { autorId_propriedadeId_solicitacao: chave },
      }),
    );
    expect(emissoes.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {},
        create: expect.objectContaining({ ...chave, definicao }),
      }),
    );
    expect(emissoes.upsert).toHaveBeenCalledTimes(1);
    expect(banco.operacao.findMany).toHaveBeenCalledTimes(1);
    emissoes.findFirst.mockResolvedValue(null);
    expect((await api({ ...autor, id: 6 })("emissoes/" + id)).status).toBe(404);
    expect(emissoes.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id, autorId: 6, propriedadeId: 7 } }),
    );
  });

  it("oculta a emissão após perder permissão mesmo quando a coluna da definição continua disponível", async () => {
    const id = uid(12);
    const acesso = { modo: "CONTAS", dono: false, areas: autor.areas, abas: autor.abas, flags: autor.flags };
    const registro = {
      id,
      acesso,
      criadoEm: new Date("2026-10-31"),
      definicao: relatorio("est-movimentos", "produto"),
    };
    emissoes.findMany.mockResolvedValue([registro]);
    emissoes.findFirst.mockResolvedValue({ ...registro, resultado: [{ linhas: [["Milho"]] }] });
    expect((await api()("emissoes/" + id)).status).toBe(200);
    const chamar = api(semValores);
    expect(await (await chamar("catalogo")).json()).toMatchObject({ emissoes: [] });
    expect(emissoes.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { propriedadeId: 7, autorId: autor.id } }),
    );
    const resposta = await chamar("emissoes/" + id);
    expect(resposta.status).toBe(404);
    expect(await resposta.text()).not.toContain("Milho");
  });

  it("não persiste uma emissão vazia", async () => {
    banco.operacao.findMany.mockResolvedValue([]);
    emissoes.findUnique.mockResolvedValue(null);
    expect((await api()("emissoes", pedido)).status).toBe(422);
    expect(emissoes.upsert).not.toHaveBeenCalled();
  });
});

describe("Central de relatórios — alterações concorrentes e histórico", () => {
  const acesso = { modo: "CONTAS", dono: false, areas: autor.areas, abas: autor.abas, flags: autor.flags };
  const registro = {
    id: uid(100),
    criadoEm: new Date("2026-11-17"),
    definicao,
    acesso,
    resultado: [{ total: 1, linhas: [[42.75]], avisos: [] }],
  };

  it("impede que uma prévia ponha as tabelas numa ordem de sítios desatualizada ou em outra conta", async () => {
    for (const extras of [
      { "X-Relatorio-Sitios": "8,7", "X-Relatorio-Usuario": "5" },
      { "X-Relatorio-Sitios": "7,8", "X-Relatorio-Usuario": "9" },
    ]) {
      expect((await api(autor, null, extras)("consulta", { definicao })).status).toBe(409);
      expect((await api(autor, 7, extras)("modelos", { definicao })).status).toBe(409);
    }
    expect(modelos.create).not.toHaveBeenCalled();
    expect(banco.operacao.findMany).not.toHaveBeenCalled();
    expect(
      (await api(autor, 7, { "X-Relatorio-Sitios": "7", "X-Relatorio-Usuario": "5" })("consulta", { definicao }))
        .status,
    ).toBe(200);
  });

  it("remover uma restrição de escrita não tira a leitura de uma emissão anterior", async () => {
    emissoes.findFirst.mockResolvedValue({
      ...registro,
      acesso: { ...acesso, flags: [...autor.flags, "pecuariaSomenteLeitura", "restringirGestao"] },
    });
    expect((await api()("emissoes/" + registro.id)).status).toBe(200);
    expect((await api(semValores)("emissoes/" + registro.id)).status).toBe(404);
  });

  it("pagina os dois acervos sem resultados, respeita escopo e mantém acesso direto a IDs antigos", async () => {
    const arquivos = Array.from({ length: 13 }, (_, i) => ({ ...registro, id: uid(200 + i) }));
    const salvos = arquivos.map((x, i) => ({
      id: uid(i + 30),
      autorId: autor.id,
      versao: 1,
      compartilhado: false,
      definicao: x.definicao,
    }));
    emissoes.findMany.mockResolvedValueOnce(arquivos).mockResolvedValueOnce(arquivos.slice(12));
    modelos.findMany.mockResolvedValueOnce(salvos).mockResolvedValueOnce(salvos.slice(12));
    emissoes.findFirst.mockResolvedValueOnce(registro);
    modelos.findFirst.mockResolvedValue(null);
    const c = (await (await api()("catalogo?incluir=" + registro.id)).json()) as any;
    expect(c.emissoes).toHaveLength(13);
    expect(c.emissoes[12].id).toBe(registro.id);
    expect(c.emissoes[0]).not.toHaveProperty("resultado");
    expect(c.salvos).toHaveLength(12);
    expect(c.proxima).toBe(arquivos[11].id);
    expect(c.proximosModelos).toBe(salvos[11].id);
    expect(await (await api()("emissoes?cursor=" + c.proxima)).json()).toMatchObject({
      emissoes: [{ id: arquivos[12].id }],
      proxima: null,
    });
    expect(await (await api()("modelos?cursor=" + c.proximosModelos)).json()).toMatchObject({
      salvos: [{ id: salvos[12].id }],
      proximosModelos: null,
    });
    expect(emissoes.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { autorId: autor.id, propriedadeId: 7 },
        skip: 1,
        take: 13,
        cursor: { id: c.proxima },
      }),
    );
    expect((await api()("modelos?cursor=ruim")).status).toBe(422);
    expect((await api()("emissoes?cursor=ruim")).status).toBe(422);
  });

  it("uma repetição de criação após falha de rede recupera só o próprio modelo intacto", async () => {
    let salvo: any;
    modelos.create
      .mockImplementationOnce(({ data }) => {
        salvo = { ...data, versao: 1 };
        return { id: data.id, versao: 1 };
      })
      .mockRejectedValue({ code: "P2002" });
    const r = (await (await api()("modelos", pedido)).json()) as { id: string };
    expect(r.id).not.toBe(pedido.solicitacao);
    modelos.findFirst.mockResolvedValue(salvo);
    expect(await (await api()("modelos", pedido)).json()).toEqual({ id: r.id, versao: 1 });
    expect(modelos.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: r.id, autorId: autor.id, propriedadeId: 7 } }),
    );
    expect((await api()("modelos", { ...pedido, compartilhado: true })).status).toBe(409);
    modelos.findFirst.mockResolvedValue({ ...salvo, versao: 2 });
    expect((await api()("modelos", pedido)).status).toBe(409);
    expect(modelos.updateMany).not.toHaveBeenCalled();
  });

  it("recupera a emissão vencedora se houver duas inserções concorrentes", async () => {
    emissoes.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: registro.id });
    emissoes.upsert.mockRejectedValueOnce({ code: "P2002" });
    emissoes.findFirst.mockResolvedValueOnce(registro);
    const res = await api()("emissoes", pedido);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: registro.id, tabelas: registro.resultado });
  });
});

import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../lib/uid.fixture.js";
import type { UsuarioContexto } from "../services/auth/sessao.js";
import type { Definicao } from "../services/relatorios/consulta.js";
import { relatoriosRouter } from "./relatorios.js";

// Exercita o roteador, a resolução de sítio, o catálogo e os provedores reais.
const banco = vi.hoisted(() => ({
  propriedade: { findMany: vi.fn() },
  centroCusto: { findMany: vi.fn() },
  operacao: { findMany: vi.fn() },
  modeloRelatorioCentral: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
  emissaoRelatorioCentral: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
}));
vi.mock("../db.js", () => ({ prisma: banco }));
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
function api(usuario: UsuarioContexto | null = autor, sitio: number | null = 7) {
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

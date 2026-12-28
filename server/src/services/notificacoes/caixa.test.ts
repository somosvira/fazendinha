import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ notificacaoUsuario: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn() } }));
vi.mock("../../db.js", () => ({ prisma: db }));
import { caixa, contarNovas, LIMITE_CAIXA, marcarLidas } from "./caixa.js";

beforeEach(() => vi.clearAllMocks());

describe("caixa do sininho", () => {
  const agora = new Date("2026-12-07T13:00:00Z");
  const createdAt = { gte: new Date("2026-11-07T13:00:00Z"), lte: agora };
  const leitor = { id: 7, dono: false, areas: ["financeiro"], flags: [], abas: ["dashboard"] };
  it("não consulta itens para exibir o número no topo", async () => {
    db.notificacaoUsuario.count.mockResolvedValue(1);
    expect(await contarNovas(leitor, agora)).toBe(1);
    expect(db.notificacaoUsuario.findMany).not.toHaveBeenCalled();
    expect(db.notificacaoUsuario.count).toHaveBeenCalledWith({ where: { usuarioId: 7, createdAt, tipo: { in: ["estoque", "estoqueMinimo"] }, lidaEm: null } });
  });
  it("lista os avisos mais novos da pessoa e conta os não lidos", async () => {
    const quando = new Date("2026-12-07T12:00:00Z");
    db.notificacaoUsuario.findMany.mockResolvedValue([
      { id: "a", tipo: "financeiro", titulo: "Pagamento", corpo: "R$ 10,00", url: "/financeiro", createdAt: quando, lidaEm: null },
      { id: "b", tipo: "estoque", titulo: "Entrada", corpo: "Ração", url: "/estoque", createdAt: quando, lidaEm: quando },
    ]);
    db.notificacaoUsuario.count.mockResolvedValue(1);
    const r = await caixa({ ...leitor, flags: ["verValores"] }, agora);
    expect(r.novas).toBe(1);
    expect(r.itens.map((i) => [i.id, i.lida])).toEqual([["a", false], ["b", true]]);
    expect(r.itens[0]).not.toHaveProperty("lidaEm");
    expect(db.notificacaoUsuario.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { usuarioId: 7, createdAt, tipo: { in: ["financeiro", "estoque", "estoqueMinimo"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: LIMITE_CAIXA }));
    expect(db.notificacaoUsuario.count).toHaveBeenCalledWith({ where: { usuarioId: 7, createdAt, tipo: { in: ["financeiro", "estoque", "estoqueMinimo"] }, lidaEm: null } });
  });

  it("quem perdeu ver valores deixa de ver os avisos do financeiro já guardados", async () => {
    db.notificacaoUsuario.findMany.mockResolvedValue([]);
    db.notificacaoUsuario.count.mockResolvedValue(0);
    await caixa(leitor, agora);
    const onde = { usuarioId: 7, createdAt, tipo: { in: ["estoque", "estoqueMinimo"] } };
    expect(db.notificacaoUsuario.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: onde }));
    expect(db.notificacaoUsuario.count).toHaveBeenCalledWith({ where: { ...onde, lidaEm: null } });
    await caixa({ ...leitor, areas: [] }, agora);
    expect(db.notificacaoUsuario.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { usuarioId: 7, createdAt, tipo: { in: [] } } }));
  });

  it("reavalia o link histórico com as abas atuais sem apagar o aviso ou o foco de origem", async () => {
    const url = "/financeiro/operacoes/op?propriedadeId=2&foco=compromisso-abc";
    const aviso = { id: "a", tipo: "financeiro", titulo: "Pagamento", corpo: "R$ 10,00", url, createdAt: agora, lidaEm: null };
    db.notificacaoUsuario.findMany.mockResolvedValue([aviso]);
    db.notificacaoUsuario.count.mockResolvedValue(1);
    const ler = async (...abas: string[]) => (await caixa({ ...leitor, flags: ["verValores"], abas }, agora)).itens[0];
    expect(await ler("lancar")).toMatchObject({ url });
    expect(await ler("dashboard", "gastos")).toMatchObject({ url: "/financeiro/compromissos?compromisso=abc&propriedadeId=2" });
    expect(await ler("dashboard")).toMatchObject({ url: "/financeiro?propriedadeId=2" });
    expect(await ler()).toMatchObject({ url: null, titulo: "Pagamento", lida: false });
    expect(await ler("lancar")).toMatchObject({ url });
    expect(db.notificacaoUsuario.updateMany).not.toHaveBeenCalled();
  });

  it("corrige o destino de um resumo antigo de estoque para quem tem só Pecuária", async () => {
    db.notificacaoUsuario.findMany.mockResolvedValue([
      { id: "b", tipo: "estoque", titulo: "Mais 2 avisos", corpo: "Ração", url: "/financeiro", createdAt: agora, lidaEm: null },
    ]);
    db.notificacaoUsuario.count.mockResolvedValue(1);
    const r = await caixa({ ...leitor, areas: ["pecuaria"], abas: [] }, agora);
    expect(r.itens[0].url).toBe("/estoque");
    expect(r.itens[0]).not.toHaveProperty("tipo");
  });

  it("marca como lidas só as não lidas da pessoa", async () => {
    db.notificacaoUsuario.updateMany.mockResolvedValue({ count: 3 });
    const ate = new Date("2026-12-07T12:56:00Z");
    expect(await marcarLidas(leitor, ate, agora)).toEqual({ marcadas: 3 });
    expect(db.notificacaoUsuario.updateMany).toHaveBeenCalledWith({ where: { usuarioId: 7, createdAt: { ...createdAt, lte: ate }, tipo: { in: ["estoque", "estoqueMinimo"] }, lidaEm: null }, data: { lidaEm: agora } });
  });
});

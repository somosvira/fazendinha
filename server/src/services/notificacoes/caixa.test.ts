import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ notificacaoUsuario: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn() } }));
vi.mock("../../db.js", () => ({ prisma: db }));
import { caixa, contarNovas, LIMITE_CAIXA, marcarLidas } from "./caixa.js";

beforeEach(() => vi.clearAllMocks());

describe("caixa do sininho", () => {
  const agora = new Date("2026-12-07T13:00:00Z");
  const createdAt = { gte: new Date("2026-11-07T13:00:00Z"), lte: agora };
  const leitor = { id: 7, dono: false, areas: ["financeiro"], flags: [] };
  it("não consulta itens para exibir o número no topo", async () => {
    db.notificacaoUsuario.count.mockResolvedValue(1);
    expect(await contarNovas(leitor, agora)).toBe(1);
    expect(db.notificacaoUsuario.findMany).not.toHaveBeenCalled();
    expect(db.notificacaoUsuario.count).toHaveBeenCalledWith({ where: { usuarioId: 7, createdAt, tipo: { in: ["estoque", "estoqueMinimo"] }, lidaEm: null } });
  });
  it("lista os avisos mais novos da pessoa e conta os não lidos", async () => {
    const quando = new Date("2026-12-07T12:00:00Z");
    db.notificacaoUsuario.findMany.mockResolvedValue([
      { id: "a", titulo: "Pagamento", corpo: "R$ 10,00", url: "/financeiro", createdAt: quando, lidaEm: null },
      { id: "b", titulo: "Entrada", corpo: "Ração", url: "/estoque", createdAt: quando, lidaEm: quando },
    ]);
    db.notificacaoUsuario.count.mockResolvedValue(1);
    const r = await caixa({ id: 7, dono: false, areas: ["financeiro"], flags: ["verValores"] }, agora);
    expect(r.novas).toBe(1);
    expect(r.itens.map((i) => [i.id, i.lida])).toEqual([["a", false], ["b", true]]);
    expect(r.itens[0]).not.toHaveProperty("lidaEm");
    expect(db.notificacaoUsuario.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { usuarioId: 7, createdAt, tipo: { in: ["financeiro", "estoque", "estoqueMinimo"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: LIMITE_CAIXA }));
    expect(db.notificacaoUsuario.count).toHaveBeenCalledWith({ where: { usuarioId: 7, createdAt, tipo: { in: ["financeiro", "estoque", "estoqueMinimo"] }, lidaEm: null } });
  });

  it("quem perdeu ver valores deixa de ver os avisos do financeiro já guardados", async () => {
    db.notificacaoUsuario.findMany.mockResolvedValue([]);
    db.notificacaoUsuario.count.mockResolvedValue(0);
    await caixa({ id: 7, dono: false, areas: ["financeiro"], flags: [] }, agora);
    const onde = { usuarioId: 7, createdAt, tipo: { in: ["estoque", "estoqueMinimo"] } };
    expect(db.notificacaoUsuario.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: onde }));
    expect(db.notificacaoUsuario.count).toHaveBeenCalledWith({ where: { ...onde, lidaEm: null } });
    await caixa({ id: 7, dono: false, areas: [], flags: [] }, agora);
    expect(db.notificacaoUsuario.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { usuarioId: 7, createdAt, tipo: { in: [] } } }));
  });

  it("marca como lidas só as não lidas da pessoa", async () => {
    db.notificacaoUsuario.updateMany.mockResolvedValue({ count: 3 });
    const ate = new Date("2026-12-07T12:56:00Z");
    expect(await marcarLidas(leitor, ate, agora)).toEqual({ marcadas: 3 });
    expect(db.notificacaoUsuario.updateMany).toHaveBeenCalledWith({ where: { usuarioId: 7, createdAt: { ...createdAt, lte: ate }, tipo: { in: ["estoque", "estoqueMinimo"] }, lidaEm: null }, data: { lidaEm: agora } });
  });
});

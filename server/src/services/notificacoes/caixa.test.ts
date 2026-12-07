import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ notificacaoUsuario: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn() } }));
vi.mock("../../db.js", () => ({ prisma: db }));
import { caixa, LIMITE_CAIXA, marcarLidas } from "./caixa.js";

beforeEach(() => vi.clearAllMocks());

describe("caixa do sininho", () => {
  it("lista os avisos mais novos da pessoa e conta os não lidos", async () => {
    const quando = new Date("2026-12-07T12:00:00Z");
    db.notificacaoUsuario.findMany.mockResolvedValue([
      { id: "a", titulo: "Pagamento", corpo: "R$ 10,00", url: "/financeiro", createdAt: quando, lidaEm: null },
      { id: "b", titulo: "Entrada", corpo: "Ração", url: "/estoque", createdAt: quando, lidaEm: quando },
    ]);
    db.notificacaoUsuario.count.mockResolvedValue(1);
    const r = await caixa(7);
    expect(r.novas).toBe(1);
    expect(r.itens.map((i) => [i.id, i.lida])).toEqual([["a", false], ["b", true]]);
    expect(r.itens[0]).not.toHaveProperty("lidaEm");
    expect(db.notificacaoUsuario.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { usuarioId: 7 }, orderBy: { createdAt: "desc" }, take: LIMITE_CAIXA }));
    expect(db.notificacaoUsuario.count).toHaveBeenCalledWith({ where: { usuarioId: 7, lidaEm: null } });
  });

  it("marca como lidas só as não lidas da pessoa", async () => {
    db.notificacaoUsuario.updateMany.mockResolvedValue({ count: 3 });
    const agora = new Date("2026-12-07T13:00:00Z");
    expect(await marcarLidas(7, agora)).toEqual({ marcadas: 3 });
    expect(db.notificacaoUsuario.updateMany).toHaveBeenCalledWith({ where: { usuarioId: 7, lidaEm: null }, data: { lidaEm: agora } });
  });
});

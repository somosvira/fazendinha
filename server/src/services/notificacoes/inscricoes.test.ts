import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  inscricaoPush: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
  preferenciaNotificacao: { findUnique: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: db }));
vi.mock("../../env.js", () => ({ env: { NOTIFICACOES_PUSH_ENABLED: false } }));
vi.mock("./vigia.js", () => ({ chavesVapid: () => null, enviarParaAparelhos: vi.fn() }));
import { inscrever, InscricaoDeOutroAparelho } from "./inscricoes.js";

const input = { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: `B${"a".repeat(86)}`, auth: "b".repeat(22) } };

beforeEach(() => { vi.clearAllMocks(); db.inscricaoPush.count.mockResolvedValue(1); db.preferenciaNotificacao.findUnique.mockResolvedValue(null); });

describe("inscrição do aparelho", () => {
  it("cria a inscrição nova", async () => {
    db.inscricaoPush.findUnique.mockResolvedValue(null);
    await inscrever(7, input, "iPhone");
    expect(db.inscricaoPush.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ usuarioId: 7, endpoint: input.endpoint }), update: {} }));
  });

  it("o mesmo aparelho passa para a conta que entrou nele", async () => {
    db.inscricaoPush.findUnique.mockResolvedValue({ id: "i1", usuarioId: 3, p256dh: input.keys.p256dh, auth: input.keys.auth });
    await inscrever(7, input, undefined);
    expect(db.inscricaoPush.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ usuarioId: 7 }) }));
  });

  it("não toma o endereço de outra pessoa sem as chaves do aparelho", async () => {
    db.inscricaoPush.findUnique.mockResolvedValue({ id: "i1", usuarioId: 3, p256dh: `B${"z".repeat(86)}`, auth: "y".repeat(22) });
    await expect(inscrever(7, input, undefined)).rejects.toBeInstanceOf(InscricaoDeOutroAparelho);
    expect(db.inscricaoPush.updateMany).not.toHaveBeenCalled();
    expect(db.inscricaoPush.update).not.toHaveBeenCalled();
  });
});

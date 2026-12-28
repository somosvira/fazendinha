import { afterEach, beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(), sessao: { updateMany: vi.fn(), deleteMany: vi.fn() }, usuario: { updateMany: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: db }));
import { resolverSessao } from "./sessao.js";

const agora = new Date("2026-12-25T07:00:00Z");
const recente = {
  id: 4, nome: "Teste", email: "exemplo@example.test", dono: false, papel: "consulta", areas: ["financeiro"],
  flags: [], abas: [], status: "ATIVO", sessaoId: "s", ultimoUso: agora, ultimoAcesso: agora,
  expiraEm: new Date(agora.getTime() + 86_400_000),
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(agora);
  db.$queryRaw.mockResolvedValue([recente]);
  db.sessao.updateMany.mockResolvedValue({ count: 1 });
  db.sessao.deleteMany.mockResolvedValue({ count: 1 });
});
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

it("usa uma leitura por chamada recente, sem cache de permissões nem gravação", async () => {
  const usuario = await resolverSessao("sessao");
  expect(usuario?.id).toBe(4);
  expect(usuario).not.toHaveProperty("sessaoId");
  db.$queryRaw.mockResolvedValue([{ ...recente, status: "INATIVO" }]);
  expect(await resolverSessao("sessao")).toBeNull();
  expect(db.$queryRaw).toHaveBeenCalledTimes(2);
  expect(db.sessao.updateMany).not.toHaveBeenCalled();
  expect(db.usuario.updateMany).not.toHaveBeenCalled();
});

it("confere revogação se a renovação perdeu a disputa", async () => {
  db.$queryRaw.mockResolvedValueOnce([{ ...recente, ultimoUso: new Date(+agora - 35_000), ultimoAcesso: null }]).mockResolvedValueOnce([]);
  db.sessao.updateMany.mockResolvedValue({ count: 0 });
  expect(await resolverSessao("sessao")).toBeNull();
  expect(db.usuario.updateMany).not.toHaveBeenCalled();
});

it("renova uma sessão ainda válida perto do vencimento e rejeita a expirada", async () => {
  db.$queryRaw.mockResolvedValueOnce([{ ...recente, expiraEm: new Date(+agora + 1) }]);
  expect((await resolverSessao("sessao"))?.id).toBe(4);
  db.$queryRaw.mockResolvedValueOnce([{ ...recente, expiraEm: agora }]);
  expect(await resolverSessao("sessao")).toBeNull();
  expect(db.sessao.updateMany).toHaveBeenCalledTimes(1);
  expect(db.sessao.deleteMany).toHaveBeenCalledWith({ where: { id: "s", expiraEm: { lte: agora } } });
});

it("não renova de novo uma sessão entre o registro de uso e a atualização do usuário", async () => {
  db.$queryRaw.mockResolvedValueOnce([{ ...recente, ultimoAcesso: null }]);
  expect((await resolverSessao("sessao"))?.id).toBe(4);
  expect(db.sessao.updateMany).not.toHaveBeenCalled();
  expect(db.usuario.updateMany).toHaveBeenCalledWith({
    where: { id: 4, status: "ATIVO", OR: [{ ultimoAcesso: null }, { ultimoAcesso: { lte: new Date(+agora - 30_000) } }] },
    data: { ultimoAcesso: agora },
  });
});

it("renova apenas a sessão quando há acesso recente em outro aparelho", async () => {
  db.$queryRaw.mockResolvedValueOnce([{ ...recente, ultimoUso: new Date(+agora - 30_000) }]);
  expect((await resolverSessao("sessao"))?.id).toBe(4);
  expect(db.sessao.updateMany).toHaveBeenCalledTimes(1);
  expect(db.usuario.updateMany).not.toHaveBeenCalled();
});

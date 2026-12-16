import { beforeEach, expect, it, vi } from "vitest";
import { encerrarRestricao } from "./registros.js";

const m = vi.hoisted(() => ({
  tx: { restricaoReprodutiva: { findFirst: vi.fn(), update: vi.fn() } },
  auditar: vi.fn(),
}));
vi.mock("../transacao.js", () => ({
  transacaoPecuaria: (executar: (tx: typeof m.tx) => Promise<unknown>) => executar(m.tx),
}));
vi.mock("../rebanho/regras.js", async original => ({
  ...await original<typeof import("../rebanho/regras.js")>(),
  travarAnimais: vi.fn(),
  hojeFazendaDate: () => new Date("2026-12-15"),
  auditar: m.auditar,
}));
vi.mock("../fatos.js", () => ({ conferirAnimalNoFato: vi.fn(async () => ({ sexo: "F" })) }));

const restricao = { id: "r", animalId: "a", propriedadeId: 7, data: new Date("2026-12-10"), ate: new Date("2026-12-20") };
const motivo = "Liberação após avaliação";
const encerrar = (data: string) => encerrarRestricao("r", 7, data, motivo, 3);
beforeEach(() => {
  vi.clearAllMocks();
  m.tx.restricaoReprodutiva.findFirst.mockResolvedValue(restricao);
});

it("antecipa o prazo de uma restrição vigente e audita a data original, o motivo e o autor", async () => {
  const depois = { ...restricao, ate: new Date("2026-12-15"), motivoEncerramento: motivo };
  m.tx.restricaoReprodutiva.update.mockResolvedValue(depois);
  await encerrar("2026-12-15");
  expect(m.tx.restricaoReprodutiva.findFirst).toHaveBeenCalledWith({ where: { id: "r", propriedadeId: 7, status: "VALIDO" } });
  expect(m.tx.restricaoReprodutiva.update).toHaveBeenCalledWith({
    where: { id: "r" }, data: { ate: depois.ate, motivoEncerramento: motivo },
  });
  expect(m.auditar).toHaveBeenCalledWith(m.tx, expect.objectContaining({ antes: restricao, depois, usuarioId: 3, acao: "ENCERRAMENTO" }));
});

it.each([
  ["2026-12-09", "2026-12-20"],
  ["2026-12-16", "2026-12-20"],
  ["2026-12-15", "2026-12-15"],
  ["2026-12-12", "2026-12-14"],
])("recusa encerramento inválido em %s com prazo em %s", async (data, ate) => {
  m.tx.restricaoReprodutiva.findFirst.mockResolvedValue({ ...restricao, ate: new Date(ate) });
  await expect(encerrar(data)).rejects.toMatchObject({ campo: "data" });
  expect(m.tx.restricaoReprodutiva.update).not.toHaveBeenCalled();
  expect(m.auditar).not.toHaveBeenCalled();
});

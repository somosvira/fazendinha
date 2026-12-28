import { describe, expect, it, vi } from "vitest";
import { desfazerDestino, desfazerLocalizacao } from "./animais.js";

const { tx, remover } = vi.hoisted(() => {
  const remover = vi.fn();
  const historico = {
    findFirst: async () => ({ propriedadeId: 1 }),
    findMany: async () => [
      { id: "B", desde: new Date("2026-01-02"), ate: null },
      { id: "A", desde: new Date("2026-01-01"), ate: new Date("2026-01-02") },
    ],
    deleteMany: remover,
  };
  return { remover, tx: {
    $executeRaw: vi.fn(), animal: { findUnique: async () => ({ id: "animal" }) },
    baixaAnimal: { findFirst: async () => null }, localizacaoAnimal: historico, finalidadeAnimal: historico,
  } };
});
vi.mock("../transacao.js", () => ({ transacaoPecuaria: (executar: (banco: typeof tx) => unknown) => executar(tx) }));
describe.each([desfazerLocalizacao, desfazerDestino])("%s", desfazer => {
  it("recusa uma confirmação referente a C quando B já foi reaberta", async () => {
    await expect(desfazer("animal", "C", 4, 1)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(remover).not.toHaveBeenCalled();
  });
  it("confere o sítio antes de revelar se a linha mudou", async () => {
    await expect(desfazer("animal", "C", 4, 2)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
  });
});

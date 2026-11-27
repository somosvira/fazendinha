import type { Prisma } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { gravarPartoDeclaradoTx } from "./maternidade.js";

const matriz = {
  sexo: "F",
  dataNascimento: new Date("2018-05-14"),
  dataEntrada: new Date("2025-01-15"),
  partosAntesDaEntrada: 2,
};
const cria = {
  id: "lua",
  dataNascimento: new Date("2024-06-12"),
  nascimentoEstimado: true,
  maeId: null,
  maeExternaId: null,
};

function banco() {
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(0),
    localizacaoAnimal: {
      findFirst: vi.fn().mockResolvedValue({ propriedadeId: 1 }),
    },
    animal: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(matriz),
      findMany: vi.fn().mockResolvedValue([cria]),
    },
    partoDeclarado: {
      findUnique: vi.fn().mockResolvedValue(null),
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockImplementation(async ({ data }) => data),
    },
    criaPartoDeclarado: { findUnique: vi.fn().mockResolvedValue(null) },
    criaParto: { findUnique: vi.fn().mockResolvedValue(null) },
    partoAnimal: {
      count: vi.fn().mockResolvedValue(0),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    auditoriaPecuaria: { create: vi.fn().mockResolvedValue({}) },
  };
  return { tx, prisma: tx as unknown as Prisma.TransactionClient };
}

const entrada = {
  id: "relato",
  crias: [{ animalId: "lua" }],
  saldoAnterior: "INCLUIDO" as const,
};
it("identifica um parto do saldo a partir do nascimento estimado e grava a autoria", async () => {
  const { tx, prisma } = banco();
  await gravarPartoDeclaradoTx(prisma, "estrela", 1, entrada, 7);
  expect(tx.partoDeclarado.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        referencia: "2024-06-12",
        nascimentoEstimado: true,
        saldoAnterior: "INCLUIDO",
        criadoPorId: 7,
      }),
    }),
  );
  expect(tx.auditoriaPecuaria.create).toHaveBeenCalledOnce();
});

it("recusa cria já ligada, referência posterior à entrada e saldo preenchido", async () => {
  const { tx, prisma } = banco();
  tx.criaParto.findUnique.mockResolvedValueOnce({ id: "existente" });
  await expect(
    gravarPartoDeclaradoTx(prisma, "estrela", 1, entrada, 7),
  ).rejects.toThrow(/já tem um parto/i);
  tx.animal.findMany.mockResolvedValueOnce([
    { ...cria, dataNascimento: new Date("2025-02-12") },
  ]);
  await expect(
    gravarPartoDeclaradoTx(prisma, "estrela", 1, entrada, 7),
  ).rejects.toThrow(/anteriores à entrada/i);
  tx.partoDeclarado.count.mockResolvedValueOnce(2);
  await expect(
    gravarPartoDeclaradoTx(prisma, "estrela", 1, entrada, 7),
  ).rejects.toThrow(/já foram identificados/i);
  expect(tx.partoDeclarado.create).not.toHaveBeenCalled();
});

import { describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";

vi.mock("@prisma/client", async (importOriginal) => {
  const client = await importOriginal<typeof import("@prisma/client")>();
  const { Decimal } = await import("@prisma/client/runtime/wasm-compiler-edge");
  return { ...client, Prisma: { ...client.Prisma, Decimal } };
});

import { pagarFolhaSchema, prepararFolhaSchema } from "./folha.schemas.js";
import { valorEmCentavos } from "./regras.js";

describe("valores da folha salarial no runtime do Worker", () => {
  it("valida centavos na preparação e no pagamento", () => {
    const vencimento = "2026-11-01";
    const preparar = { competencia: "2026-10", chave: uid(1), itens: [{ vinculoId: uid(2), vencimento, devido: "100.01" }] };
    expect(prepararFolhaSchema.parse(preparar).itens[0].devido).toBe(100.01);
    expect(prepararFolhaSchema.safeParse({ ...preparar, itens: [{ ...preparar.itens[0], devido: 100.001 }] }).success).toBe(false);

    const baixa = { itemId: uid(3), valor: "50.01" };
    const pagar = { chave: uid(4), itens: [{ ...baixa, saldoEsperado: 100.01 }], debitos: [{ data: vencimento, alocacoes: [baixa] }] };
    expect(pagarFolhaSchema.parse(pagar).debitos[0].alocacoes[0].valor).toBe(50.01);
    expect(pagarFolhaSchema.safeParse({ ...pagar, itens: [{ ...baixa, saldoEsperado: 100.001 }] }).success).toBe(false);
  });

  it.each([NaN, Infinity, -Infinity, "NaN", "Infinity", "-Infinity"])("rejeita valor não finito %s", valor => {
    expect(valorEmCentavos(valor)).toBe(false);
  });
});

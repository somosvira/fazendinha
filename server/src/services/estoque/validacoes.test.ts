import { Prisma } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { quantidadeEstoqueRepresentavel, resolverDataFisica } from "./validacoes.js";

afterEach(() => vi.useRealTimers());

describe("data física", () => {
  it.each([
    ["2026-11-30T23:59:00Z", "2026-11-30"], // 20h59 em São Paulo
    ["2026-12-01T00:00:00Z", "2026-11-30"], // 21h
    ["2026-12-01T02:59:00Z", "2026-11-30"], // 23h59
    ["2026-12-01T03:00:00Z", "2026-12-01"], // meia-noite
  ])("usa o dia da fazenda às %s", (agora, dia) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(agora));
    expect(resolverDataFisica(undefined)).toEqual(new Date(dia));
    expect(resolverDataFisica("2026-11-29")).toEqual(new Date("2026-11-29"));
    expect(resolverDataFisica("2026-12-02")).toBeNull();
  });

  it("recusa dias inexistentes, preserva ano bissexto", () => {
    expect(resolverDataFisica("2026-02-31", "2028-03-01")).toBeNull();
    expect(resolverDataFisica("2026-02-29", "2028-03-01")).toBeNull();
    expect(resolverDataFisica("2028-02-29", "2028-03-01")).toEqual(new Date("2028-02-29"));
  });
});

describe("quantidade física", () => {
  it.each(["0.0001", "1.2345", "1000000000", "NaN", "Infinity", "0", "-1"])("recusa %s", valor => {
    expect(quantidadeEstoqueRepresentavel(new Prisma.Decimal(valor))).toBe(false);
  });

  it("preserva a quantidade máxima e o sinal de ajuste", () => {
    expect(quantidadeEstoqueRepresentavel(new Prisma.Decimal("999999999.999"))).toBe(true);
    expect(quantidadeEstoqueRepresentavel(new Prisma.Decimal("-999999999.999"), { permiteNegativo: true })).toBe(true);
  });
});

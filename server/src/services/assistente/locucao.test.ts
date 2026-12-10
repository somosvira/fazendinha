import { expect, it, vi } from "vitest";
vi.mock("../../env.js", () => ({ env: { JWT_SECRET: "segredo-unitario" } }));
import { emitirLocucao, lerLocucao } from "./locucao.js";
const contexto = "acesso-em-contas";
it("aceita somente resposta assinada para o mesmo contexto do histórico", () => {
  const token = emitirLocucao("Resposta produzida pelo servidor", contexto)!;
  expect(lerLocucao(token, contexto)).toBe("Resposta produzida pelo servidor");
  expect(() => lerLocucao("texto livre", contexto)).toThrow();
  expect(() => lerLocucao(token, "acesso-em-gastos")).toThrow();
  expect(emitirLocucao("x".repeat(4001), contexto)).toBeUndefined();
});
it("recusa locução vencida", () => {
  vi.useFakeTimers();
  try {
    const token = emitirLocucao("Resposta", contexto)!;
    vi.advanceTimersByTime(900001);
    expect(() => lerLocucao(token, contexto)).toThrow();
  } finally {
    vi.useRealTimers();
  }
});

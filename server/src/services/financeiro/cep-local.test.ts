import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: { parceiro: { findMany: mocks.findMany } } }));
import { sugerirCepLocal } from "./cep.js";
it("consulta apenas endereço de parceiros por prefixo, limita e remove duplicatas", async () => {
  mocks.findMany.mockResolvedValue([
    { cep: "12345678", logradouro: "Rua A", bairro: null, cidade: "Cidade", uf: "SP" },
    { cep: "12345-678", logradouro: "Rua A ", bairro: null, cidade: "Cidade", uf: "SP" },
  ]);
  expect(await sugerirCepLocal("12345")).toEqual([{ cep: "12345678", logradouro: "Rua A", cidade: "Cidade", uf: "SP" }]);
  expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tipo: { not: "FUNCIONARIO" }, cep: { startsWith: "12345" } }, take: 10, select: { cep: true, logradouro: true, bairro: true, cidade: true, uf: true } }));
  expect(await sugerirCepLocal("1234")).toEqual([]);
  expect(mocks.findMany).toHaveBeenCalledTimes(1);
});

it("inclui o prefixo formatado de CEPs legados", async () => {
  mocks.findMany.mockResolvedValue([{ cep: "12345-678", logradouro: null, bairro: null, cidade: "Cidade", uf: "SP" }]);
  expect(await sugerirCepLocal("123456")).toEqual([{ cep: "12345678", cidade: "Cidade", uf: "SP" }]);
  expect(mocks.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { tipo: { not: "FUNCIONARIO" }, OR: [{ cep: { startsWith: "123456" } }, { cep: { startsWith: "12345-6" } }] },
  }));
});

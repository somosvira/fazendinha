import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { criarPessoaSchema } from "./schemas.js";

const base = { nome: "Ana Teste", admissao: "2026-11-01", chave: randomUUID() };

it("aceita o cadastro anterior e normaliza os campos do formulário de parceiro", () => {
  expect(criarPessoaSchema.parse(base)).toEqual(base);
  expect(criarPessoaSchema.parse({ ...base, cadastro: { cep: "36000-000", uf: "mg", email: "teste@example.org" } }))
    .toMatchObject({ cadastro: { cep: "36000000", uf: "MG" } });
});

it.each([{ papeis: ["CLIENTE"] }, { tipo: "OUTRO" }, { ativo: false }, { email: "invalido" },
  { documento: "123" }, { cep: "123" }, { telefoneWhatsapp: true }])("rejeita dados inválidos ou reservados %o", cadastro => {
  expect(criarPessoaSchema.safeParse({ ...base, cadastro }).success).toBe(false);
});

it("não aceita alterar dados de um parceiro ao criar o vínculo", () => {
  const entrada = { ...base, parceiroId: randomUUID() };
  expect(criarPessoaSchema.safeParse(entrada).success).toBe(true);
  expect(criarPessoaSchema.safeParse({ ...entrada, cadastro: { telefone: "123" } }).success).toBe(false);
});

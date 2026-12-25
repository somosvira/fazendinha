import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { copiarReferenciaSchema, listarBibliotecaReprodutiva } from "./biblioteca.js";

it("filtra as referências por nome ou fonte e distingue uma lista vazia", () => {
  const [referencia] = listarBibliotecaReprodutiva();
  expect(listarBibliotecaReprodutiva("  " + referencia.nome.toUpperCase())).toContainEqual(referencia);
  expect(listarBibliotecaReprodutiva(referencia.fonte.titulo)).toContainEqual(referencia);
  expect(listarBibliotecaReprodutiva("termo sem resultado")).toEqual([]);
});

it("exige chave, sítio, nome e versão explícitos para criar uma cópia", () => {
  const valida = { chave: randomUUID(), propriedadeId: 7, nome: "Protocolo de teste", versao: 1 };
  expect(copiarReferenciaSchema.parse(valida)).toEqual(valida);
  for (const dados of [{ chave: "" }, { propriedadeId: null }, { nome: " " }, { versao: 0 }, { versao: 1.5 }]) {
    expect(copiarReferenciaSchema.safeParse({ ...valida, ...dados }).success).toBe(false);
  }
});

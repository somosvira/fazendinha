import { expect, it } from "vitest";
import { lerRespostaJson } from "./respostaJson";

it("preserva um rascunho ausente e o descarte sem conteúdo", async () => {
  expect(await lerRespostaJson(Response.json(null))).toBeNull();
  expect(await lerRespostaJson(new Response(null, { status: 204 }), "DELETE")).toBeUndefined();
});

it("não confunde um recibo incompleto com sucesso nem orienta nova gravação às cegas", async () => {
  await expect(lerRespostaJson(new Response('{"id":'), "POST")).rejects.toThrow(/Consulte o registro antes/);
});

it("preserva o erro do domínio e o tratamento de erros HTTP sem JSON", async () => {
  const dados = { error: "Saldo insuficiente", code: "SALDO" };
  expect(await lerRespostaJson(Response.json(dados, { status: 409 }))).toEqual(dados);
  expect(await lerRespostaJson(new Response("<html>", { status: 503 }))).toEqual({});
  expect(await lerRespostaJson(Response.json(null, { status: 403 }))).toEqual({});
});

it("propaga o cancelamento ao ler o corpo", async () => {
  const erro = new DOMException("Cancelado", "AbortError");
  const resposta = new Response();
  resposta.json = () => Promise.reject(erro);
  await expect(lerRespostaJson(resposta)).rejects.toBe(erro);
});

it("recusa uma leitura sem o conteúdo esperado", async () => {
  await expect(lerRespostaJson(new Response(null, { status: 204 }))).rejects.toThrow(/resposta ficou incompleta/);
});

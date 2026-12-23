import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { uid } from "../lib/uid.fixture.js";
import { financeiroRouter } from "./financeiro.js";

const app = new Hono().use("*", async (c, next) => {
  c.set("usuario" as never, { id: 7, dono: true, areas: ["financeiro"], flags: ["lancar", "verValores"], abas: [], status: "ATIVO" } as never);
  await next();
}).route("/", financeiroRouter);
const enviar = (caminho: string, corpo: unknown, method = "POST") => app.request(caminho, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
const inventario = (documentacaoValor: { referencia: string; evidencia: string }) => ({
  tipo: "INVENTARIO_INICIAL", data: "2026-12-23", descricao: "Saldo inicial", documentacaoValor, financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
  itens: [{ produtoId: uid(1), descricao: "Probiótico", quantidade: "12", unidade: "un", valorTotal: "304.44", estocavel: true }],
});

describe("erros de validação do Financeiro", () => {
  it.each([
    [{ referencia: "", evidencia: "Nota do fornecedor" }, "documentacaoValor.referencia", "Informe a referência do inventário ou origem (pelo menos 2 caracteres)."],
    [{ referencia: "NF 123", evidencia: "ok" }, "documentacaoValor.evidencia", "Informe a evidência do valor do inventário (pelo menos 5 caracteres)."],
  ])("aponta o campo do inventário que falta com mensagem legível", async (documentacao, campo, error) => {
    const resposta = await enviar("/financeiro/operacoes", inventario(documentacao));
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toEqual({ error, code: "VALIDACAO", campo });
  });

  it.each([
    ["/financeiro/operacoes/rascunho", { dados: null }, "PUT"],
    ["/financeiro/operacoes/rascunho/confirmacao", { versao: 0 }, "POST"],
    ["/financeiro/operacoes/rascunho/documentos/intencao", {}, "POST"],
    ["/financeiro/operacoes/rascunho/documentos/confirmacao-upload", {}, "POST"],
    [`/financeiro/operacoes/rascunho/documentos/${uid(1)}`, { tipo: "INEXISTENTE" }, "PATCH"],
    [`/financeiro/operacoes/${uid(1)}/estorno`, { motivo: "" }, "POST"],
    [`/financeiro/operacoes/${uid(1)}/documentos/intencao`, {}, "POST"],
    [`/financeiro/operacoes/${uid(1)}/documentos/confirmacao-upload`, {}, "POST"],
    ["/financeiro/transferencias", {}, "POST"],
    [`/financeiro/transacoes/${uid(1)}/estorno`, { motivo: "" }, "POST"],
  ])("%s devolve o erro como texto", async (caminho, corpo, metodo) => {
    const resposta = await enviar(caminho, corpo, metodo);
    expect(resposta.status).toBe(422);
    const dados = await resposta.json();
    expect(dados).toMatchObject({ error: expect.any(String), code: "VALIDACAO", campo: expect.any(String) });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { instalarSitioNaGravacao, MENSAGEM_SITIO_OBRIGATORIO, registrarPerguntaSitio } from "./sitioNaGravacao";

const recusa = () => new Response(JSON.stringify({ error: MENSAGEM_SITIO_OBRIGATORIO, code: "ESCOPO_INVALIDO" }), { status: 422 });
const ok = () => new Response("{}", { status: 201 });

function janela(respostas: Response[]) {
  const fetch = vi.fn(async (_entrada: RequestInfo | URL, _init?: RequestInit) => respostas.shift()!);
  const alvo = { fetch } as unknown as typeof window;
  instalarSitioNaGravacao(alvo);
  return { alvo, fetch };
}

let desfazer: (() => void) | null = null;
afterEach(() => { desfazer?.(); desfazer = null; });

describe("gravação sem sítio", () => {
  it("pergunta o sítio e reenvia o mesmo pedido com o sítio escolhido", async () => {
    const { alvo, fetch } = janela([recusa(), ok()]);
    desfazer = registrarPerguntaSitio(async () => 2);
    const resposta = await alvo.fetch("/api/pecuaria/rebanho/lotes", { method: "POST", body: "{\"nome\":\"L1\"}", headers: { "content-type": "application/json" } });
    expect(resposta.status).toBe(201);
    expect(fetch).toHaveBeenCalledTimes(2);
    const [, init] = fetch.mock.calls[1];
    expect(new Headers(init?.headers).get("X-Propriedade-Id")).toBe("2");
    expect(init?.body).toBe("{\"nome\":\"L1\"}");
  });

  it("sem escolha, devolve a recusa original", async () => {
    const { alvo, fetch } = janela([recusa()]);
    desfazer = registrarPerguntaSitio(async () => null);
    const resposta = await alvo.fetch("/api/financeiro/contas", { method: "POST", body: "{}" });
    expect(resposta.status).toBe(422);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("não pergunta em leituras, com sítio já informado ou em outros erros", async () => {
    const perguntar = vi.fn(async () => 1);
    desfazer = registrarPerguntaSitio(perguntar);
    const leitura = janela([recusa()]);
    await leitura.alvo.fetch("/api/financeiro/contas");
    const comSitio = janela([recusa()]);
    await comSitio.alvo.fetch("/api/financeiro/contas", { method: "POST", headers: { "X-Propriedade-Id": "1" } });
    const outroErro = janela([new Response(JSON.stringify({ error: "Nome obrigatório" }), { status: 422 })]);
    await outroErro.alvo.fetch("/api/financeiro/contas", { method: "POST" });
    expect(perguntar).not.toHaveBeenCalled();
  });
});

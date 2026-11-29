import { describe, expect, it, vi } from "vitest";
import { sugerirCep } from "./cep.js";

const resposta = (dados: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(dados), { status })) as unknown as typeof fetch;
describe("consulta de CEP", () => {
  it("consulta apenas CEP completo e devolve somente campos úteis", async () => {
    const fetch = resposta({ cep: "01001-000", logradouro: "Praça da Sé", bairro: "Sé", localidade: "São Paulo", uf: "SP", ibge: "3550308" });
    expect(await sugerirCep("01001000", fetch)).toEqual([{ cep: "01001000", logradouro: "Praça da Sé", bairro: "Sé", cidade: "São Paulo", uf: "SP" }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await sugerirCep("01001", fetch)).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("preserva campos ausentes e trata CEP inexistente", async () => {
    expect(await sugerirCep("12345678", resposta({ cep: "12345-678", logradouro: "", localidade: "Cidade", uf: "SP" }))).toEqual([{ cep: "12345678", cidade: "Cidade", uf: "SP" }]);
    expect(await sugerirCep("12345678", resposta({ erro: true }))).toEqual([]);
    expect(await sugerirCep("12345678", resposta({ erro: "true" }))).toEqual([]);
  });
  it("interrompe a consulta ao atingir o prazo", async () => {
    vi.useFakeTimers();
    try {
      const consulta = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("abortada"))))) as typeof fetch;
      const resultado = sugerirCep("12345678", consulta);
      const rejeicao = expect(resultado).rejects.toThrow("abortada");
      await vi.advanceTimersByTimeAsync(5000);
      await rejeicao;
    } finally { vi.useRealTimers(); }
  });
  it("rejeita falha, resposta inesperada e CEP divergente", async () => {
    await expect(sugerirCep("12345678", resposta({}, 500))).rejects.toThrow();
    await expect(sugerirCep("12345678", resposta({ cep: "outro" }))).rejects.toThrow();
    await expect(sugerirCep("12345678", resposta({ cep: "87654-321" }))).rejects.toThrow();
  });
});

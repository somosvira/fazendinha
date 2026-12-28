// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { clearSessao, setSessao } from "../lib/auth";
import { setPropriedadeAtiva } from "../propriedadeScope";
import { obterDashboardFinanceiro, listarLancamentosBalanco, listarLancamentosRealizados, obterDetalheLancamentoBalanco } from "./novo-api";

afterEach(() => {
  vi.unstubAllGlobals();
  clearSessao();
  sessionStorage.clear();
});

it("pede o painel resumido explicitamente e mantém o contrato padrão completo", async () => {
  const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  await obterDashboardFinanceiro("2026-12-01", "2026-12-31", { base: false });
  await obterDashboardFinanceiro("2026-12-01", "2026-12-31");
  expect(fetch).toHaveBeenNthCalledWith(1, "/api/financeiro/dashboard?inicio=2026-12-01&fim=2026-12-31&base=0", expect.anything());
  expect(fetch).toHaveBeenNthCalledWith(2, "/api/financeiro/dashboard?inicio=2026-12-01&fim=2026-12-31", expect.anything());
});

it("preserva o escopo solicitado do Balanço independentemente da seleção global", async () => {
  setSessao("teste", { id: 7, nome: "Ana", email: "a@x.test", papel: "proprietario", status: "ATIVO", dono: true, abas: [], areas: ["financeiro"], flags: ["verValores"] });
  setPropriedadeAtiva(9);
  const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response("[]", { status: 200 })));
  vi.stubGlobal("fetch", fetch);
  const { signal } = new AbortController();

  await listarLancamentosBalanco("2026-12-01", "2026-12-31", null, {
    pagina: 2, busca: "ração 04/12", banco: "banco:Sicoob", tipo: "PAGAMENTO", ordem: "valor", direcao: "asc", linha: "lancamento",
  }, signal);
  await obterDetalheLancamentoBalanco("lancamento", 2, signal);
  await listarLancamentosRealizados("2026-12-01", "2026-12-31");

  expect(fetch).toHaveBeenNthCalledWith(1, "/api/financeiro/lancamentos-realizados?inicio=2026-12-01&fim=2026-12-31&visao=balanco&pagina=2&busca=ra%C3%A7%C3%A3o+04%2F12&banco=banco%3ASicoob&tipo=PAGAMENTO&ordem=valor&direcao=asc&linha=lancamento",
    expect.objectContaining({ signal, cache: "no-store" }));
  expect(fetch).toHaveBeenNthCalledWith(2, "/api/financeiro/lancamentos-realizados/lancamento",
    expect.objectContaining({ signal, cache: "no-store" }));
  expect(fetch).toHaveBeenNthCalledWith(3, "/api/financeiro/lancamentos-realizados?inicio=2026-12-01&fim=2026-12-31", expect.anything());
  const headers = fetch.mock.calls.map(([, init]) => new Headers(init.headers));
  expect(headers.map(header => header.get("Authorization"))).toEqual(["Bearer teste", "Bearer teste", "Bearer teste"]);
  expect(headers.map(header => header.get("X-Propriedade-Id"))).toEqual([null, "2", "9"]);
});

it("recusa o corpo truncado do painel mesmo após receber o status 200", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response('{"compromissos":')));
  await expect(obterDashboardFinanceiro()).rejects.toMatchObject({
    name: "ApiError", status: 0, message: expect.stringMatching(/resposta ficou incompleta/),
  });
});

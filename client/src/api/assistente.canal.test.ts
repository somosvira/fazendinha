import { afterEach, beforeEach, expect, it, vi } from "vitest";
const modo = vi.hoisted(() => ({ app: false }));
vi.mock("../lib/modoApp", () => ({ modoAppAtivo: () => modo.app }));
vi.mock("../propriedadeScope", () => ({ comPropriedade: (h: Record<string, string> = {}) => ({ ...h }) }));
import { obterConfiguracaoAssistente } from "./assistente";

const fetchFalso = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
beforeEach(() => { vi.stubGlobal("fetch", fetchFalso); fetchFalso.mockClear(); });
afterEach(() => vi.unstubAllGlobals());
const cabecalhos = () => ((fetchFalso.mock.calls[0] as unknown[])[1] as RequestInit).headers as Record<string, string>;

it("no app, toda chamada do assistente leva o canal app", async () => {
  modo.app = true;
  await obterConfiguracaoAssistente(undefined, 7);
  expect(cabecalhos()).toMatchObject({ "X-Terrano-Canal": "app", "X-Propriedade-Id": "7" });
});

it("fora do app, o assistente segue completo", async () => {
  modo.app = false;
  await obterConfiguracaoAssistente(undefined, 7);
  expect(cabecalhos()["X-Terrano-Canal"]).toBeUndefined();
});

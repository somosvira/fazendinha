// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import { chaveConsulta, consultarComCache, limparConsultasEstoque } from "@/estoque/cacheConsulta";
import { alterarControle } from "@/lib/controles.fixture";
import { ConfiguracaoModoFinanceiro } from "./ConfiguracaoModoFinanceiro";
import { obterConfiguracaoGastos } from "./novo-api";

vi.mock("./novo-api", async importar => ({ ...await importar<typeof import("./novo-api")>(), obterConfiguracaoGastos: vi.fn() }));
vi.mock("../api/propriedades", () => ({
  usePropriedades: () => ({ data: [{ id: 1, nome: "Sul" }, { id: 2, nome: "Norte" }], loading: false }),
}));

const porSitio = { modo: "POR_SITIO", versao: "1", impedimentos: [] };
const unico = { ...porSitio, modo: "UNICO", versao: "2" };

afterEach(() => {
  cleanup();
  limparConsultasEstoque();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("usa uma única leitura e aplica a resposta da troca de estoque às duas seções", async () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(obterConfiguracaoGastos).mockResolvedValue({ versao: "v1", modo: "GASTOS", bancos: [] });
  const pedidos = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "PATCH" ? unico : porSitio));
  vi.stubGlobal("fetch", pedidos);
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={vi.fn()} />, { wrapper: ToastProvider });
  expect(screen.getByRole("status", { name: "Carregando controle de estoque" })).toBeTruthy();
  await screen.findByRole("combobox", { name: "Sítio" });
  expect(pedidos).toHaveBeenCalledTimes(1);
  await alterarControle(screen.getByRole("combobox", { name: "Controle de estoque" }), { target: { value: "UNICO" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar configuração de estoque" }));
  fireEvent.click(await screen.findByRole("button", { name: "Ativar estoque único" }));
  await screen.findByRole("heading", { name: "Modo de operação da fazenda" });
  expect(screen.queryByRole("combobox", { name: "Sítio" })).toBeNull();
  expect(pedidos.mock.calls.map(([, init]) => init?.method ?? "GET")).toEqual(["GET", "PATCH"]);
  expect(obterConfiguracaoGastos).toHaveBeenCalledTimes(2);
});

it("não oferece edição de um escopo antigo se a consulta falha e recupera as duas seções ao repetir", async () => {
  await consultarComCache(chaveConsulta("configuracao"), Promise.resolve(unico));
  const pedidos = vi.fn().mockResolvedValueOnce(Response.json({ erro: "Indisponível" }, { status: 503 }))
    .mockResolvedValueOnce(Response.json(porSitio));
  vi.stubGlobal("fetch", pedidos);
  render(<ConfiguracaoModoFinanceiro podeEditar onSalvo={vi.fn()} />, { wrapper: ToastProvider });
  const repetir = await screen.findByRole("button", { name: "Tentar novamente" });
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(obterConfiguracaoGastos).not.toHaveBeenCalled();
  fireEvent.click(repetir);
  await screen.findByRole("combobox", { name: "Sítio" });
  expect(screen.getByRole("combobox", { name: "Controle de estoque" })).toBeTruthy();
  expect(pedidos).toHaveBeenCalledTimes(2);
});

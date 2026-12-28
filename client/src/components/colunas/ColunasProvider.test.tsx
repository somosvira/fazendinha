// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ColunaTabela } from "../../financeiro/financeiro-ui";
import type { CatalogoColunas } from "./aplicarColunas";
import { ColunasProvider } from "./ColunasProvider";
import { useColunasConfiguradas } from "./useColunasConfiguradas";

const catalogo: CatalogoColunas = { tabela: "rebanho.animais", nome: "Rebanho › Animais", fixa: "brinco", padrao: ["brinco", "lote"], grupos: {} };
const colunas: ColunaTabela<unknown>[] = ["brinco", "lote", "idade"].map(chave => ({ chave, titulo: chave, celula: () => null }));

function Tela() {
  const { colunas: finais, botao, autoria } = useColunasConfiguradas(catalogo, colunas);
  return <div><p data-testid="chaves">{finais.map(c => c.chave).join(",")}</p><p data-testid="autoria">{autoria ?? "sem autoria"}</p>{botao}</div>;
}
const sessao = (u: object) => localStorage.setItem("rionovo:usuario", JSON.stringify({ id: 1, nome: "Rafael", email: "r@x", papel: "proprietario", abas: [], areas: [], flags: [], status: "ATIVO", dono: false, ...u }));
const responder = (corpo: unknown, ok = true) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(corpo), { status: ok ? 200 : 500 }));

beforeEach(() => sessao({ dono: true }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

it("falha ao carregar mantém o padrão, sem autoria", async () => {
  const chamada = responder({ error: "falhou" }, false);
  render(<ColunasProvider><Tela /></ColunasProvider>);
  await waitFor(() => expect(chamada).toHaveBeenCalled());
  expect(screen.getByTestId("chaves").textContent).toBe("brinco,lote");
  expect(screen.getByTestId("autoria").textContent).toBe("sem autoria");
});

it("configuração carregada define ordem e autoria", async () => {
  responder([{ tabela: "rebanho.animais", colunas: ["idade", "brinco"], alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" }]);
  render(<ColunasProvider><Tela /></ColunasProvider>);
  await waitFor(() => expect(screen.getByTestId("chaves").textContent).toBe("idade,brinco"));
  expect(screen.getByTestId("autoria").textContent).toBe("Colunas definidas por Rafael · 21/12/2026");
});

it("dono vê o botão Colunas", async () => {
  responder([]);
  render(<ColunasProvider><Tela /></ColunasProvider>);
  expect(screen.getByRole("button", { name: "Colunas" })).toBeTruthy();
});

it("quem gerencia acessos vê o botão; os demais não", () => {
  responder([]);
  sessao({ flags: ["gerenciarAcessos"] });
  const { unmount } = render(<ColunasProvider><Tela /></ColunasProvider>);
  expect(screen.queryByRole("button", { name: "Colunas" })).toBeTruthy();
  unmount();
  sessao({ flags: ["lancar"] });
  render(<ColunasProvider><Tela /></ColunasProvider>);
  expect(screen.queryByRole("button", { name: "Colunas" })).toBeNull();
});

it("sem provider usa o padrão sem quebrar", () => {
  render(<Tela />);
  expect(screen.getByTestId("chaves").textContent).toBe("brinco,lote");
});

it("botão Colunas só habilita depois que a escolha da fazenda carregou", async () => {
  let responder!: (r: Response) => void;
  vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise<Response>(r => { responder = r; }));
  render(<ColunasProvider><Tela /></ColunasProvider>);
  const botao = screen.getByRole("button", { name: "Colunas" }) as HTMLButtonElement;
  expect(botao.disabled).toBe(true);
  responder(new Response("[]", { status: 200 }));
  await waitFor(() => expect(botao.disabled).toBe(false));
});

it("não busca nas telas sem configuração e compartilha o pedido entre tabelas", async () => {
  const pedido = responder([]);
  const tela = render(<ColunasProvider><p>Consulta comum</p></ColunasProvider>);
  expect(pedido).not.toHaveBeenCalled();
  tela.rerender(<ColunasProvider><Tela /><Tela /></ColunasProvider>);
  await waitFor(() => expect(pedido).toHaveBeenCalledTimes(1));
});

it("não sobrescreve uma escolha desconhecida depois de falha e recarrega no mesmo lugar", async () => {
  const pedido = responder({}, false).mockResolvedValueOnce(Response.error());
  render(<ColunasProvider><Tela /></ColunasProvider>);
  const repetir = await screen.findByRole("button", { name: "Recarregar colunas" });
  expect(screen.queryByRole("button", { name: "Colunas" })).toBeNull();
  pedido.mockResolvedValueOnce(Response.json([{ tabela: "rebanho.animais", colunas: ["idade", "brinco"], alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" }]));
  fireEvent.click(repetir);
  await waitFor(() => expect(screen.getByTestId("chaves").textContent).toBe("idade,brinco"));
  expect((screen.getByRole("button", { name: "Colunas" }) as HTMLButtonElement).disabled).toBe(false);
});

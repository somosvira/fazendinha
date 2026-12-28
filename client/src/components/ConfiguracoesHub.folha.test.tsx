// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfiguracoesHub } from "./ConfiguracoesHub";
import { esquecerStatusConfiguracaoInicial } from "./configuracao-inicial/api";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  esquecerStatusConfiguracaoInicial();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it.each(["/configuracoes/financeiro", "/financeiro/configuracoes"])("não pede o andamento do assistente sem exibi-lo em %s", caminho => {
  window.history.replaceState(null, "", caminho);
  const pedir = vi.fn();
  vi.stubGlobal("fetch", pedir);
  render(<ConfiguracoesHub tab={caminho.startsWith("/financeiro") ? "cadastros" : "config"} isAdmin onNav={vi.fn()} podeCadastros podePecuaria />);
  expect(screen.getByRole("link", { name: "Modo de operação" })).toBeTruthy();
  expect(pedir).not.toHaveBeenCalled();
});

it.each(["/configuracoes", "/configuracoes/pecuaria"])("mantém a navegação e libera os atalhos mesmo se a consulta falhar em %s", async caminho => {
  window.history.replaceState(null, "", caminho);
  const pedir = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", pedir);
  render(<ConfiguracoesHub tab="config" isAdmin onNav={vi.fn()} podeCadastros podePecuaria />);
  const andamento = { name: "Carregando progresso da configuração inicial" };
  expect(screen.getByRole("status", andamento)).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Financeiro" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Genitores externos" })).toBeNull();
  await waitFor(() => expect(screen.queryByRole("status", andamento)).toBeNull());
  expect(screen.getByRole("link", { name: "Genitores externos" })).toBeTruthy();
  expect(pedir).toHaveBeenCalledTimes(1);
});

it.each([true, false])("monta os cartões e o aviso juntos, sem reservar espaço se já concluiu (pendente: %s)", async pendente => {
  window.history.replaceState(null, "", "/configuracoes/pecuaria");
  const eixo = { id: "rebanho", concluido: !pendente, escopos: [] };
  const status = { podeConfigurar: true, pendente, eixos: [eixo], concluidos: pendente ? 0 : 1, total: 1 };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(status)));
  const { container } = render(<ConfiguracoesHub tab="config" isAdmin onNav={vi.fn()} podePecuaria />);
  expect(screen.queryByRole("link", { name: "Genitores externos" })).toBeNull();
  await screen.findByRole("link", { name: "Genitores externos" });
  expect(screen.queryByRole("status", { name: "Carregando progresso da configuração inicial" })).toBeNull();
  expect(!!screen.queryByRole("button", { name: "Continuar configuração" })).toBe(pendente);
  if (!pendente) expect(container.querySelector(".configuracoes-navegacao + .shell-wide")).toBeTruthy();
});

it("não bloqueia os atalhos se a leitura opcional não responder", () => {
  vi.useFakeTimers();
  window.history.replaceState(null, "", "/configuracoes");
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  render(<ConfiguracoesHub tab="config" isAdmin onNav={vi.fn()} podePecuaria />);
  act(() => { vi.advanceTimersByTime(750); });
  expect(screen.getByRole("link", { name: "Genitores externos" })).toBeTruthy();
});

it.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])("respeita os atalhos autorizados de pessoas (%s) e configuração da folha (%s)", (pessoas, folha) => {
  window.history.replaceState(null, "", "/configuracoes/financeiro");
  render(<ConfiguracoesHub tab="config" isAdmin={false} onNav={vi.fn()} podeCategorias={false}
    pessoasHref={pessoas ? "/gestao/pessoas?propriedadeId=7" : undefined}
    folhaHref={folha ? "/configuracoes/financeiro/folha?propriedadeId=7" : undefined} />);
  expect(!!screen.queryByRole("tab", { name: "Financeiro" })).toBe(pessoas || folha);
  expect(!!screen.queryByRole("link", { name: "Pessoas" })).toBe(pessoas);
  expect(!!screen.queryByRole("link", { name: "Configurar folha" })).toBe(folha);
});

it("oferece os nove destinos em cartões na central financeira", () => {
  window.history.replaceState(null, "", "/configuracoes/financeiro");
  render(<ConfiguracoesHub tab="config" isAdmin onNav={vi.fn()} podeCadastros podeCategorias
    pessoasHref="/gestao/pessoas" folhaHref="/configuracoes/financeiro/folha" />);
  expect(screen.getAllByRole("link")).toHaveLength(9);
  expect(screen.getByRole("heading", { name: "Pessoas e folha de pagamento" })).toBeTruthy();
  for (const [pagina, nome] of Object.entries({
    modo: "Modo de operação", contas: "Contas financeiras", parceiros: "Clientes e fornecedores",
    produtos: "Produtos", categorias: "Categorias", grupos: "Grupos de categorias", centros: "Centros de custo",
  })) {
    expect(screen.getByRole("link", { name: nome }).getAttribute("href")).toBe("/financeiro/configuracoes?aba=" + pagina);
  }
  expect(screen.queryByRole("tab", { name: "Categorias" })).toBeNull();
});

it("não oferece contas quando o modo financeiro não usa contas", () => {
  render(<ConfiguracoesHub tab="cadastros" isAdmin={false} onNav={vi.fn()} podeCadastros mostraContas={false} />);
  expect(screen.queryByRole("link", { name: "Contas financeiras" })).toBeNull();
  expect(screen.getByRole("link", { name: "Modo de operação" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Pessoas" })).toBeNull();
});

vi.mock("./Acessos", () => ({ Acessos: () => <button>Convidar pessoa</button> }));
vi.mock("./configuracoes/Sitios", () => ({ Sitios: () => <button>Novo sítio</button> }));

it.each([
  ["/acessos", "acessos", "Convidar pessoa"],
  ["/configuracoes/sitios", "sitios", "Novo sítio"],
] as const)("inicia a lista em paralelo e libera as ações com o aviso em %s", async (caminho, tab, acao) => {
  window.history.replaceState(null, "", caminho);
  let resolver!: (resposta: Response) => void;
  vi.stubGlobal("fetch", () => new Promise<Response>(resolve => { resolver = resolve; }));
  render(<ConfiguracoesHub tab={tab} isAdmin onNav={vi.fn()} />);
  await screen.findByText(acao);
  expect(screen.queryByRole("button", { name: acao })).toBeNull();
  resolver(Response.json({ pendente: false, eixos: [] }));
  await screen.findByRole("button", { name: acao });
});

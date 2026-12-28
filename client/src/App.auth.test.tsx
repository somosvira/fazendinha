// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "./App";
import { definirModoAppParaTeste } from "./lib/modoApp";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("App — gate de autenticação", () => {
  it("redireciona uma rota privada anônima para /signin preservando returnTo", async () => {
    history.replaceState(null, "", "/financeiro/operacoes?status=aberta");
    render(<App />);

    expect(screen.getByRole("heading", { name: "Entrar" })).not.toBeNull();
    await waitFor(() => {
      expect(location.pathname).toBe("/signin");
      expect(new URLSearchParams(location.search).get("returnTo")).toBe("/financeiro/operacoes?status=aberta");
    });
  });

  it.each(["#producao", "#producao-leite", "#sanidade"])("preserva a aba %s e o sítio da ficha ao entrar", async hash => {
    const ficha = "/pecuaria/rebanho/animais/animal-1?sitio=1" + hash;
    history.replaceState(null, "", ficha);
    render(<App />);
    await waitFor(() => expect(new URLSearchParams(location.search).get("returnTo")).toBe(ficha));
  });

  // O app monta sob StrictMode (ver main.tsx), que executa cada efeito duas
  // vezes. O redirecionamento anônimo lê e escreve a mesma URL, então a segunda
  // execução precisa reconhecer que já está numa rota pública e não sobrescrever
  // o returnTo que a primeira gravou.
  it("preserva o returnTo quando o efeito de redirecionamento repete", async () => {
    history.replaceState(null, "", "/financeiro/operacoes?status=aberta");
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    await waitFor(() => expect(location.pathname).toBe("/signin"));
    expect(new URLSearchParams(location.search).get("returnTo")).toBe("/financeiro/operacoes?status=aberta");
  });

  it("leva o e-mail ao recuperar a senha e volta da confirmação com o destino original", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ message: "Verifique seu e-mail." }),
    }));
    const destino = "/financeiro/operacoes?status=aberta";
    history.replaceState(null, "", destino);
    const app = render(<App />);
    await waitFor(() => expect(location.pathname).toBe("/signin"));

    const email = "conta.fixture@example.test";
    const emailCorrigido = "outra.conta@example.test";
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: email } });
    fireEvent.change(screen.getByLabelText("Senha", { exact: true }), { target: { value: "senha-fixture" } });
    fireEvent.click(screen.getByRole("link", { name: "Esqueci a senha" }));

    expect(location.pathname + location.search).toBe("/forgot-password");
    expect(history.state).toEqual({ returnTo: destino });
    expect(screen.getByRole("heading", { name: "Recuperar senha" })).not.toBeNull();
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe(email);
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: emailCorrigido } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));
    await screen.findByRole("heading", { name: "Confira seu e-mail" });
    fireEvent.click(screen.getByRole("link", { name: "Voltar para entrar" }));

    expect(location.pathname).toBe("/signin");
    expect(new URLSearchParams(location.search).get("returnTo")).toBe(destino);
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe(emailCorrigido);
    expect((screen.getByLabelText("Senha", { exact: true }) as HTMLInputElement).value).toBe("");
    expect(JSON.stringify([location.href, history.state, localStorage, sessionStorage])).not.toContain("@example.test");

    app.unmount();
    render(<App />);
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe("");
  });

  it("volta e avança entre login e recuperação mantendo o e-mail editado", async () => {
    history.replaceState(null, "", "/signin");
    render(<App />);

    fireEvent.click(screen.getByRole("link", { name: "Esqueci a senha" }));
    const email = "conta.fixture@example.test";
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: email } });

    history.back();
    await screen.findByRole("heading", { name: "Entrar" });
    expect(location.pathname).toBe("/signin");
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe(email);

    history.forward();
    await screen.findByRole("heading", { name: "Recuperar senha" });
    expect(location.pathname).toBe("/forgot-password");
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe(email);
  });

  it("não normaliza rota pública e converte o alias antigo para a URL canônica", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ valido: true }) });
    vi.stubGlobal("fetch", fetchMock);
    history.replaceState(null, "", "/senha/token-fixture");
    render(<App />);

    expect(screen.getByRole("status").textContent).toContain("Verificando seu link");
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
    expect(screen.getByRole("heading", { name: "Redefinir senha" })).not.toBeNull();
    await screen.findByLabelText("Nova senha");
    await waitFor(() => expect(location.pathname).toBe("/reset-password/token-fixture"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/reset-password/token-fixture");
  });
});

const proprietaria = { id: 712, nome: 'Ana Souza', papel: 'proprietario', email: 'teste@example.invalid', status: 'ATIVO', abas: ['dashboard', 'gastos', 'lancar', 'caixinha', 'cadastros', 'relatorio'], areas: ['financeiro', 'pecuaria'], flags: ['verValores', 'verSalarios', 'lancar', 'exportar', 'gerenciarAcessos'], dono: true };
it.each([
  ["", "2", "Retiro"],
  ["&propriedadeId=1", "1", "Sede"],
])("alinha o seletor e as consultas após entrar em estoque %s", async (query, esperado, nome) => {
  const usuario = proprietaria;
  history.replaceState(null, '', '/estoque?conferir=1' + query);
  sessionStorage.setItem("terrano:intro:seen", "1");
  localStorage.setItem("terrano:sitio-ativo:712", "2");
  const lista: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    const cab = new Headers(init?.headers).get('X-Propriedade-Id');
    const p = String(url).split('?')[0];
    if (p === '/api/estoque/saldos')
      lista.push(String(cab));
    const r: Record<string, unknown> = { '/api/auth/login': { usuario, token: 'teste' },
      '/api/auth/me': { usuario },
      '/api/propriedades': [{ id: 1, nome: 'Sede', ativo: true, principal: true }, { id: 2, nome: 'Retiro', ativo: true, principal: false }],
      '/api/financeiro/configuracao-gastos/cobertura': { modosPorPropriedade: { 1: 'CONTAS', 2: 'CONTAS' } },
      '/api/estoque/configuracao': { modo: 'POR_SITIO', versao: '1', impedimentos: [] },
      '/api/estoque/saldos': [],
      '/api/estoque/movimentos': { itens: [], total: 0 } };
    return Response.json(p.endsWith('/rascunho') ? null : r[p] ?? []);
  }));
  render(<App />);
  await waitFor(() => expect(location.pathname).toBe('/signin'));
  fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: usuario.email } });
  fireEvent.change(screen.getByLabelText("Senha", { exact: true }), { target: { value: 'simulacao' } });
  fireEvent.click(screen.getByRole("button", { name: 'Entrar' }));
  await waitFor(() => expect(lista.length).toBeGreaterThan(0), { timeout: 18000 });
  const topo = await screen.findByRole('button', { name: /Sítio ativo:/ });
  expect(topo.getAttribute("aria-label")).toContain(nome);
  expect(new Set(lista)).toEqual(new Set([esperado]));
  expect(sessionStorage.getItem("terrano:configuracao-inicial:verificada:712")).toBe("1");
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url) === "/api/configuracao-inicial")).toBe(false);
}, 30000);

it("sai localmente mesmo com a rede lenta e mantém a revogação durante a recarga", async () => {
  localStorage.setItem("rionovo:auth-token", "anterior");
  localStorage.setItem("rionovo:usuario", JSON.stringify(proprietaria));
  sessionStorage.setItem("terrano:intro:seen", "1");
  history.replaceState(null, "", "/estoque");
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  render(<App />);
  fireEvent.keyDown(await screen.findByRole("button", { name: "Menu da conta" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Sair" }));
  await screen.findByRole("heading", { name: "Entrar" });
  expect(document.getElementById("main-content")).toBeNull();
  expect(localStorage.getItem("rionovo:auth-token")).toBeNull();
  expect(localStorage.getItem("rionovo:usuario")).toBeNull();
  expect(fetch).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({
    method: "POST", keepalive: true, headers: expect.objectContaining({ authorization: "Bearer anterior" }),
  }));
});

it("fecha a tela antiga quando outra aba muda a conta, sem revogar a nova sessão", async () => {
  localStorage.setItem("rionovo:auth-token", "anterior");
  localStorage.setItem("rionovo:usuario", JSON.stringify(proprietaria));
  sessionStorage.setItem("terrano:intro:seen", "1");
  history.replaceState(null, "", "/estoque");
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  render(<App />);
  expect(document.getElementById("main-content")).toBeTruthy();
  localStorage.setItem("rionovo:auth-token", "nova");
  fireEvent(window, new StorageEvent("storage", { key: "rionovo:auth-token" }));
  await screen.findByRole("heading", { name: "Entrar" });
  expect(document.getElementById("main-content")).toBeNull();
  expect(localStorage.getItem("rionovo:auth-token")).toBe("nova");
});

it("mantém o aviso de acesso sem repetir a navegação no app com perfil exclusivo de Leilões", async () => {
  const usuario = { ...proprietaria, dono: false, papel: "personalizado", areas: ["leiloes"], flags: [], abas: [] };
  localStorage.setItem("rionovo:auth-token", "teste");
  localStorage.setItem("rionovo:usuario", JSON.stringify(usuario));
  sessionStorage.setItem("terrano:intro:seen", "1");
  history.replaceState(null, "", "/avisos");
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  definirModoAppParaTeste(true);
  try {
    render(<App />);
    expect(await screen.findByText("Ana não tem acesso a esta área")).toBeTruthy();
    expect(location.pathname).toBe("/avisos");
    expect(screen.queryByRole("button", { name: "Estoque" })).toBeNull();
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).startsWith("/api/avisos"))).toBe(false);
  } finally {
    definirModoAppParaTeste(null);
  }
});

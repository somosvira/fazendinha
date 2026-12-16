// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "./App";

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

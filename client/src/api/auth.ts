import { comPropriedade } from "../propriedadeScope";
import type { UsuarioSessao } from "../lib/auth";

const JSON_H = { "content-type": "application/json" };

async function ler<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw Object.assign(new Error((body as { error?: string }).error ?? `erro ${res.status}`), { status: res.status });
  }
  return res.json() as Promise<T>;
}

export async function login(email: string, senha: string) {
  const res = await fetch("/api/auth/login", { method: "POST", headers: JSON_H, body: JSON.stringify({ email, senha }) });
  return ler<{ token: string; usuario: UsuarioSessao }>(res);
}

export async function logout(): Promise<void> {
  // A sessão local sai imediatamente. Preserve o pedido de revogação se a aba for fechada ou recarregada.
  await fetch("/api/auth/logout", { method: "POST", headers: comPropriedade(), keepalive: true }).catch(() => {});
}

export async function fetchMe(): Promise<UsuarioSessao | null> {
  const res = await fetch("/api/auth/me", { headers: comPropriedade() });
  if (res.status === 401) return null;
  const body = await ler<{ usuario: UsuarioSessao }>(res);
  return body.usuario;
}

export async function validarConvite(token: string) {
  const res = await fetch(`/api/auth/convite/${encodeURIComponent(token)}`);
  return ler<{ nome: string; email: string }>(res);
}

export async function solicitarRecuperacao(email: string): Promise<string> {
  const res = await fetch("/api/auth/forgot-password", {
    method: "POST",
    headers: JSON_H,
    body: JSON.stringify({ email }),
  });
  return (await ler<{ message: string }>(res)).message;
}

export async function validarReset(token: string): Promise<{ valido: true }> {
  const res = await fetch(`/api/auth/reset-password/${encodeURIComponent(token)}`);
  return ler<{ valido: true }>(res);
}

export async function aceitarConvite(token: string, senha: string) {
  const res = await fetch("/api/auth/convite/aceitar", { method: "POST", headers: JSON_H, body: JSON.stringify({ token, senha }) });
  return ler<{ token: string; usuario: UsuarioSessao }>(res);
}

export async function redefinirSenha(token: string, senha: string) {
  const res = await fetch("/api/auth/reset-password", { method: "POST", headers: JSON_H, body: JSON.stringify({ token, senha }) });
  return ler<{ token: string; usuario: UsuarioSessao }>(res);
}

export async function listarUsuarios(): Promise<UsuarioSessao[]> {
  const res = await fetch("/api/usuarios", { headers: comPropriedade() });
  const body = await ler<{ usuarios: UsuarioSessao[] }>(res);
  return body.usuarios;
}

export async function criarUsuario(nome: string, email: string, papel: string) {
  const res = await fetch("/api/usuarios", { method: "POST", headers: comPropriedade(JSON_H), body: JSON.stringify({ nome, email, papel }) });
  return ler<{ usuario: UsuarioSessao; conviteLink: string }>(res);
}

export async function atualizarUsuario(id: number, patch: { papel?: string; abas?: string[]; areas?: string[]; flags?: string[]; status?: string }) {
  const res = await fetch(`/api/usuarios/${id}`, { method: "PATCH", headers: comPropriedade(JSON_H), body: JSON.stringify(patch) });
  const body = await ler<{ usuario: UsuarioSessao }>(res);
  return body.usuario;
}

export async function revogarUsuario(id: number): Promise<void> {
  const res = await fetch(`/api/usuarios/${id}`, { method: "DELETE", headers: comPropriedade() });
  await ler<{ ok: true }>(res);
}

export async function gerarConvite(id: number): Promise<string> {
  const res = await fetch(`/api/usuarios/${id}/convite`, { method: "POST", headers: comPropriedade() });
  return (await ler<{ conviteLink: string }>(res)).conviteLink;
}

export async function gerarReset(id: number): Promise<string> {
  const res = await fetch(`/api/usuarios/${id}/reset`, { method: "POST", headers: comPropriedade() });
  return (await ler<{ resetLink: string }>(res)).resetLink;
}

import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../lib/uid.fixture.js";
import { exigeArea } from "../middleware/permissao.js";
import type { UsuarioContexto } from "../services/auth/sessao.js";
import { ConfirmacaoContaDesatualizadaError, ContasSemelhantesError } from "../services/financeiro/contas-semelhantes.js";

const mocks = vi.hoisted(() => ({ criar: vi.fn(), atualizar: vi.fn() }));
vi.mock("../services/financeiro/contas.js", () => ({ criarConta: mocks.criar, atualizarConta: mocks.atualizar }));

import { financeiroRouter } from "./financeiro.js";

const operador: UsuarioContexto = {
  id: 7, nome: "Operador", email: "operador@example.test", papel: "secretaria", dono: false,
  areas: ["financeiro"], flags: ["lancar", "verValores"], abas: [], status: "ATIVO",
};

function app(usuario: UsuarioContexto | null) {
  return new Hono<{ Variables: { usuario: UsuarioContexto } }>().use("*", async (c, next) => {
    if (usuario) c.set("usuario", usuario);
    await next();
  }).use("/financeiro/*", exigeArea("financeiro")).route("/", financeiroRouter);
}

const aviso = new ContasSemelhantesError({
  token: "a".repeat(64), propriedadeNome: "Fazenda Horizonte",
  contas: [{ id: uid(4), nome: "Conta existente", instituicao: "Banco Horizonte", agencia: "0001", numeroConta: "0012345", digito: null, ativo: false, correspondencia: "DIGITO_AUSENTE" }],
});
const caminho = "/financeiro/contas";
const cabecalhos = { "content-type": "application/json", "X-Propriedade-Id": "3" };
const criacao = {
  nome: "Operacional", tipo: "BANCO", instituicao: "Banco Horizonte", agencia: "0001", numeroConta: "0012345", titular: "João Silva",
  saldoAbertura: 0, dataSaldoAbertura: "2026-01-01", propriedadeId: 6,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.criar.mockRejectedValue(aviso);
  mocks.atualizar.mockRejectedValue(aviso);
});

describe("confirmação de conta semelhante na API financeira", () => {
  it.each([
    { usuario: null, status: 401 },
    { usuario: { ...operador, areas: ["pecuaria"] }, status: 403 },
    { usuario: { ...operador, flags: ["verValores"] }, status: 403 },
    { usuario: { ...operador, flags: ["lancar"] }, status: 403 },
  ])("recusa POST e PATCH antes de consultar candidatas sem sessão, área ou permissões ($status)", async ({ usuario, status }) => {
    const api = app(usuario);
    const body = JSON.stringify({ ...criacao, confirmacaoContaSemelhante: aviso.contasSemelhantes.token });
    const respostas = await Promise.all([
      api.request(caminho, { method: "POST", headers: cabecalhos, body }),
      api.request(`${caminho}/${uid(1)}`, { method: "PATCH", headers: cabecalhos, body }),
    ]);
    for (const resposta of respostas) {
      expect(resposta.status).toBe(status);
      expect(await resposta.json()).toEqual({ error: status === 401 ? "não autenticado" : expect.stringMatching(/^sem /) });
    }
    expect(mocks.criar).not.toHaveBeenCalled();
    expect(mocks.atualizar).not.toHaveBeenCalled();
  });

  it("entrega o conflito estruturado e encaminha o token no escopo do POST e do PATCH", async () => {
    const api = app(operador);
    const confirmacaoContaSemelhante = aviso.contasSemelhantes.token;
    const respostaCriacao = await api.request(caminho, { method: "POST", headers: cabecalhos, body: JSON.stringify({ ...criacao, confirmacaoContaSemelhante }) });
    const respostaEdicao = await api.request(`${caminho}/${uid(1)}`, { method: "PATCH", headers: cabecalhos, body: JSON.stringify({ ativo: true, confirmacaoContaSemelhante }) });
    for (const resposta of [respostaCriacao, respostaEdicao]) {
      expect(resposta.status).toBe(409);
      expect(await resposta.json()).toEqual({ error: aviso.message, code: "CONTA_SEMELHANTE", contasSemelhantes: aviso.contasSemelhantes });
    }
    expect(mocks.criar).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 6, usuarioId: 7, confirmacaoContaSemelhante }));
    expect(mocks.atualizar).toHaveBeenCalledWith(uid(1), 3, { ativo: true, confirmacaoContaSemelhante }, 7);
  });

  it("mantém o acesso da ponte sem atribuir a confirmação a um usuário real", async () => {
    const donoSintetico = { ...operador, id: 0, dono: true, areas: [], flags: [] };
    const resposta = await app(donoSintetico).request(caminho, { method: "POST", headers: cabecalhos, body: JSON.stringify(criacao) });
    expect(resposta.status).toBe(409);
    expect(mocks.criar).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 6, usuarioId: null }));
  });

  it("retorna confirmação desatualizada sem revelar candidatas", async () => {
    const error = "A conferência mudou. Revise os dados e tente novamente.";
    const code = "CONFIRMACAO_CONTA_DESATUALIZADA";
    mocks.atualizar.mockRejectedValueOnce(new ConfirmacaoContaDesatualizadaError());
    const resposta = await app(operador).request(`${caminho}/${uid(1)}`, {
      method: "PATCH", headers: cabecalhos, body: JSON.stringify({ ativo: true, confirmacaoContaSemelhante: aviso.contasSemelhantes.token }),
    });
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toEqual({ error, code });
  });
});

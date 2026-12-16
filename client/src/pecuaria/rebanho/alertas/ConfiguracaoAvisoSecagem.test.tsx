// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setPropriedadeAtiva } from "../../../propriedadeScope";
import { ConfiguracaoAvisoSecagem } from "./ConfiguracaoAvisoSecagem";
import { rotuloTipo } from "./consulta";

const padrao = { versao: 0, ativo: true, antecedenciaDias: 60 };
const resposta = (valor = padrao) => ({ ok: true, json: async () => valor });
const campo = () => screen.findByRole<HTMLInputElement>("spinbutton", { name: "Dias antes da previsão de parto" });

afterEach(() => {
  cleanup();
  setPropriedadeAtiva(null);
  vi.unstubAllGlobals();
});

it("exibe a configuração global para leitura incluindo a identificação do tipo de alerta", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(resposta()));
  render(<ConfiguracaoAvisoSecagem podeEditar={false} />);
  expect((await campo()).value).toBe("60");
  expect((await campo()).matches(":disabled")).toBe(true);
  expect(screen.queryByRole("button", { name: "Salvar aviso" })).toBeNull();
  expect(rotuloTipo("SECAGEM_PREVISTA", "reproducao")).toBe("Aviso de secagem");
});

it("salva o prazo da fazenda inteira sem herdar o sítio selecionado", async () => {
  setPropriedadeAtiva(7);
  const entrada = { ...padrao, ativo: false, antecedenciaDias: 45 };
  const fetch = vi.fn().mockResolvedValueOnce(resposta()).mockResolvedValueOnce(resposta({ ...entrada, versao: 1 }));
  vi.stubGlobal("fetch", fetch);
  render(<ConfiguracaoAvisoSecagem podeEditar />);
  fireEvent.change(await campo(), { target: { value: "45" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Aviso ativo" }));
  fireEvent.click(screen.getByRole("button", { name: "Salvar aviso" }));
  await screen.findByText(/Aviso salvo/);
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [url, init] of fetch.mock.calls) {
    expect(url).toBe("/api/pecuaria/rebanho/alertas/secagem/configuracao");
    expect(init.headers).not.toHaveProperty("X-Propriedade-Id");
  }
  expect(fetch.mock.calls[1][1].method).toBe("POST");
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(entrada);
  expect((await campo()).value).toBe("45");
});

it("conserva a edição quando há conflito e recarrega a versão vigente sob demanda", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(resposta())
    .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: "Configuração alterada" }) })
    .mockResolvedValueOnce(resposta({ ...padrao, versao: 1, antecedenciaDias: 50 }));
  vi.stubGlobal("fetch", fetch);
  render(<ConfiguracaoAvisoSecagem podeEditar />);
  fireEvent.change(await campo(), { target: { value: "45" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar aviso" }));
  await screen.findByText("Configuração alterada");
  expect((await campo()).value).toBe("45");
  fireEvent.click(screen.getByRole("button", { name: "Recarregar aviso" }));
  expect((await campo()).value).toBe("50");
});

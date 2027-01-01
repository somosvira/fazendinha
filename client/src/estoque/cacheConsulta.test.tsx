// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registrarAjusteEstoque } from "../financeiro/novo-api";
import { uid } from "../lib/uid.fixture";
import { setPropriedadeAtiva } from "../propriedadeScope";
import { transferirEstoque, useSaldos } from "./api";
import { chaveConsulta, consultarComCache, lerConsulta, limparConsultasEstoque } from "./cacheConsulta";

const resposta = (saldo: number) => ({ ok: true, json: async () => [{ produtoId: uid(1), saldo, valor: saldo * 2 }] }) as Response;
function pendente<T>() {
  let resolver!: (valor: T) => void;
  const promessa = new Promise<T>(resolve => { resolver = resolve; });
  return { promessa, resolver };
}

afterEach(() => {
  cleanup();
  limparConsultasEstoque();
  setPropriedadeAtiva(null);
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("consultas de estoque", () => {
  it("uma resposta atrasada não substitui a recarga na tela nem quando a tela é reaberta", async () => {
    const antiga = pendente<Response>();
    const nova = pendente<Response>();
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(antiga.promessa).mockResolvedValueOnce(resposta(8)).mockReturnValue(nova.promessa));
    const tela = renderHook(() => useSaldos());
    act(() => tela.result.current.recarregar());
    await waitFor(() => expect(tela.result.current.data[0]?.saldo).toBe(8));
    await act(async () => antiga.resolver(resposta(10)));
    expect(tela.result.current.data[0]?.saldo).toBe(8);
    tela.unmount();
    const reaberta = renderHook(() => useSaldos());
    expect(reaberta.result.current.data[0]?.saldo).toBe(8);
    await act(async () => nova.resolver(resposta(7)));
    expect(reaberta.result.current.data[0]?.saldo).toBe(7);
  });

  it.each(["sítio", "acesso a valores"])("troca de %s oculta os dados antigos enquanto a nova consulta está pendente", async troca => {
    const sessao = (flags: string[]) => localStorage.setItem("rionovo:usuario", JSON.stringify({ id: 8, flags, areas: ["estoque"], dono: false }));
    sessao(["verValores"]);
    setPropriedadeAtiva(1);
    const nova = pendente<Response>();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(resposta(10)).mockReturnValue(nova.promessa));
    const tela = renderHook(() => useSaldos());
    await waitFor(() => expect(tela.result.current.data[0]?.valor).toBe(20));
    if (troca === "sítio") setPropriedadeAtiva(2);
    else sessao([]);
    tela.rerender();
    expect(tela.result.current.data).toEqual([]);
    expect(tela.result.current.loading).toBe(true);
    await act(async () => nova.resolver({ ok: true, json: async () => [] } as Response));
    expect(tela.result.current.loading).toBe(false);
  });

  it("uma recarga sem rede mantém a conferência, mas a recusa de acesso retira os dados da tela e do cache", async () => {
    const proxima = pendente<Response>();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(resposta(10)).mockRejectedValueOnce(new TypeError("Falha de rede"))
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: "Acesso negado" }) })
      .mockReturnValue(proxima.promessa));
    const tela = renderHook(() => useSaldos());
    await waitFor(() => expect(tela.result.current.data[0]?.saldo).toBe(10));
    act(() => tela.result.current.recarregar());
    await waitFor(() => expect(tela.result.current.erro).toBe("Falha de conexão. Confira sua internet e tente novamente."));
    expect(tela.result.current.data[0]?.saldo).toBe(10);
    act(() => tela.result.current.recarregar());
    await waitFor(() => expect(tela.result.current.erro).toBe("Acesso negado"));
    expect(tela.result.current.data).toEqual([]);
    tela.unmount();
    const reaberta = renderHook(() => useSaldos());
    expect(reaberta.result.current.data).toEqual([]);
    await act(async () => proxima.resolver(resposta(6)));
    expect(reaberta.result.current.data[0]?.saldo).toBe(6);
  });

  it("preserva a leitura ao sair da tela, mas não reaproveita um saldo cuja atualização falhou", async () => {
    const chave = chaveConsulta("saldos");
    await consultarComCache(chave, Promise.resolve(12));
    const cancelamento = new DOMException("Cancelado", "AbortError");
    await expect(consultarComCache(chave, Promise.reject(cancelamento))).rejects.toBe(cancelamento);
    expect(lerConsulta(chave)).toBe(12);
    await expect(consultarComCache(chave, Promise.reject(new Error("HTTP 500")))).rejects.toThrow("HTTP 500");
    expect(lerConsulta(chave)).toBeUndefined();
  });

  it("uma leitura iniciada antes de um ajuste por conferência não repõe o saldo anterior", async () => {
    const chave = chaveConsulta("saldos");
    const antiga = pendente<number>();
    const pedido = consultarComCache(chave, antiga.promessa);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ diferenca: 3 }) }));
    await registrarAjusteEstoque({ produtoId: uid(1), quantidadeContada: 8, saldoEsperado: 5, observacao: "Conferência semanal" });
    antiga.resolver(5);
    await pedido;
    expect(lerConsulta(chave)).toBeUndefined();
  });

  it("descarta o cache mesmo se a resposta da transferência se perder", async () => {
    const chave = chaveConsulta("saldos");
    await consultarComCache(chave, Promise.resolve(10));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sem resposta")));
    await expect(transferirEstoque({ chave: uid(2), produtoId: uid(1), origemId: 1, destinoId: 2,
      quantidade: "2", data: "2026-12-25", motivo: "Abastecimento" })).rejects.toThrow("Sem resposta");
    expect(lerConsulta(chave)).toBeUndefined();
  });
});

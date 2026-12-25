// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { editarPropriedade, listarPropriedades, usePropriedades } from "./propriedades";
import { usePropriedadesConhecidas } from "./propriedadesConhecidas";
import { clearToken, setToken } from "../lib/auth";
import { setPropriedadeAtiva } from "../propriedadeScope";

const lista = (nome: string) => Response.json([{ id: 1, ativo: true, principal: true, nome }]);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); clearToken(); setPropriedadeAtiva(null); });

it("compartilha somente pedidos simultâneos da mesma sessão, sítio e situação", async () => {
  const api = vi.fn(async () => lista("Fazenda"));
  vi.stubGlobal("fetch", api);
  setToken("primeira");
  const inicio = [listarPropriedades(), listarPropriedades({ incluirInativos: false }), listarPropriedades({ incluirInativos: true })];
  setPropriedadeAtiva(17);
  const sitio = listarPropriedades();
  setToken("segunda");
  await Promise.all([...inicio, sitio, listarPropriedades()]);
  expect(api).toHaveBeenCalledTimes(4);
  await listarPropriedades();
  expect(api).toHaveBeenCalledTimes(5);
});

it("não troca sítios atuais pela resposta que começou antes de salvar", async () => {
  let resolver!: (r: Response) => void;
  const api = vi.fn().mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }))
    .mockResolvedValueOnce(Response.json({ id: 1 })).mockResolvedValueOnce(lista("Novo"));
  vi.stubGlobal("fetch", api);
  const { result } = renderHook(() => ({ consulta: usePropriedades(), conhecidos: usePropriedadesConhecidas() }));
  await act(async () => { await editarPropriedade(1, { nome: "Novo" }); });
  await waitFor(() => expect(result.current.consulta.data[0]?.nome).toBe("Novo"));
  await act(async () => { resolver(lista("Antigo")); });
  expect(result.current.consulta.data[0].nome).toBe("Novo");
  expect(result.current.conhecidos[0].nome).toBe("Novo");
});

it("recupera uma falha sem guardar a rejeição", async () => {
  const api = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(lista("Atual"));
  vi.stubGlobal("fetch", api);
  const { result } = renderHook(() => usePropriedades());
  await waitFor(() => expect(result.current.erro).toMatch(/sítios/));
  act(() => result.current.recarregar());
  await waitFor(() => expect(result.current.data[0]?.nome).toBe("Atual"));
  expect(result.current.erro).toBeUndefined();
});

it("reaproveita a leitura do topo ao montar a tela e revalida na recarga explícita", async () => {
  const api = vi.fn().mockResolvedValueOnce(lista("Antes")).mockResolvedValueOnce(lista("Depois"));
  vi.stubGlobal("fetch", api);
  setToken("montagem");
  await listarPropriedades();
  const { result } = renderHook(() => usePropriedades());
  expect(result.current.data[0]?.nome).toBe("Antes");
  expect(api).toHaveBeenCalledTimes(1);
  act(() => result.current.recarregar());
  await waitFor(() => expect(result.current.data[0]?.nome).toBe("Depois"));
  expect(api).toHaveBeenCalledTimes(2);
});

it("limpa os nomes ao trocar de conta e só mostra a nova lista quando chegar", async () => {
  let resolver!: (r: Response) => void;
  const api = vi.fn().mockResolvedValueOnce(lista("Conta anterior"))
    .mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }));
  vi.stubGlobal("fetch", api);
  setToken("conta-a");
  await listarPropriedades();
  setToken("conta-b");
  const { result } = renderHook(() => ({ consulta: usePropriedades(), conhecidos: usePropriedadesConhecidas() }));
  expect(result.current.conhecidos).toEqual([]);
  expect(result.current.consulta.loading).toBe(true);
  await act(async () => resolver(lista("Nova conta")));
  await waitFor(() => expect(result.current.conhecidos[0]?.nome).toBe("Nova conta"));
  expect(api).toHaveBeenCalledTimes(2);
});

it("descarta a leitura em voo se a conta for substituída em outra aba", async () => {
  let primeira!: (r: Response) => void;
  const api = vi.fn().mockImplementationOnce(() => new Promise(resolve => { primeira = resolve; }))
    .mockResolvedValueOnce(lista("Atual"));
  vi.stubGlobal("fetch", api);
  setToken("antiga");
  const { result } = renderHook(() => ({ consulta: usePropriedades(), conhecidos: usePropriedadesConhecidas() }));
  act(() => {
    setToken("outra-aba");
    window.dispatchEvent(new StorageEvent("storage", { key: "rionovo:auth-token" }));
  });
  await waitFor(() => expect(result.current.consulta.data[0]?.nome).toBe("Atual"));
  await act(async () => primeira(lista("Anterior")));
  expect(result.current.consulta.data[0]?.nome).toBe("Atual");
  expect(result.current.conhecidos[0]?.nome).toBe("Atual");
});

it("reconsulta após perder o recibo da alteração de sítio", async () => {
  const api = vi.fn().mockResolvedValueOnce(lista("Anterior"))
    .mockResolvedValueOnce(new Response('{"id":')).mockResolvedValueOnce(lista("Alterado"));
  setToken("edicao");
  vi.stubGlobal("fetch", api);
  const { result } = renderHook(() => usePropriedades());
  await waitFor(() => expect(result.current.data[0]?.nome).toBe("Anterior"));
  await act(async () => {
    await expect(editarPropriedade(1, { nome: "Alterado" })).rejects.toThrow(/confirmação ficou incompleta/);
  });
  await waitFor(() => expect(result.current.data[0]?.nome).toBe("Alterado"));
  expect(api).toHaveBeenCalledTimes(3);
});

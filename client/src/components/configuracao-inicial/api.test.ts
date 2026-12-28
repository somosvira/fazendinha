// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSessao, setSessao } from "../../lib/auth";
import {
  dispensarConfiguracaoInicial, esquecerStatusConfiguracaoInicial, marcarConfiguracaoInicial, ouvirStatus, publicarStatus,
  statusConfiguracaoInicial, type StatusConfiguracaoInicial,
} from "./api";

const usuario = { id: 1, nome: "A", email: "", papel: "operador", dono: false, status: "ATIVO", abas: ["cadastros"], flags: ["lancar"], areas: ["pecuaria"] };
const status: StatusConfiguracaoInicial = { podeConfigurar: true, dispensado: false, eixos: [], concluidos: 0, total: 0, pendente: false };
const fetch = vi.fn();

beforeEach(() => {
  setSessao("teste", usuario);
  vi.stubGlobal("fetch", fetch);
});
afterEach(() => {
  esquecerStatusConfiguracaoInicial();
  clearSessao();
  vi.unstubAllGlobals();
  fetch.mockReset();
});

describe("Leitura compartilhada do assistente", () => {
  it("reutiliza uma consulta em andamento e renova o status na próxima visita", async () => {
    fetch.mockImplementation(async () => Response.json(status));
    const banner = statusConfiguracaoInicial();
    const assistente = statusConfiguracaoInicial(true);
    expect(await assistente).toEqual(await banner);
    expect(fetch).toHaveBeenCalledTimes(1);
    await statusConfiguracaoInicial(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("não sobrepõe uma marcação com a resposta anterior do banner", async () => {
    const ouvir = vi.fn();
    ouvirStatus(ouvir);
    fetch.mockResolvedValueOnce(Response.json(status));
    const consulta = statusConfiguracaoInicial();
    const atual = { ...status, dispensado: true };
    publicarStatus(atual);
    expect(await consulta).toEqual(atual);
    expect(ouvir).toHaveBeenCalledTimes(1);
    expect(ouvir).toHaveBeenCalledWith(atual);
  });

  it("desconsidera respostas de outro perfil e busca o novo recorte", async () => {
    fetch.mockImplementation(async () => Response.json(status));
    await statusConfiguracaoInicial();
    const marcacao = marcarConfiguracaoInicial({ tipo: "CONFERIDO", item: "leite.ordenhas", propriedadeId: 1, marcado: true });
    setSessao("teste", { ...usuario, areas: ["financeiro"] });
    await expect(marcacao).rejects.toThrow(/perfil mudou/);
    await statusConfiguracaoInicial();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("aceita a dispensa do assistente sem corpo na resposta", async () => {
    fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(dispensarConfiguracaoInicial()).resolves.toBeUndefined();
  });

  it.each([200, 204])("permite uma nova leitura após um retorno incompleto com HTTP %s", async codigo => {
    fetch.mockResolvedValueOnce(new Response(null, { status: codigo })).mockResolvedValueOnce(Response.json(status));
    await expect(statusConfiguracaoInicial()).rejects.toThrow(/incompleta/);
    expect(await statusConfiguracaoInicial()).toEqual(status);
  });
});

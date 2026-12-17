import { beforeEach, expect, it, vi } from "vitest";
import { consultarEtapasDoDia } from "./visao-geral-api";
const m = vi.hoisted(() => ({ protocolo: vi.fn() }));
vi.mock("../protocolos/api", async (original) => ({ ...await original<typeof import("../protocolos/api")>(), reqProtocolo: m.protocolo }));
beforeEach(() => vi.resetAllMocks());
const etapa = (i: number) => ({ contextoId: `grupo-${i}`, modo: "COLETIVO", nome: "Programação", modelo: "Modelo", etapaId: "etapa", etapa: "D0", totalAnimais: 6, atendidos: i === 10 ? 6 : 4, pendentes: i === 10 ? 0 : 2, encerrados: 0 });
it("Hoje lê todas as páginas de etapas completas no sítio, incluindo etapa totalmente atendida", async () => {
  const itens = Array.from({ length: 11 }, (_, i) => etapa(i));
  m.protocolo.mockImplementation(async (path: string, sitio: number) => {
    expect(path).toContain("/etapas-do-dia?data=2026-11-07");
    expect(sitio).toBe(7);
    const pagina = Number(
      new URLSearchParams(path.split("?")[1]).get("pagina"),
    );
    return {
      itens: itens.slice((pagina - 1) * 10, pagina * 10),
      total: 11,
      pagina,
      porPagina: 10,
    };
  });
  const dados = await consultarEtapasDoDia(7, "2026-11-07");
  expect(dados).toHaveLength(11);
  expect(dados.at(-1)).toMatchObject({
    totalAnimais: 6,
    atendidos: 6,
    pendentes: 0,
  });
  expect(m.protocolo).toHaveBeenCalledTimes(2);
});
it("página que repetiu identidade não é apresentada como consulta completa", async () => {
  m.protocolo.mockImplementation(async (path: string) => {
    const pagina = Number(new URLSearchParams(path.split("?")[1]).get("pagina"));
    return { itens: pagina === 1 ? Array.from({ length: 10 }, (_, i) => etapa(i)) : [etapa(0)], total: 11, pagina, porPagina: 10 };
  });
  await expect(consultarEtapasDoDia(7, "2026-11-07")).rejects.toThrow(/mudaram entre páginas/);
});

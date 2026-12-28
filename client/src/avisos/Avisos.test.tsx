// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Avisos } from "./Avisos";
import type { Cartao, Painel } from "./consulta";

const aviso: Cartao = {
  chave: "parcela-a", eixo: "financeiro", subeixo: "Folha salarial", titulo: "Folha de novembro",
  resumo: "R$ 200", situacao: "Vence hoje", data: "2026-12-24", sitio: "Boa Vista",
};
const painel: Painel = {
  hoje: "2026-12-24", amanha: "2026-12-25", data: "2026-12-24", consultadoEm: "2026-12-24T15:30:00Z",
  eixos: ["financeiro", "estoque"], folha: true, consolidado: false, falhas: [],
  contagens: { geral: 1, estoque: 0, pecuaria: 0, financeiro: 1 },
  totais: { anteriores: 0, hoje: 1, amanha: 0, proximos: 0, atuais: 0, dia: 1 },
  blocos: [{ grupo: "hoje", total: 1, cursor: null, itens: [aviso] }],
  dias: Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["2026-12-" + (21 + i), i === 3 ? 1 : 0])),
};
const fetcher = vi.fn();
beforeEach(() => {
  history.replaceState(null, "", "/avisos");
  fetcher.mockReset().mockImplementation(async (url: string) => Response.json(url.includes("/parcela-a") ?
    { ...aviso, origem: "Financeiro", detalhes: [["Valor original", "R$ 300"]] } : painel));
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Consulta gerencial", () => {
  it("abre apenas o detalhe de leitura, fecha com Esc e usa só GET", async () => {
    render(<Avisos eixo="geral"/>);
    fireEvent.click(await screen.findByText(aviso.titulo));
    expect(await screen.findByText("Valor original")).toBeTruthy();
    expect(screen.getByRole("dialog").querySelectorAll("button")).toHaveLength(1);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(aviso.titulo)).toBeTruthy();
    for (const [, init] of fetcher.mock.calls) expect(init.method ?? "GET").toBe("GET");
  });
  it("retira o detalhe se a origem deixar de estar disponível após reconsulta", async () => {
    render(<Avisos eixo="financeiro"/>);
    fireEvent.click(await screen.findByText(aviso.titulo));
    await screen.findByText("Valor original");
    fetcher.mockImplementation(async () => Response.json({ ...painel, blocos: [], folha: false }));
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByText("Valor original")).toBeNull());
    expect(screen.queryByText(aviso.titulo)).toBeNull();
  });
  it("seleciona a data sem uma seção extra para o início da antecedência", async () => {
    history.replaceState(null, "", "/avisos?visao=agenda");
    render(<Avisos eixo="geral"/>);
    await screen.findByText(aviso.titulo);
    expect(screen.queryByText(/primeiros avisos/i)).toBeNull();
    expect(screen.queryByRole("option", { name: "Pecuária" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /sexta-feira, 25 de dezembro/i }));
    await waitFor(() => expect(fetcher.mock.calls.at(-1)?.[0]).toContain("data=2026-12-25"));
    fireEvent.click(await screen.findByRole("button", { name: "Próxima semana" }));
    await waitFor(() => expect(fetcher.mock.calls.at(-1)?.[0]).toContain("data=2026-12-31"));
  });
  it("separa indisponibilidade de uma lista vazia e oculta filtros sem autorização", async () => {
    fetcher.mockImplementation(async () => Response.json({ ...painel, falhas: ["Estoque"], folha: false, blocos: [] }));
    render(<Avisos eixo="geral"/>);
    expect((await screen.findByRole("alert")).textContent).toContain("Contagens parciais");
    expect(screen.queryByRole("option", { name: "Folha salarial" })).toBeNull();
    expect(screen.queryByText("Nenhum aviso")).toBeNull();
  });
});

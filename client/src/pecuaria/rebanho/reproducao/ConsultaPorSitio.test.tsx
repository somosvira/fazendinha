// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConsultaPorSitio } from "./ConsultaPorSitio";
import { listarPropriedades } from "../../../api/propriedades";
import { EVENTO_PEDIR_SITIO, getPropriedadeAtiva, setPropriedadeAtiva } from "../../../propriedadeScope";
vi.mock("../../../api/propriedades", () => ({ listarPropriedades: vi.fn() }));
const sitio = (id: number, nome: string, ativo = true) => ({ id, nome, apelido: null, cidade: null, uf: null, principal: id === 7, ativo, ordem: id });
beforeEach(() => { vi.resetAllMocks(); setPropriedadeAtiva(null); window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=partos"); });
afterEach(() => { cleanup(); setPropriedadeAtiva(null); });
it("em Todos os sítios oferece os sítios para escolher ali mesmo, sem assumir um", async () => {
  vi.mocked(listarPropriedades).mockResolvedValue([sitio(7, "Escola"), sitio(8, "Destino")]);
  const pedidos: (number | null)[] = [];
  const ouvir = (e: Event) => pedidos.push((e as CustomEvent<number | null>).detail);
  window.addEventListener(EVENTO_PEDIR_SITIO, ouvir);
  render(<ConsultaPorSitio>{id => <p>Dados {id}</p>}</ConsultaPorSitio>);
  await screen.findByRole("heading", { name: "Escolha um sítio" });
  expect(screen.queryByText(/Dados/)).toBeNull();
  expect(getPropriedadeAtiva()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Destino" }));
  expect(pedidos).toEqual([8]);
  window.removeEventListener(EVENTO_PEDIR_SITIO, ouvir);
});
it("ignora sítio vindo do endereço: o escopo é só o da sidebar", async () => {
  window.history.replaceState(null, "", "/pecuaria/relatorios?sitio=8");
  vi.mocked(listarPropriedades).mockResolvedValue([sitio(7, "Escola"), sitio(8, "Destino")]);
  render(<ConsultaPorSitio>{id => <p>Dados {id}</p>}</ConsultaPorSitio>);
  await screen.findByRole("heading", { name: "Escolha um sítio" });
  expect(screen.queryByText("Dados 8")).toBeNull();
});
it("com um único sítio ativo consulta esse sítio direto", async () => {
  vi.mocked(listarPropriedades).mockResolvedValue([sitio(7, "Escola"), sitio(8, "Arquivado", false)]);
  render(<ConsultaPorSitio>{id => <p>Dados {id}</p>}</ConsultaPorSitio>);
  await screen.findByText("Dados 7");
});
it("não disfarça falha de leitura como ausência de sítios", async () => {
  vi.mocked(listarPropriedades).mockRejectedValueOnce(new Error("Falha ao carregar"));
  render(<ConsultaPorSitio>{id => <p>Dados {id}</p>}</ConsultaPorSitio>);
  await screen.findByRole("alert"); expect(screen.queryByText(/Nenhum sítio/)).toBeNull();
  vi.mocked(listarPropriedades).mockResolvedValue([]);
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByText("Nenhum sítio disponível para consulta.");
});
it("usa sítio global diretamente sem consultar a lista", () => {
  setPropriedadeAtiva(7);
  render(<ConsultaPorSitio>{id => <p>Dados {id}</p>}</ConsultaPorSitio>);
  expect(screen.getByText("Dados 7")).toBeTruthy(); expect(listarPropriedades).not.toHaveBeenCalled();
});
it("trocar o sítio na sidebar descarta o estado da área do sítio anterior", () => {
  function Rascunho({ id }: { id: number }) { const [texto, setTexto] = useState(""); return <label>Rascunho {id}<input value={texto} onChange={e => setTexto(e.target.value)} /></label>; }
  setPropriedadeAtiva(7);
  const { rerender } = render(<ConsultaPorSitio>{id => <Rascunho id={id} />}</ConsultaPorSitio>);
  fireEvent.change(screen.getByLabelText("Rascunho 7"), { target: { value: "conferência do sítio 7" } });
  setPropriedadeAtiva(8);
  rerender(<ConsultaPorSitio>{id => <Rascunho id={id} />}</ConsultaPorSitio>);
  expect((screen.getByLabelText("Rascunho 8") as HTMLInputElement).value).toBe("");
});
it("mostra o cabeçalho próprio só junto do aviso de escolher sítio", async () => {
  vi.mocked(listarPropriedades).mockResolvedValue([sitio(7, "Escola"), sitio(8, "Destino")]);
  render(<ConsultaPorSitio cabecalhoAviso={<h1>Programar protocolo</h1>}>{id => <p>Dados {id}</p>}</ConsultaPorSitio>);
  await screen.findByRole("heading", { name: "Escolha um sítio" });
  expect(screen.getByRole("heading", { name: "Programar protocolo" })).toBeTruthy();
});
it("com muitos sítios, Escolher sítio abre o seletor de sítio do topo", async () => {
  vi.mocked(listarPropriedades).mockResolvedValue(Array.from({ length: 7 }, (_, i) => sitio(i + 1, `Sítio ${i + 1}`)));
  // jsdom não faz layout: marca como visível só o que recebe data-visivel.
  const rects = vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) { return (this.dataset.visivel ? [{}] : []) as unknown as DOMRectList; });
  const abriuSeletor = vi.fn();
  render(<>
    <button className="app-header-escopo" data-visivel="1" onPointerDown={abriuSeletor}>Sítio ativo</button>
    <ConsultaPorSitio>{id => <p>Dados {id}</p>}</ConsultaPorSitio>
  </>);
  fireEvent.click(await screen.findByRole("button", { name: "Escolher sítio" }));
  expect(abriuSeletor).toHaveBeenCalledTimes(1);
  rects.mockRestore();
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { CabecalhoProtocolo } from "../protocolos/api";
import { ListaProtocolosReprodutivos, secaoProtocolo } from "./ListaProtocolosReprodutivos";
vi.mock("../../../api/propriedades", () => ({ listarPropriedades: vi.fn(async () => [{ id: 1, nome: "Sede", apelido: null }, { id: 2, nome: "Retiro", apelido: null }]) }));
afterEach(cleanup);
function grupo(id: string, contagens: Partial<CabecalhoProtocolo["contagens"]> = {}, status = "ABERTA"): CabecalhoProtocolo {
  return { id, modo: "COLETIVO", tipo: "REPRODUTIVO", nome: id, protocolo: {id:"m1",nome:"Preparo",versao:3}, propriedadeId:1, inicioReferencia:"2026-11-20T12:00:00Z", precisaoTemporal:"DIA", status, animal:null, participantesTotal:8, contagens:{total:8,atendidos:0,pendentes:0,atrasadas:0,naoAtendidos:0,adiados:0,semRegistro:0,previstos:8,regularizacoes:0,encerradas:0,...contagens} };
}
describe("protocolos agrupados pela evidência operacional", () => {
  it("não transforma previsão passada em execução nem execução futura em programado", () => {
    expect(secaoProtocolo({...grupo("Previsto"),inicioReferencia:"2020-01-01T12:00:00Z"})).toBe("Programados");
    expect(secaoProtocolo(grupo("Em execução", {previstos:7,atendidos:1}))).toBe("Em execução");
    expect(secaoProtocolo(grupo("Resultado", {previstos:0,atendidos:8,pendenciasOperacionais:0,pendentes:8,acompanhamentosPendentes:8}))).toBe("Aguardando resultados");
    expect(secaoProtocolo(grupo("Pendência", {previstos:0,atendidos:7,pendenciasOperacionais:1,acompanhamentosPendentes:1}))).toBe("Em execução");
  });
  it("vai para o histórico ao terminar todas as etapas e volta se uma for reaberta", () => {
    expect(secaoProtocolo(grupo("Concluído", {previstos:0,atendidos:7,encerradas:1,pendenciasOperacionais:0,acompanhamentosPendentes:0}))).toBe("Histórico");
    expect(secaoProtocolo(grupo("Reaberto", {previstos:0,atendidos:7,semRegistro:1,pendenciasOperacionais:1,pendentes:1}))).toBe("Em execução");
    expect(secaoProtocolo(grupo("Etapa futura", {previstos:1,atendidos:7,pendenciasOperacionais:0,acompanhamentosPendentes:0}))).toBe("Em execução");
    expect(secaoProtocolo(grupo("Sem etapas", {total:0,previstos:0}))).toBe("Em execução");
  });
  it("preserva histórico, estados desconhecidos, nomes e navegação contextual sem tag de situação", () => {
    const abrir=vi.fn();
    render(<ListaProtocolosReprodutivos itens={[grupo("Novilhas"),grupo("Outubro",{},"ENCERRADA"),grupo("Legado",{},"LEGADO")]} sitio={1} aoAbrir={abrir}/>);
    expect(within(screen.getByRole("region",{name:"Histórico"})).getAllByRole("link",{name:"Outubro"})[0]).toBeTruthy();
    expect(within(screen.getByRole("region",{name:"A conferir"})).getAllByRole("link",{name:"Legado"})[0]).toBeTruthy();
    expect(screen.queryByRole("columnheader",{name:"Situação"})).toBeNull();
    const link=screen.getAllByRole("link",{name:"Novilhas"})[0];
    expect(link.getAttribute("href")).toContain("sitio=1");
    fireEvent.click(link);
    expect(abrir).toHaveBeenCalledWith("Novilhas");
  });
});

it("em Todos os sítios mostra o sítio de cada protocolo e o link leva ao sítio dele", async () => {
  const abrir = vi.fn();
  render(<ListaProtocolosReprodutivos itens={[grupo("Sede A"), { ...grupo("Retiro B"), propriedadeId: 2 }]} aoAbrir={abrir} />);
  expect(await screen.findByText("Retiro")).toBeTruthy();
  expect(screen.getAllByRole("columnheader", { name: "Sítio" }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("link", { name: "Retiro B" })[0].getAttribute("href")).toContain("sitio=2");
});

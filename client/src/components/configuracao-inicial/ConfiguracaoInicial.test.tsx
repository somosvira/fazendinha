// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { StatusConfiguracaoInicial } from "./api";

const api = vi.hoisted(() => ({ consultar: vi.fn(), marcar: vi.fn(), dispensar: vi.fn() }));
vi.mock("./api", async (original) => {
  const real = await original<typeof import("./api")>();
  return { ...real, statusConfiguracaoInicial: () => api.consultar(), consultarConfiguracaoInicial: api.consultar, marcarConfiguracaoInicial: api.marcar, dispensarConfiguracaoInicial: api.dispensar };
});
const navegar = vi.hoisted(() => vi.fn());
vi.mock("../../router", () => ({ navegarPara: navegar }));

import { ConfiguracaoInicial } from "./ConfiguracaoInicial";
import { BannerConfiguracaoInicial, FaixaRetornoConfiguracaoInicial } from "./BannerConfiguracaoInicial";
import { esquecerStatusConfiguracaoInicial, ouvirStatus } from "./api";
import { lembrarRetorno } from "./catalogo";

const status = (sobre: Partial<StatusConfiguracaoInicial> = {}): StatusConfiguracaoInicial => ({
  podeConfigurar: true, dispensado: false, concluidos: 1, total: 3, pendente: true,
  eixos: [
    { id: "rebanho", porSitio: false, podeNaoSeAplicar: false, concluido: true, escopos: [{ sitio: null, naoSeAplica: false, concluido: true, itens: [{ id: "rebanho.cadastros", essencial: true, situacao: "conferido", conferidoEm: "2026-12-01T12:00:00Z", conferidoPor: "Ana" }] }] },
    { id: "leite", porSitio: true, podeNaoSeAplicar: true, concluido: false, escopos: [
      { sitio: { id: 1, nome: "Rio Novo" }, naoSeAplica: false, concluido: false, itens: [
        { id: "leite.ordenhas", essencial: true, situacao: "conferir", detalhe: "Padrão: 2 ordenhas, produção pelos tanques" },
        { id: "leite.tanques", essencial: true, situacao: "pendente" },
        { id: "leite.bezerreiro", essencial: true, situacao: "configurado" },
        { id: "leite.coleta", essencial: false, situacao: "opcional" }] },
      { sitio: { id: 2, nome: "Boa Vista" }, naoSeAplica: true, concluido: true, itens: [] }] },
    { id: "nutricao", porSitio: true, podeNaoSeAplicar: false, concluido: false, escopos: [{ sitio: { id: 1, nome: "Rio Novo" }, naoSeAplica: false, concluido: false, itens: [{ id: "nutricao.fechamento", essencial: true, situacao: "pendente" }] }] },
  ],
  ...sobre,
});

beforeEach(() => { esquecerStatusConfiguracaoInicial(); sessionStorage.clear(); window.history.replaceState(null, "", "/configuracoes/inicial"); });
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("Configuração inicial (#412)", () => {
  it("permite repetir a leitura que falhou sem perder o eixo solicitado", async () => {
    window.history.replaceState(null, "", "/configuracoes/inicial?eixo=nutricao");
    api.consultar.mockRejectedValueOnce(new Error("Sem conexão.")).mockResolvedValueOnce(status());
    render(<ConfiguracaoInicial />);
    expect(screen.getByRole("status").textContent).toContain("Carregando");
    expect((await screen.findByRole("alert")).textContent).toContain("Sem conexão.");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("heading", { name: /Nutrição/ })).toBeTruthy();
    expect(api.consultar).toHaveBeenCalledTimes(2);
  });

  it("começa no primeiro eixo pendente, explica cada item e separa os opcionais", async () => {
    api.consultar.mockResolvedValue(status());
    render(<ConfiguracaoInicial />);
    expect(await screen.findByRole("heading", { name: "Produção de leite" })).toBeTruthy();
    expect(screen.getByText("1 de 3 eixos")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Rebanho/ }).textContent).toMatch("Concluído");
    expect(screen.getByText("Ordenhas e fonte da produção")).toBeTruthy();
    expect(screen.getByText("Padrão pronto · conferir")).toBeTruthy();
    expect(screen.getByText("2 essenciais pendentes")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Opcional/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Boa Vista/ }).textContent).toMatch("Não produz leite");
  });

  it("marca conferência e desliga o eixo do sítio que não produz leite", async () => {
    api.consultar.mockResolvedValue(status());
    api.marcar.mockResolvedValue(status());
    render(<ConfiguracaoInicial />);
    fireEvent.click(await screen.findByRole("button", { name: "Marcar como conferido" }));
    await waitFor(() => expect(api.marcar).toHaveBeenCalledWith({ tipo: "CONFERIDO", item: "leite.ordenhas", propriedadeId: 1, marcado: true }));
    fireEvent.click(screen.getByRole("switch", { name: /Rio Novo produz leite/ }));
    await waitFor(() => expect(api.marcar).toHaveBeenLastCalledWith({ tipo: "NAO_SE_APLICA", item: "leite", propriedadeId: 1, marcado: true }));
  });

  it("mantém o eixo e o sítio atuais ao concluir o último item pendente", async () => {
    api.consultar.mockResolvedValue(status());
    const atualizado = status();
    atualizado.eixos[1].concluido = true;
    atualizado.eixos[1].escopos[0].concluido = true;
    atualizado.eixos[1].escopos[0].naoSeAplica = true;
    api.marcar.mockResolvedValue(atualizado);
    render(<ConfiguracaoInicial />);
    const produz = await screen.findByRole<HTMLInputElement>("switch", { name: /Rio Novo produz leite/ });
    fireEvent.click(produz);
    await waitFor(() => expect(produz.checked).toBe(false));
    expect(screen.getByRole("heading", { name: "Produção de leite" })).toBeTruthy();
    expect(window.location.search).toBe("?eixo=leite&sitio=1");
    expect(screen.queryByText("Ordenhas e fonte da produção")).toBeNull();
  });

  it("evita marcações concorrentes e mantém os controles disponíveis para repetir após uma falha", async () => {
    api.consultar.mockResolvedValue(status());
    api.marcar.mockRejectedValueOnce(new Error("Falha ao salvar.")).mockResolvedValueOnce(status());
    render(<ConfiguracaoInicial />);
    const conferir = await screen.findByRole("button", { name: "Marcar como conferido" });
    fireEvent.click(conferir);
    expect(screen.getByRole<HTMLInputElement>("switch").disabled).toBe(true);
    expect((await screen.findByRole("alert")).textContent).toBe("Falha ao salvar.");
    fireEvent.click(screen.getByRole("button", { name: "Marcar como conferido" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(api.marcar).toHaveBeenCalledTimes(2);
  });

  it("permite sair sem divulgar uma dispensa que o servidor recusou", async () => {
    api.consultar.mockResolvedValue(status());
    api.dispensar.mockRejectedValueOnce(new Error("Falha ao salvar."));
    const publicou = vi.fn();
    ouvirStatus(publicou);
    render(<ConfiguracaoInicial />);
    fireEvent.click(await screen.findByRole("button", { name: "Sair e continuar depois" }));
    await waitFor(() => expect(navegar).toHaveBeenCalledWith("/configuracoes"));
    expect(publicou).not.toHaveBeenCalled();
  });

  it("abre a tela do item no sítio escolhido e lembra o caminho de volta", async () => {
    api.consultar.mockResolvedValue(status());
    const trocar = vi.fn();
    render(<ConfiguracaoInicial onSelecionarSitio={trocar} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cadastrar tanque" }));
    expect(trocar).toHaveBeenCalledWith(1);
    expect(navegar).toHaveBeenCalledWith("/configuracoes/pecuaria/producao/leite");
    expect(JSON.parse(sessionStorage.getItem("terrano:configuracao-inicial:retorno")!)).toMatchObject({ eixo: "leite", sitio: 1 });
  });

  it("sair e continuar depois grava a dispensa e volta a Configurações", async () => {
    api.consultar.mockResolvedValue(status());
    api.dispensar.mockResolvedValue(undefined);
    render(<ConfiguracaoInicial />);
    fireEvent.click(await screen.findByRole("button", { name: "Sair e continuar depois" }));
    await waitFor(() => expect(navegar).toHaveBeenCalledWith("/configuracoes"));
    expect(api.dispensar).toHaveBeenCalled();
  });

  it("perfil sem permissão vê só a explicação", async () => {
    api.consultar.mockResolvedValue(status({ podeConfigurar: false, pendente: false }));
    render(<ConfiguracaoInicial />);
    expect(await screen.findByText(/Seu perfil não pode alterar/)).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Eixos da configuração" })).toBeNull();
  });
});

describe("Banner e faixa de retorno", () => {
  it("lista os eixos pendentes com os sítios e some quando os essenciais terminam", async () => {
    const { rerender } = render(<BannerConfiguracaoInicial status={status()} />);
    const banner = screen.getByRole("region", { name: /faltam 2 eixos/ });
    expect(within(banner).getByText("Produção de leite · Rio Novo")).toBeTruthy();
    fireEvent.click(within(banner).getByRole("button", { name: "Continuar configuração" }));
    expect(navegar).toHaveBeenCalledWith("/configuracoes/inicial");
    rerender(<BannerConfiguracaoInicial status={status({ pendente: false, concluidos: 3 })} />);
    expect(screen.queryByRole("region")).toBeNull();
    rerender(<BannerConfiguracaoInicial status={status({ podeConfigurar: false, pendente: false })} />);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("a faixa volta ao eixo e ao sítio de origem", async () => {
    window.history.replaceState(null, "", "/configuracoes/pecuaria/producao/leite");
    lembrarRetorno({ eixo: "leite", sitio: 1, sitioNome: "Rio Novo" });
    render(<FaixaRetornoConfiguracaoInicial />);
    expect(screen.getByRole("region", { name: "Configuração inicial" }).textContent).toMatch("Produção de leite · Rio Novo");
    fireEvent.click(screen.getByRole("button", { name: "Voltar à configuração inicial" }));
    expect(navegar).toHaveBeenCalledWith("/configuracoes/inicial?eixo=leite&sitio=1");
  });
});

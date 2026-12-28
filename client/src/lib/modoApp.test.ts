// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { UsuarioSessao } from "./auth";
import { definirModoAppParaTeste, modoAppAtivo, prepararModoApp, publicarManifestoTablet } from "./modoApp";
import { vi } from "vitest";
import { ABAS } from "../data/acessos";
import { paginaInicialAutorizada, podeAcessarCaminho, podeAcessarTab } from "../navegacaoAuth";

const dono: UsuarioSessao = {
  id: 1,
  nome: "Dono Teste",
  email: "dono.fixture@example.test",
  papel: "dono",
  abas: ABAS.map((aba) => aba.id),
  areas: ["financeiro", "pecuaria", "leiloes"],
  flags: [],
  status: "ATIVO",
  dono: true,
};

afterEach(() => {
  definirModoAppParaTeste(null);
  sessionStorage.clear();
  document.head.replaceChildren();
  delete document.documentElement.dataset.modoApp;
  window.history.replaceState(null, "", "/");
});

describe("modo app do celular", () => {
  it("fica desligado no sistema aberto normalmente", () => {
    window.history.replaceState(null, "", "/financeiro");
    prepararModoApp();
    expect(modoAppAtivo()).toBe(false);
    expect(document.head.querySelector('link[rel="manifest"]')).toBeNull();
    expect(podeAcessarTab(dono, "pec-rebanho")).toBe(true);
  });

  it("entra por /app, segue para o Financeiro e publica o manifesto", () => {
    window.history.replaceState(null, "", "/app");
    prepararModoApp();
    expect(modoAppAtivo()).toBe(true);
    expect(window.location.pathname).toBe("/financeiro");
    expect(sessionStorage.getItem("terrano:modo-app")).toBe("1");
    expect(document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/pwa/manifest.webmanifest");
  });

  it("libera só a consulta do Financeiro (sem configurações nem formulários de criação), e do Estoque, mesmo para o dono", () => {
    definirModoAppParaTeste(true);
    for (const caminho of ["/relatorios", "/relatorios/novo", "/relatorios/modelos/1004", "/pecuaria/relatorios?tipo=builder"]) {
      expect(podeAcessarCaminho(dono, caminho), caminho).toBe(false);
    }
    for (const caminho of ["/financeiro", "/financeiro/gastos-recorrentes", "/gestao/pessoas", "/financeiro/operacoes", "/financeiro/contas", "/financeiro/balanco", "/financeiro/relatorios", "/estoque", "/estoque/produtos/abc"]) {
      expect(podeAcessarCaminho(dono, caminho), caminho).toBe(true);
    }
    for (const caminho of ["/financeiro/gastos-recorrentes?aba=configuracao", "/configuracoes/financeiro/folha", "/financeiro/configuracoes", "/financeiro/configuracoes/categorias", "/financeiro/operacoes/nova", "/financeiro/relatorios/novo", "/pecuaria/rebanho", "/leiloes/arremates", "/gerencial", "/assistente", "/metas", "/configuracoes", "/acessos", "/configuracoes/sitios", "/configuracoes/pecuaria/rebanho/categorias"]) {
      expect(podeAcessarCaminho(dono, caminho), caminho).toBe(false);
    }
    expect(paginaInicialAutorizada(dono)).toBe("/financeiro");
  });
});

describe("app do tablet da sanidade", () => {
  const instalada = (valor: boolean) => vi.spyOn(window, "matchMedia").mockReturnValue({ matches: valor } as MediaQueryList);
  afterEach(() => vi.restoreAllMocks());

  it("a página do tablet publica o próprio manifesto e o retira ao sair", () => {
    window.history.replaceState(null, "", "/pecuaria/sanidade/tablet");
    prepararModoApp();
    const sair = publicarManifestoTablet();
    expect(document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/pwa/tablet.webmanifest");
    sair();
    expect(document.head.querySelector('link[rel="manifest"]')).toBeNull();
  });

  it("instalado, o tablet não vira o app do celular", () => {
    instalada(true);
    window.history.replaceState(null, "", "/pecuaria/sanidade/tablet/aprovacao");
    prepararModoApp();
    expect(modoAppAtivo()).toBe(false);
    expect(podeAcessarTab(dono, "pec-rebanho")).toBe(true);
    expect(document.head.querySelector('link[rel="manifest"]')).toBeNull();
    publicarManifestoTablet();
    expect(document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/pwa/tablet.webmanifest");
  });

  it("instalado fora do tablet, continua sendo o app do celular", () => {
    instalada(true);
    window.history.replaceState(null, "", "/financeiro");
    prepararModoApp();
    expect(modoAppAtivo()).toBe(true);
    expect(publicarManifestoTablet).not.toThrow();
    expect(document.head.querySelectorAll('link[rel="manifest"]')).toHaveLength(1);
  });
});

it("restringe os avisos no app a Estoque e Financeiro até para o proprietário", () => {
  definirModoAppParaTeste(true);
  for (const caminho of ["/avisos", "/estoque/avisos", "/financeiro/avisos"]) {
    expect(podeAcessarCaminho(dono, caminho)).toBe(true);
  }
  expect(podeAcessarCaminho(dono, "/pecuaria/avisos")).toBe(false);
  expect(podeAcessarCaminho(dono, "/avisos?filtro=pecuaria")).toBe(false);
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { UsuarioSessao } from "./auth";
import { definirModoAppParaTeste, modoAppAtivo, prepararModoApp } from "./modoApp";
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

  it("libera só Financeiro, Estoque e o assistente recortado, mesmo para o dono", () => {
    definirModoAppParaTeste(true);
    for (const caminho of ["/financeiro", "/financeiro/operacoes/nova", "/financeiro/contas", "/financeiro/balanco", "/financeiro/relatorios", "/financeiro/configuracoes", "/estoque", "/estoque/produtos/abc", "/assistente"]) {
      expect(podeAcessarCaminho(dono, caminho), caminho).toBe(true);
    }
    for (const caminho of ["/pecuaria/rebanho", "/leiloes/arremates", "/gerencial", "/metas", "/configuracoes", "/acessos", "/configuracoes/sitios", "/configuracoes/pecuaria/rebanho/categorias"]) {
      expect(podeAcessarCaminho(dono, caminho), caminho).toBe(false);
    }
    expect(paginaInicialAutorizada(dono)).toBe("/financeiro");
  });
});

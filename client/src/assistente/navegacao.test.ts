import { expect, it } from "vitest";
import { pathToTab, tabToPath, normalizarRotaPecuaria } from "../router";
import { podeAcessarTab } from "../navegacaoAuth";
import { buscar, COMANDOS } from "../lib/searchIndex";
const u = {
  id: 4,
  nome: "Ana",
  email: "ana@teste.local",
  papel: "consulta",
  status: "ATIVO",
  dono: false,
  abas: [],
  areas: ["pecuaria"],
  flags: [],
};
it("preserva a rota da IA sem liberar o acesso pela pecuária ou pelo legado", () => {
  expect(pathToTab("/assistente")).toBe("assistente");
  expect(tabToPath("assistente")).toBe("/assistente");
  expect(podeAcessarTab(u, "assistente")).toBe(false);
  expect(podeAcessarTab({ ...u, status: "INATIVO" }, "assistente")).toBe(false);
  expect(pathToTab("/ia")).not.toBe("assistente");
});
it("o catálogo preserva os destinos de Radar e Metas para a reativação", () => {
  expect(
    buscar(COMANDOS, "radar").some(
      (c) => c.caminho === "/assistente?aba=radar",
    ),
  ).toBe(true);
  expect(buscar(COMANDOS, "metas").some((c) => c.caminho === "/metas")).toBe(
    true,
  );
});

it("preserva a rota de Metas sem liberar o acesso pela pecuária", () => {
  expect(pathToTab("/metas")).toBe("metas");
  expect(tabToPath("metas")).toBe("/metas");
  expect(podeAcessarTab(u, "metas")).toBe(false);
});

it("antigo atalho de Metas da IA redireciona para a página independente", () => {
  expect(normalizarRotaPecuaria("/assistente?aba=metas")).toBe("/metas");
});

it("a busca autorizada exclui IA, Radar e Metas durante a suspensão", () => {
  const visiveis = COMANDOS.filter((c) => podeAcessarTab(u, c.tab));
  for (const termo of ["IA Terrano", "radar", "metas"]) {
    expect(buscar(visiveis, termo).some((c) => c.tab === "assistente" || c.tab === "metas")).toBe(false);
  }
});

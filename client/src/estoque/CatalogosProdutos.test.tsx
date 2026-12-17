// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ReferenciaCatalogoPorEndereco, SeletorCatalogoProduto } from './CatalogosProdutos';
const mocks = vi.hoisted(() => ({ listarCatalogo: vi.fn(), obterReferenciaCatalogo: vi.fn() }));
vi.mock('./catalogos-api', async importar => ({ ...(await importar<typeof import('./catalogos-api')>()), ...mocks }));
const base = { apresentacao: 'Frasco 50 ml', fabricante: { id: 'f1', nome: 'Fabricante A' }, classificacaoTecnica: { id: 'c1', nome: 'Endectocidas' }, usoSanitario: true, usoNutricional: false, usoGenetico: false };
const naoAdotado = { ...base, id: 'cat-1', nomeCompleto: 'Abamectina 1% (Frasco 50 ml)', produtoId: null };
beforeEach(() => {
  vi.clearAllMocks();
  history.replaceState(null, "", "/estoque?aba=catalogo");
  mocks.listarCatalogo.mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10 });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }); Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('seletor de fabricante não oferece cadastro rápido', () => {
  render(<SeletorCatalogoProduto tipo="fabricantes" rotulo="Fabricante" valor="" onChange={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Cadastrar fabricante' })).toBeNull();
});

it("abre a referência exata pela URL e conserva fonte e condição", async () => {
  const item = { ...naoAdotado, orientacaoBula: {
    fonte: "https://calbos.com.br/produto/pirosan/", titulo: "Ficha oficial", consultadaEm: "2026-11-17",
    especie: "Bovinos", concentracao: "Formulação conferida", dosagem: "Dose específica", via: "Intramuscular",
    cuidados: "Condição conferida na fonte", tipoFonte: "FICHA_OFICIAL",
  } };
  history.replaceState(null, "", "/estoque?aba=catalogo&referenciaCatalogo=cat-1&buscaCatalogo=Abamectina");
  mocks.obterReferenciaCatalogo.mockResolvedValue(item);
  render(<ReferenciaCatalogoPorEndereco />);
  expect(await screen.findByRole("dialog")).toBeTruthy();
  expect(mocks.obterReferenciaCatalogo).toHaveBeenCalledWith("cat-1");
  expect(screen.getByText("Dose específica")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Abrir documento oficial" }).getAttribute("href")).toBe(item.orientacaoBula.fonte);
});

it("sem referência no endereço não abre nada; item sem referência conferida avisa", async () => {
  render(<ReferenciaCatalogoPorEndereco />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mocks.obterReferenciaCatalogo).not.toHaveBeenCalled();
  history.replaceState(null, "", "/estoque?aba=catalogo&referenciaCatalogo=cat-1");
  mocks.obterReferenciaCatalogo.mockResolvedValue(naoAdotado);
  cleanup(); render(<ReferenciaCatalogoPorEndereco />);
  expect(await screen.findByText("Este item ainda não possui referência oficial conferida.")).toBeTruthy();
});

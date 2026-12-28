// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { EscopoSitioTopo } from "./FarmPicker";
import { listarPropriedades, type PropriedadeDTO } from "../api/propriedades";

vi.mock("../api/propriedades", async original => ({ ...await original<typeof import("../api/propriedades")>(), usePropriedades: vi.fn(), listarPropriedades: vi.fn() }));
import { usePropriedades } from "../api/propriedades";

const sitio = (id: number, nome: string, ativo = true): PropriedadeDTO => ({ id, nome, apelido: null, cidade: null, uf: null, principal: id === 1, ativo, ordem: id });
const ativos = [sitio(1, "Sítio principal"), sitio(2, "Sítio arrendado")];
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.mocked(usePropriedades).mockReturnValue({ data: ativos, loading: false, recarregar: vi.fn(), erro: undefined });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const montar = (propAtiva: number | null, onTrocarProp = vi.fn()) => { render(<EscopoSitioTopo propAtiva={propAtiva} onTrocarProp={onTrocarProp} />); return onTrocarProp; };

it("sítio guardado que não existe mais volta para Consolidado", async () => {
  vi.mocked(listarPropriedades).mockResolvedValue(ativos);
  const trocar = montar(99);
  await waitFor(() => expect(trocar).toHaveBeenCalledWith(null));
  expect(listarPropriedades).toHaveBeenCalledWith({ incluirInativos: true });
});

it("sítio inativo continua selecionado: só some o que não existe", async () => {
  vi.mocked(listarPropriedades).mockResolvedValue([...ativos, sitio(3, "Sítio antigo", false)]);
  const trocar = montar(3);
  await waitFor(() => expect(listarPropriedades).toHaveBeenCalled());
  expect(trocar).not.toHaveBeenCalled();
});

it("sítio válido, Consolidado ou lista ainda carregando não disparam nada", async () => {
  montar(2);
  expect(screen.getByText("Sítio arrendado")).toBeTruthy();
  cleanup();
  montar(null);
  cleanup();
  vi.mocked(usePropriedades).mockReturnValue({ data: [], loading: true, recarregar: vi.fn(), erro: undefined });
  const trocar = montar(99);
  expect(listarPropriedades).not.toHaveBeenCalled();
  expect(trocar).not.toHaveBeenCalled();
});

it("falha ao conferir a lista completa mantém a escolha", async () => {
  vi.mocked(listarPropriedades).mockRejectedValue(new Error("Sem rede"));
  const trocar = montar(99);
  await waitFor(() => expect(listarPropriedades).toHaveBeenCalled());
  expect(trocar).not.toHaveBeenCalled();
});

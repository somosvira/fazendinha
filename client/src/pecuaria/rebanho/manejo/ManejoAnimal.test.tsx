// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "@/components/Toast";
import { alterarControle } from "@/lib/controles.fixture";
import { ManejoAnimal } from "./ManejoAnimal";

vi.mock("../protocolos/ManejosProtocolosAnimal", () => ({ ManejosProtocolosAnimal: () => null }));
vi.mock("../components/CampoResponsavel", async carregar => ({
  ...await carregar<typeof import("../components/CampoResponsavel")>(), CampoResponsavel: () => null,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(sexo: "F" | "M") {
  const enviado = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, opcoes?: RequestInit) => {
    if (opcoes?.method === "POST") enviado(JSON.parse(String(opcoes.body)));
    return { ok: true, json: async () => [] };
  }));
  const ficha = (valor: "F" | "M") => <ToastProvider>
    <ManejoAnimal animalId="animal-1" sexo={valor} propriedadeId={1} podeLancar onSalvo={vi.fn()} />
  </ToastProvider>;
  const { rerender } = render(ficha(sexo));
  fireEvent.click(screen.getByRole("button", { name: "Registrar manejo" }));
  return { enviado, atualizar: (valor: "F" | "M") => rerender(ficha(valor)) };
}

it.each(["F", "M"] as const)("oferece apenas manejos válidos no cadastro de sexo %s", async sexo => {
  montar(sexo);
  fireEvent.click(await screen.findByRole("combobox", { name: /Tipo/ }));
  const opcoes = await screen.findAllByRole("option");
  expect(opcoes.map(o => o.dataset.value)).toEqual(sexo === "M" ? ["DESMAMA", "CASTRACAO"] : ["DESMAMA"]);
});

it("não envia uma seleção de castração desatualizada após corrigir o sexo da ficha", async () => {
  const { atualizar, enviado } = montar("M");
  await alterarControle(await screen.findByRole("combobox", { name: /Tipo/ }), { target: { value: "CASTRACAO" } });
  atualizar("F");
  const painel = await screen.findByRole("dialog", { name: /Registrar manejo/ });
  fireEvent.click(within(painel).getByRole("button", { name: "Registrar manejo" }));
  await waitFor(() => expect(enviado).toHaveBeenCalledWith(expect.objectContaining({ tipo: "DESMAMA" })));
});

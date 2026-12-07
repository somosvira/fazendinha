// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DetalhePartoDeclarado } from "./PartosDeclarados";
import type { PartoDeclarado } from "./maternidade-api";

afterEach(cleanup);

it("abre a cria vinculada exata com dados documentais e devolve o foco ao voltar", async () => {
  const detalhe: PartoDeclarado = {
    id: "declaracao", propriedadeId: 7, versao: 1, fonteData: "NASCIMENTO_CRIAS", nascimentoEstimado: true,
    criadoEm: "2026-09-14", referencia: "2026-02-01", saldoAnterior: "INCLUIDO",
    crias: [
      { animalId: "a1", cria: { id: "a1", brinco: "R-421", nome: "Luz", sexo: "F", dataNascimento: "2026-02-01", nascimentoEstimado: true } },
      { animalId: "a2", cria: { id: "a2", brinco: "R-421", nome: "Lua", sexo: "F", dataNascimento: "2026-02-01", nascimentoEstimado: true } },
    ],
  };
  render(<DetalhePartoDeclarado detalhe={detalhe} fechar={vi.fn()}/>);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Vínculos" }), { button: 0 });
  const segunda = screen.getByRole("button", { name: /R-421 · Lua/ });
  fireEvent.click(segunda);
  const cria = within(await screen.findByRole("dialog", { name: "Cria · R-421 · Lua" }));
  expect(cria.getByText("Cria vinculada à declaração · 01/02/2026 · estimado")).toBeTruthy();
  expect(cria.queryByText(/viva|sem vida/i)).toBeNull();
  expect(cria.queryByText("Maternidade genética")).toBeNull();
  const destino = new URL(cria.getByRole<HTMLAnchorElement>("link", { name: "Ver ficha da cria" }).href);
  expect(destino.pathname).toBe("/pecuaria/rebanho/animais/a2");
  expect(destino.searchParams.get("sitio")).toBe("7");
  fireEvent.click(cria.getByRole("button", { name: "Voltar" }));
  await waitFor(() => expect(document.activeElement).toBe(segunda));
});

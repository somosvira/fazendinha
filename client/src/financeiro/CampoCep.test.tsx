// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { CampoCep } from "./CampoCep";
import * as api from "./novo-api";

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ""; });
it("permite escolher sugestão pelo teclado e mantém o CEP editável", async () => {
  vi.spyOn(api, "buscarCep").mockResolvedValue({ origem: "viacep", sugestoes: [{ cep: "01001000", cidade: "São Paulo", uf: "SP" }] });
  const escolher = vi.fn();
  function Exemplo() { const [valor, setValor] = useState(""); return <CampoCep id="cep" aria-label="CEP" aria-invalid={false} aria-describedby={undefined} valor={valor} onChange={setValor} onEscolher={escolher} />; }
  render(<Exemplo />);
  const campo = screen.getByRole("combobox", { name: "CEP" });
  fireEvent.change(campo, { target: { value: "01001000" } });
  await screen.findByRole("option");
  fireEvent.keyDown(campo, { key: "Enter" });
  expect(escolher).toHaveBeenCalledWith({ cep: "01001000", cidade: "São Paulo", uf: "SP" });
  fireEvent.change(campo, { target: { value: "123" } });
  expect((campo as HTMLInputElement).value).toBe("123");
  await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
});
it("oferece preenchimento manual após falha", async () => {
  vi.spyOn(api, "buscarCep").mockRejectedValue(new Error("falha"));
  render(<CampoCep id="cep" aria-label="CEP" aria-invalid={false} aria-describedby={undefined} valor="12345678" onChange={vi.fn()} onEscolher={vi.fn()} />);
  fireEvent.focus(screen.getByRole("combobox"));
  expect(await screen.findByText(/Preencha o endereço manualmente/)).toBeTruthy();
});

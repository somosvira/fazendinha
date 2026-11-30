// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { CampoCep } from "./CampoCep";
import * as api from "./novo-api";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("permite escolher sugestão pelo teclado e mantém o CEP editável", async () => {
  vi.spyOn(api, "buscarCep").mockResolvedValue({ origem: "viacep", sugestoes: [{ cep: "01001000", cidade: "São Paulo", uf: "SP" }, { cep: "01002000", cidade: "São Paulo", uf: "SP" }] });
  const escolher = vi.fn();
  function Exemplo() { const [valor, setValor] = useState(""); return <CampoCep id="cep" aria-label="CEP" aria-invalid={false} aria-describedby={undefined} valor={valor} onChange={setValor} onEscolher={escolher} />; }
  render(<Exemplo />);
  const campo = screen.getByRole("combobox", { name: "CEP" });
  fireEvent.change(campo, { target: { value: "01001000" } });
  await screen.findAllByRole("option");
  fireEvent.keyDown(campo, { key: "ArrowDown" });
  fireEvent.keyDown(campo, { key: "Enter" });
  expect(escolher).toHaveBeenCalledWith({ cep: "01002000", cidade: "São Paulo", uf: "SP" });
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
it("permite escolher com o mouse sem perder o foco e fecha ao sair do campo", async () => {
  vi.spyOn(api, "buscarCep").mockResolvedValue({ origem: "viacep", sugestoes: [{ cep: "01001000", cidade: "São Paulo", uf: "SP" }] });
  const escolher = vi.fn();
  render(<><CampoCep id="cep" aria-label="CEP" aria-invalid={false} aria-describedby={undefined} valor="01001000" onChange={vi.fn()} onEscolher={escolher} /><button>Outro campo</button></>);
  const campo = screen.getByRole("combobox");
  campo.focus();
  const opcao = await screen.findByRole("option");
  fireEvent.pointerDown(campo);
  expect(screen.getByRole("listbox")).toBeTruthy();
  fireEvent.mouseDown(opcao);
  fireEvent.click(opcao);
  expect(escolher).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(campo);
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.keyDown(campo, { key: "ArrowDown" });
  await screen.findByRole("option");
  screen.getByRole("button", { name: "Outro campo" }).focus();
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
});

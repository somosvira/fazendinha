// @vitest-environment jsdom
import { lazy, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PainelCadastroSobDemanda } from "./PainelCadastroSobDemanda";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("permite fechar enquanto o módulo chega e ignora o formulário resolvido depois", async () => {
  const formulario = vi.fn(() => <p>Formulário pronto</p>);
  let concluir!: () => void;
  const Formulario = lazy(() => new Promise<{ default: typeof formulario }>(resolve => {
    concluir = () => resolve({ default: formulario });
  }));
  function Tela() {
    const [aberto, setAberto] = useState(true);
    return aberto && <PainelCadastroSobDemanda titulo="Cadastro da conta" onFechar={() => setAberto(false)}>
      <Formulario />
    </PainelCadastroSobDemanda>;
  }
  render(<Tela />);
  expect(screen.getByRole("status", { name: "Carregando formulário" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await act(async () => concluir());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(formulario).not.toHaveBeenCalled();
});

it("mantém a consulta quando falha o download do formulário", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const Formulario = lazy(async () => { throw new Error("rede"); });
  const fechar = vi.fn();
  render(<>
    <input aria-label="Busca" defaultValue="Lua" />
    <PainelCadastroSobDemanda titulo="Ação sanitária" onFechar={fechar}><Formulario /></PainelCadastroSobDemanda>
  </>);
  expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível abrir o formulário");
  expect(screen.getByDisplayValue("Lua")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(fechar).toHaveBeenCalledOnce();
});

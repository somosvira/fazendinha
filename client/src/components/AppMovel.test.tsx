// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AbasApp } from "./AppMovel";

afterEach(cleanup);

it("mantém o Estoque ativo e acessa Avisos gerais em Mais conforme o perfil", () => {
  const onNav = vi.fn();
  render(<AbasApp atual="estoque-avisos" podeVer={tab => tab !== "financeiro-avisos"} onNav={onNav} />);
  expect(screen.getByRole("button", { name: "Estoque" }).getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "Mais" }));
  expect(screen.queryByText("Avisos financeiros")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Avisos gerais" }));
  expect(onNav).toHaveBeenCalledWith("avisos");
});

it("permite o acesso local pelo menu Mais sem expor a Pecuária", () => {
  const onNav = vi.fn();
  render(<AbasApp atual="avisos" podeVer={() => true} onNav={onNav} />);
  const mais = screen.getByRole("button", { name: "Mais" });
  expect(mais.getAttribute("aria-current")).toBe("page");
  fireEvent.click(mais);
  expect(screen.queryByText(/pecuária/i)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Avisos financeiros" }));
  expect(onNav).toHaveBeenCalledWith("financeiro-avisos");
});

// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const montagens: number[] = [];
vi.mock("../components/AssistenteConsulta", async () => {
  const { useEffect } = await import("react");
  return {
    AssistenteConsulta: () => {
      useEffect(() => { montagens.push(montagens.length + 1); }, []);
      return <div data-testid="conversa" />;
    },
  };
});
vi.mock("./Radar", () => ({ Radar: () => null }));

import { PaginaAssistenteApp } from "./PaginaAssistenteApp";

describe("PaginaAssistenteApp", () => {
  beforeEach(() => { montagens.length = 0; });

  it("abre outra conversa quando o sítio do topo muda", () => {
    const { rerender } = render(<PaginaAssistenteApp propriedadeId={null} onAbrirFonte={() => {}} />);
    rerender(<PaginaAssistenteApp propriedadeId={null} onAbrirFonte={() => {}} />);
    expect(montagens).toHaveLength(1);
    rerender(<PaginaAssistenteApp propriedadeId={7} onAbrirFonte={() => {}} />);
    expect(montagens).toHaveLength(2);
  });
});

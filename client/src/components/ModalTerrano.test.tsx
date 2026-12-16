// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Scale } from "lucide-react";
import { useState } from "react";
import { ModalTerrano } from "./ModalTerrano";

afterEach(cleanup);

describe("ModalTerrano", () => {
  it("monta título, contexto, corpo e rodapé com nome e descrição acessíveis", () => {
    render(<ModalTerrano titulo="Registrar pesagem" contexto="100 · Estrela" icone={Scale} onFechar={() => {}} rodape={<button>Salvar</button>}>corpo</ModalTerrano>);
    const dialogo = screen.getByRole("dialog", { name: "Registrar pesagem" });
    expect(document.getElementById(dialogo.getAttribute("aria-describedby")!)?.textContent).toBe("100 · Estrela");
    expect(dialogo.querySelector(".modal-terrano-corpo")?.textContent).toBe("corpo");
    expect(dialogo.querySelector(".modal-terrano-rodape")?.textContent).toBe("Salvar");
  });

  it("não aponta para uma descrição inexistente quando não há contexto", () => {
    render(<ModalTerrano titulo="Filtros" icone={Scale} onFechar={() => {}} />);
    expect(screen.getByRole("dialog").hasAttribute("aria-describedby")).toBe(false);
  });

  it("fecha pelo X e por Escape, exceto durante a gravação", () => {
    const fechar = vi.fn();
    const { rerender } = render(<ModalTerrano titulo="X" icone={Scale} onFechar={fechar} bloqueado />);
    expect((screen.getByRole("button", { name: "Fechar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(fechar).not.toHaveBeenCalled();
    rerender(<ModalTerrano titulo="X" icone={Scale} onFechar={fechar} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(fechar).toHaveBeenCalledTimes(2);
  });

  it("Escape fecha somente o modal de cima", () => {
    const base = vi.fn(), topo = vi.fn();
    render(<><ModalTerrano titulo="Base" icone={Scale} onFechar={base} /><ModalTerrano titulo="Topo" icone={Scale} onFechar={topo} /></>);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(topo).toHaveBeenCalledTimes(1);
    expect(base).not.toHaveBeenCalled();
  });

  it("devolve o foco a quem abriu", async () => {
    function Exemplo() {
      const [aberto, setAberto] = useState(false);
      return <><button onClick={() => setAberto(true)}>Abrir</button><ModalTerrano aberto={aberto} titulo="X" icone={Scale} onFechar={() => setAberto(false)}><input aria-label="Peso" /></ModalTerrano></>;
    }
    render(<Exemplo />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    abrir.focus(); fireEvent.click(abrir);
    await waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(document.activeElement).toBe(abrir));
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Scale } from "lucide-react";
import { useState } from "react";
import { ContextoModaisFicha, ModalTerrano } from "./ModalTerrano";
import { ConfirmDialog } from "./ConfirmDialog";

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

describe("identificação dos modais da ficha", () => {
  it("mantém a referência ao animal no portal e prioriza a identidade de uma cria", () => {
    const modal = (contexto?: string | null) => <ContextoModaisFicha.Provider value="101 · Matriz">
      <ModalTerrano titulo="Identificação" icone={Scale} contexto={contexto} onFechar={vi.fn()}>Campos</ModalTerrano>
    </ContextoModaisFicha.Provider>;
    const { rerender } = render(modal());
    expect(screen.getByRole("dialog", { description: "101 · Matriz" }).dataset.ficha).toBe("individual");
    rerender(modal("102 · Cria"));
    expect(screen.getByRole("dialog", { description: "102 · Cria" })).toBeTruthy();
    expect(screen.queryByText("101 · Matriz")).toBeNull();
    rerender(modal(null));
    expect(screen.getByRole("dialog").hasAttribute("aria-describedby")).toBe(false);
  });

  it.each([["101 · Matriz", "Continuar editando"], [undefined, "Descartar"]])(
    "ao confirmar descarte em %s, inicia o foco em %s", async (ficha, acao) => {
      render(<ContextoModaisFicha.Provider value={ficha}>
        <ConfirmDialog open title="Descartar alterações?" message="A edição será perdida." tone="danger"
          cancelLabel="Continuar editando" confirmLabel="Descartar" onCancel={vi.fn()} onConfirm={vi.fn()} />
      </ContextoModaisFicha.Provider>);
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: acao })));
    });
});

it("conserva a dica explícita de uma ação ao mover o ponteiro sobre o rodapé", () => {
  render(<ModalTerrano titulo="Conferência" icone={Scale} onFechar={vi.fn()}
    rodape={<button data-slot="button" title="Confirmar todas as linhas">Confirmar</button>} />);
  const acao = screen.getByRole("button", { name: "Confirmar" });
  fireEvent.pointerOver(acao);
  expect(acao.title).toBe("Confirmar todas as linhas");
});

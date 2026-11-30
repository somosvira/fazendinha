// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

afterEach(cleanup);

/* O diálogo bloqueia a rolagem escutando roda e toque no documento. Como o popover é
 * renderizado fora do diálogo, esses eventos precisam parar nele para a lista interna rolar. */
it.each([["wheel", () => fireEvent.wheel], ["touchmove", () => fireEvent.touchMove]] as const)("%s dentro do popover não chega ao bloqueio de rolagem do documento", (evento, disparar) => {
  const noDocumento = vi.fn(), doChamador = vi.fn();
  document.addEventListener(evento, noDocumento);
  render(<Popover open><PopoverTrigger>Abrir</PopoverTrigger><PopoverContent onWheel={doChamador} onTouchMove={doChamador}><ul><li>Opção</li></ul></PopoverContent></Popover>);
  disparar()(screen.getByText("Opção"));
  expect(doChamador).toHaveBeenCalledTimes(1);
  expect(noDocumento).not.toHaveBeenCalled();
  document.removeEventListener(evento, noDocumento);
});

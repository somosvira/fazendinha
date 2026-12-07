// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GravacaoVoz } from "./GravacaoVoz";

let amostra = 128;
const analisador = {
  fftSize: 64,
  getByteTimeDomainData: (dados: Uint8Array) => {
    dados.forEach((_, i) => { dados[i] = i % 2 ? 256 - amostra : amostra; });
  },
} as unknown as AnalyserNode;

beforeEach(() => {
  amostra = 128;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 20) as unknown as number);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("mostra que está ouvindo quando chega voz e volta a pedir fala no silêncio", async () => {
  const { container } = render(<GravacaoVoz analisador={analisador} segundos={7} preparando={false} onCancelar={() => {}} onParar={() => {}} />);
  const barra = container.querySelector<HTMLElement>(".gravacao-voz")!;
  expect(screen.getByText("Pode falar")).toBeTruthy();
  expect(screen.getByText("0:07")).toBeTruthy();
  amostra = 200;
  await waitFor(() => expect(barra.dataset.falando).toBe("true"));
  expect(screen.getByText("Ouvindo…")).toBeTruthy();
  const ondas = [...container.querySelectorAll<HTMLElement>(".gravacao-voz-ondas > span")];
  expect(ondas.at(-1)!.style.transform).toBe("scaleY(1)");
  amostra = 128;
  await waitFor(() => expect(barra.dataset.falando).toBeUndefined(), { timeout: 2000 });
  expect(screen.getByText("Pode falar")).toBeTruthy();
});

it("cancela e para pelos botões, e só libera Parar com o microfone aberto", () => {
  const onCancelar = vi.fn();
  const onParar = vi.fn();
  const { rerender } = render(<GravacaoVoz analisador={null} segundos={0} preparando onCancelar={onCancelar} onParar={onParar} />);
  expect((screen.getByRole("button", { name: "Parar e transcrever" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("Abrindo o microfone.");
  rerender(<GravacaoVoz analisador={analisador} segundos={3} preparando={false} onCancelar={onCancelar} onParar={onParar} />);
  fireEvent.click(screen.getByRole("button", { name: "Parar e transcrever" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancelar gravação" }));
  expect(onParar).toHaveBeenCalledOnce();
  expect(onCancelar).toHaveBeenCalledOnce();
});

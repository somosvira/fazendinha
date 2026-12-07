import { expect, it, vi } from "vitest";
import { pausarLocucaoTemporariamente, tocarLocucao } from "./locucao-assistente";

function audioInterrompivel() {
  let falhar!: (erro: DOMException) => void;
  const audio = {
    play: vi.fn(() => new Promise<void>((_, rejeitar) => { falhar = rejeitar; })),
    pause: vi.fn(() => falhar(new DOMException("Reprodução interrompida", "AbortError"))),
  };
  return audio;
}

it("pausar playback durante play pendente não falha e permite retomar", async () => {
  const audio = audioInterrompivel();
  const player = audio as unknown as HTMLAudioElement;
  const primeiraTentativa = tocarLocucao(player);
  pausarLocucaoTemporariamente(player);
  await expect(primeiraTentativa).resolves.toBeUndefined();

  audio.play.mockResolvedValueOnce(undefined);
  await expect(tocarLocucao(player)).resolves.toBeUndefined();
  expect(audio.play).toHaveBeenCalledTimes(2);
});

it("mantém falhas de mídia reais e abortos sem pausa intencional", async () => {
  const audio = audioInterrompivel();
  const player = audio as unknown as HTMLAudioElement;
  const tentativa = tocarLocucao(player);
  audio.pause();
  await expect(tentativa).rejects.toMatchObject({ name: "AbortError" });

  audio.play.mockRejectedValueOnce(new DOMException("Formato inválido", "NotSupportedError"));
  const tentativaInvalida = tocarLocucao(player);
  audio.pause.mockImplementationOnce(() => {});
  pausarLocucaoTemporariamente(player);
  await expect(tentativaInvalida).rejects.toMatchObject({ name: "NotSupportedError" });
});

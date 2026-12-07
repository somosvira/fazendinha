const pausasTemporarias = new WeakMap<HTMLAudioElement, number>();

export async function tocarLocucao(audio: HTMLAudioElement) {
  const pausasAntes = pausasTemporarias.get(audio);
  try {
    await audio.play();
  } catch (erro) {
    // A pausa intencional também rejeita um play() ainda pendente.
    if (erro instanceof DOMException && erro.name === "AbortError"
      && pausasTemporarias.get(audio) !== pausasAntes) return;
    throw erro;
  }
}

export function pausarLocucaoTemporariamente(audio: HTMLAudioElement) {
  pausasTemporarias.set(audio, (pausasTemporarias.get(audio) ?? 0) + 1);
  audio.pause();
}

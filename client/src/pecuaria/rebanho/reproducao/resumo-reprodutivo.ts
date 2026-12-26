import type { SugestoesVisita } from "./visitas-api";

/** A participação em programação aberta independe da situação clínica da matriz. */
export function resumoReprodutivo(dados: SugestoesVisita) {
  const animais = Array.isArray(dados.animais) ? dados.animais : dados.animais.animais;
  const emProtocolo = new Set([
    ...(dados.participantesIatf ?? []).map(p => p.animalId),
    ...dados.protocolosIatf.flatMap(p => (p.animalId ? [p.animalId] : [])),
  ]);
  return { animais, emProtocolo };
}

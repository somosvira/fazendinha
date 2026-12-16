/** A busca continua editável. Até a primeira edição, o vínculo exato prevalece
 * sobre o brinco, que pode estar desatualizado ou se repetir em outro sítio. */
export function parametrosControleIndividual(animal: { animalId: string; brinco: string }, sitio: number, data: string) {
  return {
    leiteModo: "individual", dataOperacional: data, leiteAnimalId: animal.animalId,
    leiteSitioId: String(sitio), leiteBusca: animal.brinco,
  };
}

export function destinoControleIndividual(params: URLSearchParams) {
  const animal = params.get("leiteAnimalId");
  if (!animal) return null;
  const sitio = params.get("leiteSitioId");
  return (animalId: string, propriedadeId: number) => animalId === animal && sitio === String(propriedadeId);
}

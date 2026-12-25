export function agruparPorAnimal<T extends { animalId: string }>(fatos: readonly T[]): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const fato of fatos) {
    const grupo = grupos.get(fato.animalId);
    if (grupo) grupo.push(fato);
    else grupos.set(fato.animalId, [fato]);
  }
  return grupos;
}

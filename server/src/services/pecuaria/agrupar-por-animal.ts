export function agruparPorAnimal<T extends { animalId: string }>(fatos: readonly T[]): Map<string, T[]> {
  return agruparPor(fatos, fato => fato.animalId);
}

export function agruparPor<T, Chave>(fatos: readonly T[], chave: (fato: T) => Chave): Map<Chave, T[]> {
  const grupos = new Map<Chave, T[]>();
  for (const fato of fatos) {
    const id = chave(fato);
    const grupo = grupos.get(id);
    if (grupo) grupo.push(fato);
    else grupos.set(id, [fato]);
  }
  return grupos;
}

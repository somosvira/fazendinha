/** Identidade sem produto principal só é compatível com o leitor antigo quando tem um único produto. */
export function produtoCompativel<T extends { id: string }>(produtos: T[], produtoLegadoId: string | null): T | null {
  return produtos.find((p) => p.id === produtoLegadoId) ?? (produtos.length === 1 ? produtos[0] : null);
}

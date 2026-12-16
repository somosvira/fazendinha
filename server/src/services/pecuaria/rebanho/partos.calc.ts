/** Uma declaração conciliada é representada pelo parto clínico enquanto ele for válido. */
export const declaracaoSemPartoValido = {
  OR: [{ partoId: null }, { parto: { status: "ANULADO" as const } }],
};

export type PartoParaContagem = {
  data: Date;
  status?: string;
  incluidoSaldoAnterior?: boolean;
};

/** Também aceita a seleção histórica já filtrada dos leitores de categorias. */
export function partosContabilizaveis(
  partos: ReadonlyArray<PartoParaContagem>,
  referencia: Date,
): PartoParaContagem[] {
  return partos.filter((p) => p.data <= referencia &&
    (p.status === undefined || p.status === "VALIDO") && !p.incluidoSaldoAnterior);
}

export function contarPartos(
  saldoAnterior: number,
  partos: ReadonlyArray<PartoParaContagem>,
  referencia: Date,
): number {
  return saldoAnterior + partosContabilizaveis(partos, referencia).length;
}

export function contarDeclaracoesAdicionais(declaracoes: ReadonlyArray<{ referencia: string | null }> | undefined, dataReferencia: Date): number {
  const limite = dataReferencia.toISOString().slice(0, 10);
  return declaracoes?.filter(d => !d.referencia || d.referencia <= limite).length ?? 0;
}

export function totalPartosCategoria(
  animal: { partosAntesDaEntrada: number; partos?: ReadonlyArray<PartoParaContagem>; partosDeclarados?: ReadonlyArray<{ referencia: string | null }> },
  dataReferencia: Date,
): number {
  const adicionais = contarDeclaracoesAdicionais(animal.partosDeclarados, dataReferencia);
  return contarPartos(animal.partosAntesDaEntrada, animal.partos ?? [], dataReferencia) + adicionais;
}

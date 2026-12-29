const explicacoes: Record<string, string> = {
  NATUREZA_SEM_VINCULO: "Custos sem vínculo comprovado com esta natureza. Consulte todas as naturezas para conferir o total.",
  POPULACAO_GERAL_NAO_CONCILIADA: "Confira as lactações e as vacas de origem de cada recipiente nas ordenhas do período.",
  PRODUCAO_INDIVIDUAL_PERIODICA: "Na produção geral, o controle individual é periódico. Consulte o custo por litro do sítio.",
  DIAS_SEM_FOLHA: "Há dias sem folha de produção no período.",
  PRODUCAO_PARCIAL: "Confira as medições pendentes nas ordenhas do período.",
  SEM_VOLUME_POSITIVO: "Não há volume positivo medido no período.",
  CUSTO_PENDENTE: "Há custos sem valor ou animais sem custo registrado.",
  PERIODO_CUSTO_PENDENTE: "Confira se o período inclui os fechamentos de nutrição por inteiro.",
  ORDENHA_SEM_RATEIO: "Consulte todas as ordenhas para incluir os custos do período.",
  FINALIDADE_CUSTO_PENDENTE: "Confira a finalidade dos animais na data dos custos.",
  FINALIDADE_PRODUCAO_PENDENTE: "Confira a finalidade dos animais na data da produção.",
  PERIODO_FINALIDADE_SEM_RATEIO: "O consumo inclui dias sem finalidade leiteira comprovada.",
};

/** Emissões antigas podem não ter motivos ou conter códigos que já saíram de uso. */
export function explicarCustoLeite(motivos: readonly string[] = []) {
  if (motivos.includes("NATUREZA_SEM_VINCULO")) return explicacoes.NATUREZA_SEM_VINCULO;
  return [...new Set(motivos)]
    .filter(m => !(m === "PRODUCAO_PARCIAL" && (motivos.includes("DIAS_SEM_FOLHA") || motivos.includes("SEM_VOLUME_POSITIVO"))))
    .map(m => explicacoes[m])
    .filter(Boolean)
    .join(" ");
}

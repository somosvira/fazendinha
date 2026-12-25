import { navegarPara } from "../../../router";
/** Abre a programação a partir de uma seleção ou de um recibo, sem gravar atendimentos. */
export function abrirPreparacaoIatf(animaisIds: string[], propriedadeId: number) {
  if (!animaisIds.length || !Number.isInteger(propriedadeId) || propriedadeId <= 0) throw new Error("Não foi possível identificar os animais e o sítio para preparar o protocolo.");
  const params = new URLSearchParams({ sitio: String(propriedadeId), acao: "prepararIatf", pedidoPreparacao: crypto.randomUUID(), retorno: window.location.pathname + window.location.search + window.location.hash });
  for (const id of [...new Set(animaisIds)]) params.append("animalIndicado", id);
  navegarPara(`/pecuaria/reproducao/programacoes/nova?${params}`);
}

import type { TentativaInput } from "./api";

export type DadosOrigemTentativa = {
  materialId: string;
  produtoId: string;
  unidadeProduto: string;
  rastrearPartidas: boolean;
  partidaId: string;
  quantidade: string;
  motivoQuantidadeExcepcional: string;
  justificativaSemOrigem: string;
  cienciaValidadeDesconhecida: boolean;
  documentacaoExcepcional: boolean;
  motivoDocumentacaoExcepcional: string;
};
export const loteVazio = {
  partidaId: "",
  cienciaValidadeDesconhecida: false,
  documentacaoExcepcional: false,
  motivoDocumentacaoExcepcional: "",
};
export const quantidadeVazia = { quantidade: "", motivoQuantidadeExcepcional: "" };
export const origemTentativaVazia: DadosOrigemTentativa = {
  materialId: "", produtoId: "", unidadeProduto: "", rastrearPartidas: false, justificativaSemOrigem: "",
  ...loteVazio, ...quantidadeVazia,
};

export function validarMaterialTentativa(tipo: TentativaInput["tipo"], origem: TentativaInput["origem"], dados: DadosOrigemTentativa): string | null {
  if (origem === "DOCUMENTADA" && dados.justificativaSemOrigem.trim().length < 5) return "Descreva a origem com pelo menos 5 caracteres.";
  if (tipo === "COBERTURA") return null;
  if (origem !== "ESTOQUE") return dados.materialId ? null : "Selecione o material genético.";
  if (!dados.produtoId) return "Selecione o produto do estoque.";
  if (dados.rastrearPartidas && !dados.partidaId) return "Selecione o lote do produto.";
  const fisica = unidadeFisica(dados.unidadeProduto);
  if (!dados.quantidade) return fisica ? null : "Informe a quantidade utilizada.";
  const quantidade = Number(dados.quantidade);
  if (!(quantidade > 0) || !Number.isFinite(quantidade)) return "Informe uma quantidade utilizada válida.";
  if (tipo === "TE" && fisica && quantidade !== 1) return "Informe um embrião por receptora.";
  if (quantidade !== 1 && dados.motivoQuantidadeExcepcional.trim().length < 5)
    return "Informe o motivo da quantidade excepcional (mínimo de 5 caracteres).";
  return null;
}

export function unidadeFisica(unidade: string) {
  return unidade === "DOSE" || unidade === "UN";
}

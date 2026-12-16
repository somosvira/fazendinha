import type { ContextoCarenciaLeiteDTO } from "./historico.contratos.js";

export interface AfericaoAnimalDTO {
  id: string;
  animalId: string;
  propriedadeId: number;
  lactacaoId: string | null;
  data: string;
  del: number | null;
  litros: number | null;
  origem: "FICHA" | "ORDENHA";
  estado: "MEDIDO" | "PENDENTE" | "NAO_ORDENHADO" | "EXCLUIDO" | "EM_REVISAO";
  versao: number;
  nomeOrdenha: string | null;
  comparabilidade: string | null;
  podeAlterar: boolean;
}

export interface AfericoesAnimalDTO {
  itens: AfericaoAnimalDTO[];
  total: number;
  pagina: number;
  tamanho: number;
  unidade: "L";
  controleIndividual: {
    quantidade: number;
    unidade: "DIAS" | "MESES";
    ultimaAfericao: string | null;
    proximaAfericao: string | null;
  } | null;
  carenciaLeite: ContextoCarenciaLeiteDTO;
  podeRegistrar: boolean;
  propriedadeIdParaRegistrar: number | null;
  secagemPrevista: {
    data: string | null;
    partoPrevisto: string | null;
    antecedenciaDias: number;
    ativo: boolean;
  } | null;
}

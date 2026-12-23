import { createContext } from "react";
import type { AnimalResumo, ListarResultado } from "../types";
import { consultarBusca } from "../api";

export { campos, basicos, type ChaveBusca } from "../../../../../server/src/services/pecuaria/rebanho/busca-catalogo";
export type ValorBusca = string | number | string[] | null;
export type FiltroBusca =
  | string[]
  | {
      op: "min" | "max" | "range" | "eq" | "contains" | "starts" | "exact" | "has" | "none" | "list";
      a?: string | number;
      b?: string | number;
    };
export type FiltrosBusca = Record<string, FiltroBusca>;
export type ItemBusca = AnimalResumo & { valores: Record<string, ValorBusca> };
export type ResultadoBusca = Omit<ListarResultado, "itens"> & {
  itens: ItemBusca[];
  opcoes: Record<string, string[]>;
};
export type RestricoesBusca = {
  propriedadeId?: number;
  sexo?: "F" | "M";
  somenteAtivos?: boolean;
  excluirLoteId?: string;
  excluirAnimalId?: string;
  data?: string;
};
export type ConsultaBusca = RestricoesBusca & {
  busca?: string;
  filtros: FiltrosBusca;
  colunas: string[];
  opcoes?: string; // chave do filtro em edição. Todas as opções vêm do servidor.
  ordenar?: string;
  direcao?: "asc" | "desc";
  page: number;
  pageSize: number;
  animalIds?: string[];
};
export type SelecaoBusca = {
  modo: "unica" | "multipla";
  titulo?: string;
  rotuloConfirmar?: string;
  inicial?: AnimalResumo[];
  limite?: number;
  restricoes?: RestricoesBusca;
  revalidar?: (ids: string[], restricoes: RestricoesBusca, signal: AbortSignal) => Promise<AnimalResumo[]>;
  onConfirmar: (animais: AnimalResumo[]) => void | Promise<void>;
};
export const buscarAnimais = (consulta: ConsultaBusca, signal?: AbortSignal) =>
  consultarBusca<ResultadoBusca>({ ...consulta, versao: 1 }, signal);

export const UsuarioBuscaContexto = createContext<number | null>(null);

// Opções de cadastros homônimos conservam o ID ao salvar, inclusive após renomear um lote.
export const rotuloOpcao = (s: string) => s.split("\u001f")[0];

import type { UsuarioContexto } from "../auth/sessao.js";

// JSON aceita NUL e substitutos UTF-16 isolados, mas o JSONB do PostgreSQL os rejeita.
export function textoPersistivel(texto: string) {
  return !texto.includes("\0") && !/[\ud800-\udfff]/u.test(texto);
}

export type Valor = string | number | boolean | null;
export type Linha = Record<string, Valor>;
export type Campo = {
  id: string;
  nome: string;
  grupo?: string;
  ajuda?: string;
  unidade?: string;
  tipo?: "numero" | "data" | "texto" | "booleano";
};
export type Fonte = {
  id: string;
  eixo: string;
  nome: string;
  linha: string;
  campos: Campo[];
  padrao: string[];
  // Chaves internas estáveis, nunca números de brinco, nomes ou rótulos.
  chaveAnimal?: string;
  dataEvento?: string;
  aceitaLote?: boolean;
  periodo?: boolean;
  aviso?: string;
};
export type Agregacao = "ultimo" | "media" | "soma" | "minimo" | "maximo" | "contagem";
export type Modelo = {
  agregacoes?: Record<string, Agregacao>;
  id: number;
  nome: string;
  descricao: string;
  fonte: string;
  campos: string[];
  aviso?: string;
  eixo?: string;
  filtros?: { campo: string; op: "igual" | "contem"; valor: string }[];
  variacoes?: {
    id: number;
    nome: string;
    aviso?: string;
    campos?: string[];
    filtro?: { campo: string; op: "igual" | "contem"; valor: string };
    ordenar?: string;
  }[];
};
export type Contexto = {
  usuario: UsuarioContexto;
  propriedadeId: number;
  inicio: string;
  fim: string;
  limite: number;
  areaHa?: number;
  classeA?: number;
  classeB?: number;
  animalId?: string;
  loteId?: string;
};
export type Resultado = { linhas: Linha[]; avisos?: string[]; total?: number };
export type Provedor = {
  fontes: Fonte[];
  modelos: Modelo[];
  consultar: (fonte: string, contexto: Contexto, campos: string[]) => Promise<Resultado>;
  // Validade restrita às fontes de uma única execução em um único sítio.
  abrirLeitura?: (fontes: ReadonlySet<string>) => Provedor["consultar"];
};
export class ErroRelatorio extends Error {
  constructor(
    mensagem: string,
    public status: 400 | 403 | 404 | 409 | 413 | 422 = 422,
  ) {
    super(mensagem);
  }
}

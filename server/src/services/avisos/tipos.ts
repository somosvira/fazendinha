export type Eixo = "estoque" | "financeiro" | "pecuaria";
export type Subeixo = "Reposição" | "Conferência" | "Validades" | "Compromissos" | "Folha salarial" | "Sanidade" | "Reprodução" | "Nutrição";

export type ContextoAvisos = {
  propriedadeId: number | null;
  hoje: string; // data civil YYYY-MM-DD
  agora: Date;
  ate: string; // inclusive, já inclui a maior antecedência e a semana consultada
  verValores: boolean;
  verSalarios: boolean;
  revisarAplicacoesTablet?: boolean;
};

export type Aviso = {
  chave: string; // estável e única por fonte, inclusive sítio se aplicável
  eixo: Eixo;
  subeixo: Subeixo;
  propriedadeId: number | null; // null para estoque compartilhado
  titulo: string;
  resumo: string;
  situacao: string;
  data: string | null; // data civil YYYY-MM-DD
  hora?: string; // HH:mm
  antecedencia?: number; // padrão 7
  origem: string;
  detalhes: [string, string][];
  produtoSaldo?: string; // chave de união entre reposição e Nutrição, inclui escopo físico
  atencao?: "critica" | "preventiva";
};

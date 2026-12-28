export type Tab =
  | "avisos" | "estoque-avisos" | "financeiro-avisos" | "pec-avisos"
  | "relatorios"
  | "pessoas" | "recorrentes" | "metas" | "assistente" | "gerencial" | "dashboard" | "gastos" | "lancar" | "caixinha" | "balanco" | "plano" | "relatorio" | "acessos" | "config" | "sitios" | "cadastros" | "estoque"
  | "pec-alertas" | "pec-bezerreiro" | "pec-rebanho" | "pec-sanidade" | "pec-nutricao" | "pec-reproducao" | "pec-visitas" | "pec-relatorios" | "pec-leite"
  | "lei-arremates" | "lei-condominios";

export type NavTab = { id: Tab; label: string };

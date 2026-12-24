import type { RegimeRelatorio, RelatorioGerencialDTO, SecaoId, TipoOperacao } from "./types";

export const ROTULO_REGIME: Record<RelatorioGerencialDTO["meta"]["regime"], string> = {
  realizado: "realizado",
  previsto: "previsto",
  ambos: "realizado e previsto",
};

export const ROTULO_ATIVIDADE: Record<string, string> = { leite: "Leite", cafe: "Café", outros: "Outros" };

export const ROTULO_TIPO: Record<TipoOperacao, string> = {
  receita: "Receitas",
  despesa: "Despesas",
  transferencia: "Transferências entre contas",
  compromisso: "Compromissos em aberto",
  parcial: "Liquidações parciais",
  estorno: "Estornos",
};

export const ROTULO_MES = (mes: string) => {
  const [ano, m] = mes.split("-");
  const nomes = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  return `${nomes[Number(m) - 1] ?? m}/${ano}`;
};

export function rotuloSaldoContas(dto: RelatorioGerencialDTO, rotuloCompleto: string) {
  if (!dto.saldoContas?.somenteSitiosModoContas) return rotuloCompleto;
  const sitios = dto.saldoContas.nomesSitiosComContas?.join(", ");
  return sitios ? `Saldo dos sítios com contas · ${sitios}` : "Saldo dos sítios com contas";
}

interface SecaoCatalogo { id: SecaoId; rotulo: string; regime: RegimeRelatorio }

const SECOES: readonly SecaoCatalogo[] = [
  { id: "resumo", rotulo: "Resumo executivo", regime: "ambos" },
  { id: "saldoContas", rotulo: "Saldo por conta", regime: "realizado" },
  { id: "entradasSaidas", rotulo: "Entradas e saídas realizadas", regime: "realizado" },
  { id: "resultado", rotulo: "Resultado do período", regime: "realizado" },
  { id: "compromissos", rotulo: "Compromissos a pagar e a receber", regime: "previsto" },
  { id: "categorias", rotulo: "Despesas por categoria e centro de custo", regime: "realizado" },
  { id: "operacoes", rotulo: "Operações por tipo", regime: "ambos" },
  { id: "rastreabilidade", rotulo: "Rastreabilidade e documentos", regime: "ambos" },
];

export const rotuloSecao = (id: SecaoId): string => SECOES.find((s) => s.id === id)?.rotulo ?? id;

export function secoesDoDocumento(regime: RegimeRelatorio): SecaoId[] {
  return SECOES.filter(s => s.regime === "ambos" || regime === "ambos" || s.regime === regime).map(s => s.id);
}

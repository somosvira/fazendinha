import type { CoberturaModosFinanceiros, ModoFinanceiro, Operacao, VinculoLiquidacao } from "../novo-api";

export function modoDoSitio(config: CoberturaModosFinanceiros, propriedadeId: number | null): ModoFinanceiro | undefined {
  const modos = config.modosPorPropriedade;
  if (!modos) return "CONTAS";
  if (propriedadeId != null) return modos[propriedadeId];
  const unicos = new Set(Object.values(modos));
  return unicos.size === 1 ? unicos.values().next().value : undefined;
}

export function possuiSitioComContas(config: CoberturaModosFinanceiros, propriedadeId: number | null): boolean {
  if (propriedadeId != null) return modoDoSitio(config, propriedadeId) === "CONTAS";
  return !config.modosPorPropriedade || Object.values(config.modosPorPropriedade).includes("CONTAS");
}

export function vinculoDaLiquidacao(modo: ModoFinanceiro, contaId: string, bancoReferencia: string): VinculoLiquidacao {
  if (modo === "CONTAS") return { contaId };
  const banco = bancoReferencia.trim();
  return banco ? { bancoReferencia: banco } : {};
}

/** A transação da operação representa a entrada acordada. As baixas posteriores pertencem a parcelas. */
export function transacaoImediataDaOperacao(operacao: Pick<Operacao, "compromissos" | "transacoes">) {
  const imediata = operacao.compromissos.find(item => item.parcelaImediata);
  const idsDaEntrada = new Set(imediata?.liquidacoes?.map(item => item.transacao.id));
  const idsDeBaixas = new Set(operacao.compromissos.flatMap(item => item.liquidacoes?.map(liquidacao => liquidacao.transacao.id) ?? []));
  return operacao.transacoes.filter(item =>
    ["PAGAMENTO", "RECEBIMENTO", "APORTE", "RETIRADA"].includes(item.tipo)
    && (imediata ? idsDaEntrada.has(item.id) : !idsDeBaixas.has(item.id)),
  ).sort((a, b) => a.seq - b.seq)[0];
}

/** Algum sítio ativo usa o modo Gastos (base do Balanço em Todos os sítios). */
export function usaGastosEmAlgum(config: CoberturaModosFinanceiros): boolean {
  const modos = config.modosPorPropriedade;
  return !!modos && Object.values(modos).includes("GASTOS");
}

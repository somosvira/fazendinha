import type { UnidadeMedida } from "@prisma/client";
import { rotuloUnidade } from "../estoque/unidades.js";
import { validadeVencida } from "../estoque/partidas.calc.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

export type PartidaAvisos = { id: string; validade: Date | null; saldo: number };
// Há uma linha somente nas origens com movimentação até o dia da leitura.
export type SaldoAvisos = {
  produtoId: string; propriedadeId: number | null; nome: string; unidade: UnidadeMedida;
  minimo: number | null; aviso: number | null; fator: number; rotulo: string | null; fracionavel: boolean;
  fisico: number; disponivel: number; vencido: number; semValidade: number; comCiencia: number;
  partidas: PartidaAvisos[];
};

export const chaveSaldo = (sitio: number | null, produto: string) => `${sitio ?? "unico"}:${produto}`;
const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
export const quantidade = (valor: number, unidade: UnidadeMedida) => `${numero.format(valor)} ${rotuloUnidade(unidade)}`;

// Mesma precedência da página Estoque → Reposição. Um saldo negativo sempre
// exige conferência, mesmo quando o disponível para consumo foi limitado a zero.
function avaliar(s: SaldoAvisos) {
  if (s.fisico < 0) return "Saldo negativo";
  if (s.fator > 0 && !s.fracionavel && s.disponivel < s.fator && s.fisico > s.vencido + s.semValidade) {
    return s.rotulo?.toLowerCase() === "caixa" ? "Sem caixa inteira" : "Sem embalagem inteira";
  }
  if (s.disponivel === 0) return "Sem saldo";
  if (s.minimo != null && s.disponivel < s.minimo) return "Abaixo do mínimo";
  if (s.minimo != null && s.disponivel === s.minimo) return "No mínimo";
  if (s.aviso != null && s.disponivel <= s.aviso) return "Faixa preventiva";
  return null;
}

export function avisoSaldo(s: SaldoAvisos): Aviso | null {
  const situacao = avaliar(s);
  if (!situacao) return null;
  const q = (n: number) => quantidade(n, s.unidade);
  const produtoSaldo = chaveSaldo(s.propriedadeId, s.produtoId);
  const conferencia = s.fisico < 0;
  const detalhes: Aviso["detalhes"] = [
    ["Saldo físico", q(s.fisico)], ["Disponível", q(s.disponivel)],
    ["Vencido", q(s.vencido)], ["Validade desconhecida", q(s.semValidade)],
    ["Mínimo", s.minimo == null ? "Não definido" : q(s.minimo)],
  ];
  if (s.aviso != null) detalhes.push(["Aviso preventivo", q(s.aviso)]);
  if (s.comCiencia > s.disponivel) detalhes.push(["Disponível com ciência", q(s.comCiencia)]);
  if (s.fator > 0) detalhes.push(["Embalagem", `${q(s.fator)} por ${s.rotulo?.toLowerCase() ?? "embalagem"}`]);
  if (situacao === "Sem caixa inteira" || situacao === "Sem embalagem inteira") {
    detalhes.push(["Motivo", "A quantidade disponível por lote não completa uma embalagem."]);
  }
  const limite = situacao === "Faixa preventiva" && s.aviso != null ? ` · aviso até ${q(s.aviso)}`
    : s.minimo != null ? ` · mínimo de ${q(s.minimo)}` : "";
  return {
    chave: `saldo:${produtoSaldo}`, produtoSaldo, eixo: "estoque", subeixo: conferencia ? "Conferência" : "Reposição",
    propriedadeId: s.propriedadeId, titulo: s.nome, situacao, data: null,
    resumo: conferencia ? `${q(s.fisico)} na contagem` : `${q(s.disponivel)} ${s.disponivel === 1 ? "disponível" : "disponíveis"}${limite}`,
    atencao: situacao === "Faixa preventiva" ? "preventiva" : "critica",
    origem: conferencia ? "Estoque → Conferência" : "Estoque → Reposição", detalhes,
  };
}

export function avisosValidade(
  ctx: Pick<ContextoAvisos, "hoje" | "ate">, saldos: Iterable<SaldoAvisos>, codigos: Map<string, string>,
): Aviso[] {
  const hoje = new Date(ctx.hoje);
  const avisos: Aviso[] = [];
  for (const produto of saldos) for (const lote of produto.partidas) {
    if (!lote.validade || lote.saldo <= 0) continue;
    const data = lote.validade.toISOString().slice(0, 10);
    if (data > ctx.ate) continue;
    const vencido = validadeVencida(lote.validade, hoje);
    const codigo = codigos.get(lote.id) ?? "Sem código";
    const saldo = quantidade(lote.saldo, produto.unidade);
    avisos.push({
      chave: `validade:${chaveSaldo(produto.propriedadeId, lote.id)}`, propriedadeId: produto.propriedadeId,
      eixo: "estoque", subeixo: "Validades", titulo: produto.nome, resumo: `Lote ${codigo} · ${saldo}`,
      data, antecedencia: 7, origem: "Estoque → Ficha do produto → Lotes",
      situacao: vencido ? "Vencido" : data === ctx.hoje ? "Vence hoje" : "A vencer",
      atencao: vencido || data === ctx.hoje ? "critica" : "preventiva",
      detalhes: [["Lote", codigo], ["Quantidade do lote", saldo], ["Validade", data.split("-").reverse().join("/")]],
    });
  }
  return avisos;
}

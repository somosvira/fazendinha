import type { SaldoDTO } from "./api";
import { rotuloUnidade } from "../lib/unidades";
import type { FiltroReposicaoEstoque } from "./navegacao";

export const FILTROS_REPOSICAO: ReadonlyArray<{ id: FiltroReposicaoEstoque; rotulo: string }> = [
  { id: "todos", rotulo: "Todos" },
  { id: "agora", rotulo: "Repor agora" },
  { id: "proximos", rotulo: "Próximos do mínimo" },
];

type SituacaoReposicao = "negativo" | "zerado" | "semCaixaInteira" | "abaixo" | "minimo" | "proximo";

const MILESIMOS = 1000;
const formatoQuantidade = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

type ControleDeCaixa = Pick<SaldoDTO, "controlePorCaixa" | "fatorCaixa" | "unidade">;
type ProdutoParaReposicao = ControleDeCaixa & Pick<SaldoDTO, "minimoEstoque" | "avisoReposicao">;

export function formatarQuantidadeReposicao(valor: number, produto: ControleDeCaixa): string {
  const milesimos = Math.round(valor * MILESIMOS);
  const fator = Math.round(Number(produto.fatorCaixa) * MILESIMOS);
  if (produto.controlePorCaixa && fator > 0 && Number.isFinite(fator)) {
    const caixas = milesimos / fator;
    const exibido = Math.round(caixas * MILESIMOS) / MILESIMOS;
    // Frações que não cabem em três casas são exibidas na unidade exata de estoque.
    if (Math.round(exibido * fator) === milesimos && (exibido !== 0 || milesimos === 0)) {
      return `${formatoQuantidade.format(exibido)} ${Math.abs(exibido) === 1 ? "caixa" : "caixas"}`;
    }
  }
  const quantidade = milesimos / MILESIMOS;
  return `${formatoQuantidade.format(quantidade)} ${rotuloUnidade(produto.unidade, quantidade)}`;
}

const rotuloSituacao = {
  negativo: "Saldo negativo",
  zerado: "Sem saldo",
  semCaixaInteira: "Sem caixa inteira",
  abaixo: "Abaixo do mínimo",
  minimo: "No mínimo",
  proximo: "Próximo do mínimo",
} satisfies Record<SituacaoReposicao, string>;

const prioridade = {
  negativo: 0,
  zerado: 1,
  semCaixaInteira: 2,
  abaixo: 3,
  minimo: 4,
  proximo: 5,
} satisfies Record<SituacaoReposicao, number>;

type AvaliacaoReposicao = {
  disponivel: string;
  minimo: string;
  situacao: SituacaoReposicao;
  rotulo: string;
  motivo: string;
};

export type LinhaReposicao = AvaliacaoReposicao & {
  produto: SaldoDTO;
  propriedadeId?: number;
  sitio?: string;
};

export function avaliarReposicaoEstoque(produto: ProdutoParaReposicao, saldo: number, temMovimentacao: boolean): AvaliacaoReposicao | null {
  const { minimoEstoque, avisoReposicao, controlePorCaixa } = produto;
  const quantidade = (valor: number) => formatarQuantidadeReposicao(valor, produto);
  const fatorCaixa = Number(produto.fatorCaixa);
  let situacao: SituacaoReposicao;
  let motivo: string;
  if (saldo < 0) {
    situacao = "negativo";
    motivo = `O saldo está ${quantidade(-saldo)} abaixo de zero.`;
  } else if (saldo === 0) {
    if (!temMovimentacao) return null;
    situacao = "zerado";
    motivo = "O saldo disponível chegou a zero.";
  } else if (controlePorCaixa && Number.isFinite(fatorCaixa) && saldo < fatorCaixa) {
    situacao = "semCaixaInteira";
    const saldoFisico = formatarQuantidadeReposicao(saldo, { unidade: produto.unidade });
    motivo = `O saldo de ${saldoFisico} é menor que uma caixa completa.`;
  } else if (minimoEstoque != null && saldo < minimoEstoque) {
    situacao = "abaixo";
    motivo = `${quantidade(minimoEstoque - saldo)} abaixo do mínimo definido.`;
  } else if (minimoEstoque != null && saldo === minimoEstoque) {
    situacao = "minimo";
    motivo = `O saldo atingiu o mínimo de ${quantidade(minimoEstoque)}.`;
  } else if (avisoReposicao != null && saldo <= avisoReposicao) {
    situacao = "proximo";
    motivo = minimoEstoque == null
      ? `O saldo está na faixa de aviso de até ${quantidade(avisoReposicao)}.`
      : `Aviso até ${quantidade(avisoReposicao)}. Saldo ${quantidade(saldo - minimoEstoque)} acima do mínimo.`;
  } else {
    return null;
  }
  return {
    situacao, motivo,
    rotulo: controlePorCaixa && situacao === "zerado" ? "Sem caixas disponíveis"
      : situacao === "proximo" && minimoEstoque == null ? "Na faixa de aviso"
      : rotuloSituacao[situacao],
    disponivel: quantidade(saldo),
    minimo: minimoEstoque == null ? "Sem mínimo" : quantidade(minimoEstoque),
  };
}

export function listarReposicao(
  saldos: SaldoDTO[],
  propriedadeId: number | undefined,
  nomeSitio: (id: number) => string,
  produtoId?: string,
): LinhaReposicao[] {
  const linhas: LinhaReposicao[] = [];
  for (const produto of saldos) {
    if (produtoId && produto.produtoId !== produtoId) continue;
    // No consolidado por sítio a soma esconderia um saldo baixo compensado por outro sítio.
    if (produto.porSitioReposicao) {
      for (const saldo of produto.porSitioReposicao) {
        const avaliacao = avaliarReposicaoEstoque(produto, saldo.saldo, true);
        if (avaliacao) linhas.push({ ...avaliacao, produto, propriedadeId: saldo.propriedadeId, sitio: nomeSitio(saldo.propriedadeId) });
      }
    } else {
      const avaliacao = avaliarReposicaoEstoque(produto, produto.saldo, produto.temMovimentacao ?? false);
      if (avaliacao) linhas.push({ ...avaliacao, produto, propriedadeId });
    }
  }
  return linhas.sort((a, b) => prioridade[a.situacao] - prioridade[b.situacao]
    || a.produto.nome.localeCompare(b.produto.nome, "pt-BR")
    || (a.sitio ?? "").localeCompare(b.sitio ?? "", "pt-BR"));
}

export function filtrarReposicao(linhas: LinhaReposicao[], filtro: FiltroReposicaoEstoque): LinhaReposicao[] {
  if (filtro === "todos") return linhas;
  return linhas.filter(linha => (linha.situacao === "proximo") === (filtro === "proximos"));
}

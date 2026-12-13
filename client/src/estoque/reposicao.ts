import type { DisponibilidadeDTO, SaldoDTO } from "./api";
import { quantidadePrincipal, quantidadeBaseProduto, nomeEmbalagem } from "./unidadesProduto";
import type { FiltroReposicaoEstoque } from "./navegacao";

export const FILTROS_REPOSICAO: ReadonlyArray<{ id: FiltroReposicaoEstoque; rotulo: string }> = [
  { id: "todos", rotulo: "Todos" },
  { id: "agora", rotulo: "Repor agora" },
  { id: "proximos", rotulo: "Próximos do mínimo" },
];

type SituacaoReposicao = "negativo" | "zerado" | "semCaixaInteira" | "abaixo" | "minimo" | "proximo";

type ControleDeCaixa = Pick<SaldoDTO, "controlePorCaixa" | "fatorCaixa" | "unidade" | "permiteFracionamento" | "unidadePrincipal" | "unidadeContagem" | "rotuloRetirada">;
type ProdutoParaReposicao = ControleDeCaixa & Pick<SaldoDTO, "minimoEstoque" | "avisoReposicao">;

export function formatarQuantidadeReposicao(valor: number, produto: ControleDeCaixa): string {
  return quantidadePrincipal(produto, valor);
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
  detalhesDisponibilidade: string[];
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

type SaldoParaReposicao = DisponibilidadeDTO & { saldo: number };

export function detalhesDisponibilidadeEstoque(produto: ControleDeCaixa, saldos: SaldoParaReposicao): string[] {
  const detalhes: string[] = [];
  const disponivel = saldos.saldoDisponivel ?? saldos.saldo;
  const quantidade = (valor: number) => quantidadeBaseProduto(produto, valor);
  if (saldos.saldo !== disponivel) detalhes.push(`Saldo físico: ${quantidade(saldos.saldo)}`);
  if (saldos.saldoVencido) detalhes.push(`Vencido: ${quantidade(saldos.saldoVencido)}`);
  if (saldos.saldoValidadeDesconhecida) detalhes.push(`Validade desconhecida: ${quantidade(saldos.saldoValidadeDesconhecida)}`);
  if (saldos.saldoComCiencia != null && saldos.saldoComCiencia > disponivel) {
    detalhes.push(`Disponível com ciência: ${formatarQuantidadeReposicao(saldos.saldoComCiencia, produto)}`);
  }
  return detalhes;
}

export function avaliarReposicaoEstoque(produto: ProdutoParaReposicao, saldos: SaldoParaReposicao, temMovimentacao: boolean): AvaliacaoReposicao | null {
  const saldo = saldos.saldoDisponivel ?? saldos.saldo;
  const saldoFisico = saldos.saldoParaContagem ?? saldos.saldo;
  const { minimoEstoque, avisoReposicao, controlePorCaixa } = produto;
  const quantidade = (valor: number) => formatarQuantidadeReposicao(valor, produto);
  const fatorCaixa = Number(produto.fatorCaixa);
  let situacao: SituacaoReposicao;
  let motivo: string;
  if (saldoFisico < 0) {
    situacao = "negativo";
    motivo = `O saldo está ${quantidade(-saldoFisico)} abaixo de zero.`;
  } else if (controlePorCaixa && !produto.permiteFracionamento && fatorCaixa > 0 && saldo < fatorCaixa
    && saldoFisico > (saldos.saldoVencido ?? 0) + (saldos.saldoValidadeDesconhecida ?? 0)) {
    situacao = "semCaixaInteira";
    motivo = "A quantidade disponível por lote não completa uma embalagem.";
  } else if (saldo === 0) {
    if (!temMovimentacao) return null;
    situacao = "zerado";
    motivo = "O saldo disponível chegou a zero.";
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
    detalhesDisponibilidade: detalhesDisponibilidadeEstoque(produto, saldos),
    rotulo: situacao === "semCaixaInteira" && nomeEmbalagem(produto) !== "caixa" ? "Sem embalagem inteira"
      : controlePorCaixa && situacao === "zerado" && !produto.permiteFracionamento ? `Sem ${nomeEmbalagem(produto, 2)} disponíveis`
      : situacao === "proximo" && minimoEstoque == null ? "Na faixa de aviso"
      : rotuloSituacao[situacao],
    disponivel: quantidade(saldo),
    minimo: minimoEstoque == null ? "Sem mínimo" : quantidade(minimoEstoque),
  };
}

export function avaliarReposicaoPorSitio(produto: ProdutoParaReposicao, saldos: NonNullable<SaldoDTO["porSitioReposicao"]>) {
  return saldos.flatMap(saldo => {
    const avaliacao = avaliarReposicaoEstoque(produto, saldo, true);
    return avaliacao ? [{ ...avaliacao, propriedadeId: saldo.propriedadeId }] : [];
  });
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
      for (const avaliacao of avaliarReposicaoPorSitio(produto, produto.porSitioReposicao)) {
        linhas.push({ ...avaliacao, produto, sitio: nomeSitio(avaliacao.propriedadeId) });
      }
    } else {
      const avaliacao = avaliarReposicaoEstoque(produto, produto, produto.temMovimentacao ?? false);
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

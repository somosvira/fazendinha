import { converterQuantidade, rotuloUnidade, UNIDADES, type UnidadeMedida } from "../lib/unidades";
import { nomeRotuloEmbalagem, quantidadeEstoqueEmbalagem, type ApresentacaoEmbalagem } from "./embalagem";

export type UnidadesProduto = {
  unidadePrincipal?: "BASE" | "EMBALAGEM" | null;
  permiteFracionamento?: boolean;
  unidadeContagem?: string | null;
};

type ProdutoComUnidades = UnidadesProduto & {
  unidade: UnidadeMedida;
  controlePorCaixa?: boolean;
  fatorCaixa?: string | null;
  conteudoEmbalagem?: string | null;
  rotuloEmbalagem?: string | null;
  rotuloRetirada?: string | null;
  embalagem?: ApresentacaoEmbalagem | null;
};

const MILESIMOS = 1000;
const formato = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

function rotuloContagem(produto: ProdutoComUnidades): string | null {
  if (produto.unidade === "CX" || produto.unidade === "SC") return produto.unidadeContagem?.trim() || UNIDADES[produto.unidade].nomeLongo;
  return produto.unidade === "UN" ? produto.unidadeContagem?.trim() || null : null;
}

export function fatorEmbalagem(produto: ProdutoComUnidades): number {
  const fatorConferido = Number(produto.fatorCaixa);
  if (Number.isFinite(fatorConferido) && fatorConferido > 0) return fatorConferido;
  const conteudoBase = Number(produto.conteudoEmbalagem);
  if (Number.isFinite(conteudoBase) && conteudoBase > 0) return conteudoBase;
  const embalagem = produto.embalagem;
  if (embalagem && UNIDADES[embalagem.unidadeConteudo].base === UNIDADES[produto.unidade].base) {
    const conteudo = converterQuantidade(Number(embalagem.conteudo), embalagem.unidadeConteudo, produto.unidade);
    const convertido = Math.round(conteudo * MILESIMOS) / MILESIMOS;
    if (Number.isFinite(convertido) && convertido > 0 && Math.abs(conteudo - convertido) < 1e-9) return convertido;
  }
  return rotuloContagem(produto) ? 1 : 0;
}

export function nomeEmbalagem(produto: ProdutoComUnidades, quantidade = 1): string {
  const rotulo = produto.rotuloRetirada?.trim() || produto.unidadeContagem?.trim() || produto.embalagem?.rotulo?.trim()
    || produto.rotuloEmbalagem?.trim() || rotuloContagem(produto)
    || (produto.controlePorCaixa ? "caixa" : null);
  return nomeRotuloEmbalagem(rotulo, Math.abs(quantidade), true);
}

export function usaEmbalagemPrincipal(produto: ProdutoComUnidades): boolean {
  const principal = produto.unidadePrincipal ?? (produto.controlePorCaixa ? "EMBALAGEM" : "BASE");
  return principal === "EMBALAGEM" && fatorEmbalagem(produto) > 0;
}

/** O custo médio por unidade já veio arredondado. Para a embalagem,
 * use o valor integral e o saldo físico, inclusive as unidades indisponíveis. */
export function custoMedioPrincipal(produto: ProdutoComUnidades & {
  saldo: number | string; valor: number | string | null; custoMedio: number | string | null;
}) {
  if (produto.custoMedio == null) return null;
  if (!usaEmbalagemPrincipal(produto)) return Number(produto.custoMedio);
  const fator = fatorEmbalagem(produto);
  if (produto.valor != null && Number(produto.saldo) > 0) return Number(produto.valor) * fator / Number(produto.saldo);
  return Number(produto.custoMedio) * fator;
}

export function exigeContagemInteira(produto: ProdutoComUnidades): boolean {
  return !!rotuloContagem(produto) && fatorEmbalagem(produto) === 1;
}

export function temEmbalagemComConteudo(produto: ProdutoComUnidades): boolean {
  const fator = fatorEmbalagem(produto);
  return fator > 0 && (fator !== 1 || !rotuloContagem(produto));
}

export function nomeUnidadeBase(produto: ProdutoComUnidades, quantidade = 2): string {
  return fatorEmbalagem(produto) === 1 && rotuloContagem(produto)
    ? nomeEmbalagem(produto, quantidade) : rotuloUnidade(produto.unidade, quantidade);
}

export function quantidadeBaseDeEmbalagens(produto: ProdutoComUnidades, quantidade: string): number | null {
  const fator = fatorEmbalagem(produto);
  if (!(fator > 0) || quantidade.trim() === "") return null;
  if (Number(quantidade) === 0) return 0;
  return quantidadeEstoqueEmbalagem(quantidade, { conteudoEstoque: String(fator), unidadeEstoque: produto.unidade });
}

function quantidadeNaBase(unidade: UnidadeMedida, valor: number): string {
  return `${formato.format(valor)} ${rotuloUnidade(unidade, valor)}`;
}

function quantidadeFracionada(unidade: UnidadeMedida, valor: number): string {
  if (Math.abs(valor) < 1 && (unidade === "L" || unidade === "KG")) {
    const menor = unidade === "L" ? "ML" : "G";
    return quantidadeNaBase(menor, converterQuantidade(valor, unidade, menor));
  }
  return quantidadeNaBase(unidade, valor);
}

function quantidadeEmEmbalagens(produto: ProdutoComUnidades, milesimos: number, fatorMilesimos: number): string {
  const absoluto = Math.abs(milesimos);
  const inteiras = Math.floor(absoluto / fatorMilesimos);
  const resto = absoluto % fatorMilesimos;
  if (inteiras === 0 && resto !== 0) return quantidadeFracionada(produto.unidade, milesimos / MILESIMOS);
  const embalagens = `${formato.format(milesimos < 0 ? -inteiras : inteiras)} ${nomeEmbalagem(produto, inteiras)}`;
  if (resto === 0) return embalagens;
  const sinal = milesimos < 0 ? "-" : "+";
  return `${embalagens} ${sinal} ${quantidadeFracionada(produto.unidade, resto / MILESIMOS)}`;
}

function milesimos(valor: number | string): number {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return 0;
  return Math.sign(numero) * Math.round(Math.abs(numero) * MILESIMOS) || 0;
}

export function quantidadePrincipal(produto: ProdutoComUnidades, valorBase: number | string): string {
  const valor = milesimos(valorBase);
  const fator = milesimos(fatorEmbalagem(produto));
  if (fator === MILESIMOS && rotuloContagem(produto)) {
    const contagem = valor / MILESIMOS;
    return `${formato.format(contagem)} ${nomeEmbalagem(produto, contagem)}`;
  }
  if (fator > 0 && usaEmbalagemPrincipal(produto)) return quantidadeEmEmbalagens(produto, valor, fator);
  return quantidadeNaBase(produto.unidade, valor / MILESIMOS);
}

export function equivalenciaProduto(produto: ProdutoComUnidades, valorBase: number | string): string | null {
  const valor = milesimos(valorBase);
  const fator = milesimos(fatorEmbalagem(produto));
  if (fator <= 0 || (fator === MILESIMOS && rotuloContagem(produto)) || Math.abs(valor) < fator) return null;
  return usaEmbalagemPrincipal(produto)
    ? quantidadeNaBase(produto.unidade, valor / MILESIMOS)
    : quantidadeEmEmbalagens(produto, valor, fator);
}

export function quantidadeBaseProduto(produto: ProdutoComUnidades, valorBase: number | string): string {
  const valor = milesimos(valorBase) / MILESIMOS;
  return `${formato.format(valor)} ${nomeUnidadeBase(produto, valor)}`;
}

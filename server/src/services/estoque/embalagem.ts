import { Prisma, UnidadeMedida } from "@prisma/client";
import { z } from "zod";
import { FinanceiroError } from "../financeiro/regras.js";
import { converterQuantidade, mesmaBase } from "./unidades.js";

const MAX_QUANTIDADE_ESTOQUE = "999999999.999";

export const conteudoEmbalagemSchema = z.string().trim().regex(/^\d{1,9}(\.\d{1,3})?$/, "Informe um conteúdo com até três casas decimais.")
  .refine(valor => Number(valor) > 0, "O conteúdo da embalagem deve ser maior que zero.");

export const embalagemConferidaSchema = z.object({
  conteudoEstoque: conteudoEmbalagemSchema,
  unidadeEstoque: z.nativeEnum(UnidadeMedida),
}).strict();

export function aceitaEntradaPorEmbalagem(tipo: string) {
  return tipo === "COMPRA_ESTOQUE" || tipo === "INVENTARIO_INICIAL";
}

type ApresentacaoEmbalagem = {
  unidade: UnidadeMedida;
  conteudo: Prisma.Decimal;
  rotulo: string | null;
};
type FonteCatalogo = {
  apresentacao?: string | null;
  conteudoEmbalagem?: Prisma.Decimal | null;
  rotuloEmbalagem?: string | null;
  unidadeSugerida: UnidadeMedida;
  servico?: boolean;
};
export const selecionarEmbalagemCatalogo = {
  apresentacao: true, conteudoEmbalagem: true, rotuloEmbalagem: true, unidadeSugerida: true, servico: true,
} satisfies Prisma.ProdutoCatalogoSelect;

type FonteProduto = {
  unidade: UnidadeMedida;
  apresentacao?: string | null;
  conteudoEmbalagem?: Prisma.Decimal | null;
  unidadeConteudoEmbalagem?: UnidadeMedida | null;
  rotuloEmbalagem?: string | null;
  produtoCatalogo?: FonteCatalogo | null;
  servico?: boolean;
};

function quantidadeRepresentavel(valor: Prisma.Decimal) {
  return valor.gt(0) && valor.decimalPlaces() <= 3 && valor.lte(MAX_QUANTIDADE_ESTOQUE);
}

/** Só aceita apresentações simples e completas. Concentração e volume de diluente não são conteúdo. */
export function interpretarEmbalagem(apresentacao: string | null | undefined): ApresentacaoEmbalagem | null {
  const textoApresentacao = apresentacao?.trim().replace(/^fr[.,]\s*(?=\d)/i, "Frasco ") ?? "";
  const simples = /^(Frasco(?:[- ]ampola)?|Fr\.|Ampola|Bisnaga|Sachê|Sache|Balde|Pote|Saco|Galão|Galao|Caixa|Tambor|Embalagem|Seringa|Bombona|Envelope|Barrica|Pacote|Lata|Tubo|Cartucho|Flaconete|Injetor|Bujão)\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*(ml|mililitros?|l|litros?|g|gramas?|kg|quilogramas?|doses?)$/i.exec(textoApresentacao);
  if (!simples) return null;
  // Uma grafia como 1.000 mL pode representar um ou mil mililitros.
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(simples[2])) return null;
  const valor = new Prisma.Decimal(simples[2].replace(",", "."));
  if (!valor.gt(0)) return null;
  const texto = simples[3].toLowerCase();
  const litros = texto === "l" || texto.startsWith("litro");
  const quilos = texto === "kg" || texto.startsWith("quilograma");
  const unidade: UnidadeMedida = litros || texto === "ml" || texto.startsWith("mililitro") ? "ML"
    : quilos || texto === "g" || texto.startsWith("grama") ? "G" : "DOSE";
  const fator = litros || quilos ? 1000 : 1;
  const conteudo = valor.mul(fator);
  if (!quantidadeRepresentavel(conteudo)) return null;
  return { unidade, conteudo, rotulo: simples[1] };
}

function embalagemDoCatalogo(catalogo: FonteCatalogo | null | undefined): ApresentacaoEmbalagem | null {
  if (!catalogo || catalogo.servico) return null;
  if (catalogo.conteudoEmbalagem != null) return {
    conteudo: catalogo.conteudoEmbalagem, unidade: catalogo.unidadeSugerida, rotulo: catalogo.rotuloEmbalagem ?? null,
  };
  return interpretarEmbalagem(catalogo.apresentacao);
}

export function resolverApresentacaoEmbalagem(produto: Omit<FonteProduto, "unidade">) {
  if (produto.servico) return null;
  const { conteudoEmbalagem, unidadeConteudoEmbalagem } = produto;
  const estruturaLocal = conteudoEmbalagem != null && unidadeConteudoEmbalagem != null;
  const fonteLocal = estruturaLocal || produto.apresentacao != null;
  const apresentacao = estruturaLocal ? {
    conteudo: conteudoEmbalagem, unidade: unidadeConteudoEmbalagem, rotulo: produto.rotuloEmbalagem ?? null,
  } : fonteLocal ? interpretarEmbalagem(produto.apresentacao) : embalagemDoCatalogo(produto.produtoCatalogo);
  return apresentacao ? { ...apresentacao, origem: fonteLocal ? "fazenda" as const : "catalogo" as const } : null;
}

/** O fator só é aplicável quando a unidade de origem e a de controle têm a mesma dimensão. */
export function resolverEmbalagemProduto(produto: FonteProduto) {
  const apresentacao = resolverApresentacaoEmbalagem(produto);
  if (!apresentacao || !mesmaBase(apresentacao.unidade, produto.unidade)) return null;
  const conteudoEstoque = converterQuantidade(apresentacao.conteudo, apresentacao.unidade, produto.unidade);
  if (!quantidadeRepresentavel(conteudoEstoque)) return null;
  return { ...apresentacao, conteudoEstoque, unidadeEstoque: produto.unidade };
}

/** Uma caixa na unidade de estoque ou uma embalagem de caixa conferida no cadastro. */
export function resolverFatorCaixa(produto: FonteProduto): Prisma.Decimal | null {
  if (produto.servico) return null;
  if (produto.unidade === "CX") return new Prisma.Decimal(1);

  const propria = produto.conteudoEmbalagem != null && produto.unidadeConteudoEmbalagem != null;
  const catalogoEstruturado = produto.apresentacao == null && produto.produtoCatalogo?.conteudoEmbalagem != null;
  if (!propria && !catalogoEstruturado) return null;
  const embalagem = resolverEmbalagemProduto(produto);
  return embalagem && /^(caixa|cx)$/i.test(embalagem.rotulo?.trim() ?? "") ? embalagem.conteudoEstoque : null;
}

export function embalagemDTO(embalagem: ReturnType<typeof resolverEmbalagemProduto>) {
  return {
    conteudoEmbalagem: embalagem?.conteudoEstoque.toString() ?? null,
    rotuloEmbalagem: embalagem?.rotulo ?? null,
    embalagem: embalagem ? { conteudo: embalagem.conteudo.toString(), unidadeConteudo: embalagem.unidade, rotulo: embalagem.rotulo, origem: embalagem.origem } : null,
  };
}

export function quantidadeDaEmbalagem(quantidade: Prisma.Decimal, conteudo: Prisma.Decimal.Value, campo?: string) {
  if (!quantidade.isInteger() || !quantidade.gt(0)) throw new FinanceiroError("VALIDACAO", "Informe uma quantidade inteira e positiva de embalagens", campo);
  if (!quantidadeRepresentavel(quantidade)) throw new FinanceiroError("VALIDACAO", "Quantidade de embalagens excede a precisão do estoque", campo);
  const total = quantidade.mul(conteudo);
  if (!quantidadeRepresentavel(total))
    throw new FinanceiroError("VALIDACAO", "Conteúdo das embalagens excede a precisão do estoque", campo);
  return total;
}

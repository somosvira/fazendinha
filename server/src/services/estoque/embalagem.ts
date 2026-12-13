import { Prisma, UnidadeMedida } from "@prisma/client";
import { z } from "zod";
import { FinanceiroError } from "../financeiro/regras.js";
import { converterQuantidade, mesmaBase } from "./unidades.js";
import { quantidadeEstoqueRepresentavel } from "./validacoes.js";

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

type ControleEmbalagem = {
  controlePorCaixa?: boolean;
  unidadePrincipal?: string | null;
  permiteFracionamento?: boolean;
  unidadeContagem?: string | null;
};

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
  if (!quantidadeEstoqueRepresentavel(conteudo)) return null;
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
  if (!quantidadeEstoqueRepresentavel(conteudoEstoque)) return null;
  return { ...apresentacao, conteudoEstoque, unidadeEstoque: produto.unidade };
}

export function resolverUnidadePrincipal(produto: ControleEmbalagem) {
  if (produto.unidadePrincipal === "BASE" || produto.unidadePrincipal === "EMBALAGEM") return produto.unidadePrincipal;
  return produto.controlePorCaixa ? "EMBALAGEM" : "BASE";
}

export function unidadeAceitaContagem(unidade: UnidadeMedida) {
  return unidade === "UN" || unidade === "CX" || unidade === "SC";
}

export function resolverEmbalagemRetirada(produto: FonteProduto & ControleEmbalagem) {
  if (produto.servico) return null;
  const rotuloNativo = produto.unidade === "CX" ? "Caixa" : produto.unidade === "SC" ? "Saco" : null;
  const rotuloContagem = unidadeAceitaContagem(produto.unidade) ? produto.unidadeContagem?.trim() : null;
  // A contagem legada por caixa sempre usou fator um quando a unidade já era CX.
  if (rotuloContagem || (produto.unidade === "CX" && produto.unidadePrincipal == null)) {
    return { fator: new Prisma.Decimal(1), rotulo: rotuloContagem || "Caixa", somenteEmbalagem: true };
  }

  const propria = produto.conteudoEmbalagem != null && produto.unidadeConteudoEmbalagem != null;
  const catalogoEstruturado = produto.apresentacao == null && produto.produtoCatalogo?.conteudoEmbalagem != null;
  if (propria || catalogoEstruturado) {
    const embalagem = resolverEmbalagemProduto(produto);
    return embalagem ? { fator: embalagem.conteudoEstoque, rotulo: embalagem.rotulo?.trim() || "Embalagem", somenteEmbalagem: false } : null;
  }

  return rotuloNativo ? { fator: new Prisma.Decimal(1), rotulo: rotuloNativo, somenteEmbalagem: true } : null;
}

export function exigeContagemInteira(produto: FonteProduto & ControleEmbalagem) {
  return resolverEmbalagemRetirada(produto)?.somenteEmbalagem === true && !resolverEmbalagemProduto(produto);
}

/** Entradas e baixas podem ler conteúdo comercial ou contar a embalagem sem conversão. */
export function resolverEmbalagemMovimento(produto: FonteProduto & ControleEmbalagem) {
  const comercial = resolverEmbalagemProduto(produto);
  if (comercial) return comercial;
  const contagem = resolverEmbalagemRetirada(produto);
  if (!contagem?.somenteEmbalagem) return null;
  return {
    conteudo: contagem.fator, conteudoEstoque: contagem.fator,
    unidade: produto.unidade, unidadeEstoque: produto.unidade,
    rotulo: contagem.rotulo, origem: "fazenda" as const,
  };
}

export function controleEmbalagemDTO(produto: FonteProduto & ControleEmbalagem) {
  const embalagem = resolverEmbalagemRetirada(produto);
  return {
    controlePorCaixa: produto.controlePorCaixa === true,
    unidadePrincipal: resolverUnidadePrincipal(produto),
    permiteFracionamento: produto.permiteFracionamento === true,
    unidadeContagem: produto.unidadeContagem ?? null,
    fatorCaixa: embalagem?.fator.toString() ?? null,
    rotuloRetirada: embalagem?.rotulo ?? null,
  };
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
  if (!quantidadeEstoqueRepresentavel(quantidade)) throw new FinanceiroError("VALIDACAO", "Quantidade de embalagens excede a precisão do estoque", campo);
  const total = quantidade.mul(conteudo);
  if (!quantidadeEstoqueRepresentavel(total))
    throw new FinanceiroError("VALIDACAO", "Conteúdo das embalagens excede a precisão do estoque", campo);
  return total;
}

import { rotuloUnidade, UNIDADES, type UnidadeMedida } from "../lib/unidades";

export const UNIDADE_EMBALAGEM = "embalagem";

export type ApresentacaoEmbalagem = {
  conteudo: string;
  unidadeConteudo: UnidadeMedida;
  rotulo: string | null;
  origem?: "fazenda" | "catalogo";
};

export type EmbalagemConferida = { conteudoEstoque: string; unidadeEstoque: UnidadeMedida };
export type EmbalagemItem = EmbalagemConferida & ApresentacaoEmbalagem;
export type EmbalagemSnapshot = {
  versao: 1;
  conteudo: string;
  unidadeEstoque: UnidadeMedida;
  quantidadeEstoque: string;
  rotulo?: string | null;
  conteudoApresentacao?: string;
  unidadeApresentacao?: UnidadeMedida;
  origem?: "fazenda" | "catalogo";
};

type ReferenciaEmbalagem = {
  conteudoEmbalagem?: string | null;
  rotuloEmbalagem?: string | null;
  embalagem?: ApresentacaoEmbalagem | null;
};

export function embalagemDoItem(item: ReferenciaEmbalagem, unidadeEstoque: UnidadeMedida): EmbalagemItem | undefined {
  if (!item.conteudoEmbalagem || !(Number(item.conteudoEmbalagem) > 0)) return;
  return {
    conteudoEstoque: item.conteudoEmbalagem,
    unidadeEstoque,
    conteudo: item.conteudoEmbalagem,
    unidadeConteudo: unidadeEstoque,
    rotulo: item.rotuloEmbalagem ?? null,
    ...item.embalagem,
  };
}

export function embalagemDoSnapshot(snapshot: EmbalagemSnapshot): EmbalagemItem {
  return {
    conteudoEstoque: snapshot.conteudo,
    unidadeEstoque: snapshot.unidadeEstoque,
    conteudo: snapshot.conteudoApresentacao ?? snapshot.conteudo,
    unidadeConteudo: snapshot.unidadeApresentacao ?? snapshot.unidadeEstoque,
    rotulo: snapshot.rotulo ?? null,
    origem: snapshot.origem,
  };
}

export function mesmaEmbalagem(a: EmbalagemConferida, b: EmbalagemConferida): boolean {
  return a.unidadeEstoque === b.unidadeEstoque && Number(a.conteudoEstoque) === Number(b.conteudoEstoque);
}

const rotulos: Record<string, readonly [string, string]> = {
  ampola: ["ampola", "ampolas"],
  balde: ["balde", "baldes"],
  barrica: ["barrica", "barricas"],
  bisnaga: ["bisnaga", "bisnagas"],
  bombona: ["bombona", "bombonas"],
  bujão: ["bujão", "bujões"],
  cartucho: ["cartucho", "cartuchos"],
  flaconete: ["flaconete", "flaconetes"],
  injetor: ["injetor", "injetores"],
  lata: ["lata", "latas"],
  tubo: ["tubo", "tubos"],
  caixa: ["caixa", "caixas"],
  cx: ["caixa", "caixas"],
  envelope: ["envelope", "envelopes"],
  fr: ["frasco", "frascos"],
  "fr.": ["frasco", "frascos"],
  frasco: ["frasco", "frascos"],
  "frasco ampola": ["frasco-ampola", "frascos-ampola"],
  "frasco-ampola": ["frasco-ampola", "frascos-ampola"],
  galão: ["galão", "galões"],
  galao: ["galão", "galões"],
  pacote: ["pacote", "pacotes"],
  pote: ["pote", "potes"],
  sachê: ["sachê", "sachês"],
  sache: ["sachê", "sachês"],
  saco: ["saco", "sacos"],
  sc: ["saco", "sacos"],
  seringa: ["seringa", "seringas"],
  tambor: ["tambor", "tambores"],
};

export function nomeRotuloEmbalagem(rotuloOriginal: string | null | undefined, quantidade: number, preservarRotulo = false): string {
  const rotulo = rotuloOriginal?.trim().toLocaleLowerCase("pt-BR");
  const nome = rotulo ? rotulos[rotulo] : undefined;
  if (nome) return quantidade === 1 ? nome[0] : nome[1];
  if (preservarRotulo && rotulo) return quantidade === 1 || rotulo.endsWith("s") ? rotulo : `${rotulo}${/[rz]$/.test(rotulo) ? "es" : "s"}`;
  return quantidade === 1 ? "embalagem" : "embalagens";
}

export function rotuloEmbalagem(embalagem: ApresentacaoEmbalagem | undefined, quantidade: number): string {
  return nomeRotuloEmbalagem(embalagem?.rotulo, quantidade);
}

function quantidadeFormatada(valor: number, unidade: UnidadeMedida, agruparMilhares = true) {
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 3, useGrouping: agruparMilhares })} ${rotuloUnidade(unidade, valor)}`;
}

export function rotuloApresentacaoEmbalagem(embalagem: ApresentacaoEmbalagem, agruparMilhares = true): string {
  const rotulo = embalagem.rotulo?.trim();
  const nome = (rotulo && rotulos[rotulo.toLocaleLowerCase("pt-BR")]?.[0]) || rotulo || "Embalagem";
  return `${nome.charAt(0).toLocaleUpperCase("pt-BR") + nome.slice(1)} de ${quantidadeFormatada(Number(embalagem.conteudo), embalagem.unidadeConteudo, agruparMilhares)}`;
}

export function apresentacaoProduto(produto?: { apresentacao?: string | null; embalagemPropria?: ApresentacaoEmbalagem | null; origemCampos?: { apresentacao: "fazenda" | "catalogo" } } | null): string {
  if (produto?.embalagemPropria && (!produto.apresentacao || produto.origemCampos?.apresentacao === "catalogo"))
    // O campo editável usa texto que também pode ser interpretado como apresentação pelo servidor.
    return rotuloApresentacaoEmbalagem(produto.embalagemPropria, false);
  return produto?.apresentacao ?? "";
}

export function quantidadeEstoqueEmbalagem(quantidade: string, embalagem: EmbalagemConferida): number | null {
  const unidades = Number(quantidade);
  if (!Number.isInteger(unidades) || unidades < 1 || unidades > 999999999) return null;
  const totalMilesimos = unidades * Math.round(Number(embalagem.conteudoEstoque) * 1000);
  return totalMilesimos > 0 && totalMilesimos <= 999999999999 ? totalMilesimos / 1000 : null;
}

export function descreverConversaoEmbalagem(quantidade: string, embalagem: EmbalagemItem, total: number | null): string | null {
  if (total == null) return null;
  const unidades = Number(quantidade);
  return `${unidades.toLocaleString("pt-BR")} ${rotuloEmbalagem(embalagem, unidades)} × ${quantidadeFormatada(Number(embalagem.conteudo), embalagem.unidadeConteudo)} = ${quantidadeFormatada(total, embalagem.unidadeEstoque)}`;
}

const BASES_COM_EQUIVALENCIA = new Set(["KG", "L"]);

/** A apresentação interpretada guarda "Frasco de 1 L" como 1000 mL; a leitura volta para L/kg quando é exata. */
function tamanhoEmbalagem(conteudo: number, unidade: UnidadeMedida) {
  const maior = unidade === "ML" ? "L" : unidade === "G" ? "KG" : null;
  return maior && conteudo >= 1000 && Number.isInteger(conteudo / 1000) ? quantidadeFormatada(conteudo / 1000, maior) : quantidadeFormatada(conteudo, unidade);
}

/** Embalagem em que o produto é contado, ex.: "Frasco de 100 mL". Só peso e volume, como a equivalência. */
export function unidadeDeContagem(embalagem: EmbalagemItem | undefined): string | null {
  if (!embalagem) return null;
  const unidade = UNIDADES[embalagem.unidadeEstoque];
  if (!unidade || !BASES_COM_EQUIVALENCIA.has(unidade.base) || !(Number(embalagem.conteudoEstoque) > 0)) return null;
  const rotulo = `${rotuloEmbalagem(embalagem, 1)} de ${tamanhoEmbalagem(Number(embalagem.conteudo), embalagem.unidadeConteudo)}`;
  return rotulo.charAt(0).toLocaleUpperCase("pt-BR") + rotulo.slice(1);
}

/**
 * Leitura do saldo na embalagem usada para contar o produto. Só peso e volume;
 * peças, saldo zero/negativo ou produto sem embalagem resolvida não têm equivalência.
 */
export function equivalenciaEmbalagem(saldo: number | string, embalagem: EmbalagemItem | undefined): string | null {
  if (!embalagem) return null;
  const unidade = UNIDADES[embalagem.unidadeEstoque];
  if (!unidade || !BASES_COM_EQUIVALENCIA.has(unidade.base)) return null;
  const saldoMilesimos = Math.round(Number(saldo) * 1000);
  const conteudoMilesimos = Math.round(Number(embalagem.conteudoEstoque) * 1000);
  if (!(saldoMilesimos > 0) || !(conteudoMilesimos > 0)) return null;
  const tamanho = tamanhoEmbalagem(Number(embalagem.conteudo), embalagem.unidadeConteudo);
  if (saldoMilesimos % conteudoMilesimos === 0) {
    const inteiras = saldoMilesimos / conteudoMilesimos;
    return `equivalente a ${inteiras.toLocaleString("pt-BR")} ${rotuloEmbalagem(embalagem, inteiras)} de ${tamanho}`;
  }
  return `${rotuloEmbalagem(embalagem, 1)} de ${tamanho}`;
}

import { Barrel, Box, Cylinder, Dna, Droplets, Filter, FlaskRound, Hand, Milk, Package, PaintBucket, PillBottle, Pipette, ShoppingBag, Syringe, TestTube, TestTubeDiagonal, Wheat, type LucideIcon } from "lucide-react";

const semAcento = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

/** Ícone da embalagem cadastrada (rótulo da apresentação). */
const PorEmbalagem: Record<string, LucideIcon> = {
  frasco: Milk, fr: Milk, "fr.": Milk, galao: Milk,
  "frasco ampola": FlaskRound, "frasco-ampola": FlaskRound, flaconete: FlaskRound,
  ampola: TestTube,
  seringa: Syringe, injetor: Syringe,
  bisnaga: TestTubeDiagonal, tubo: TestTubeDiagonal,
  saco: ShoppingBag,
  caixa: Box, cartucho: Box,
  pacote: Package, sache: Package, envelope: Package, embalagem: Package,
  balde: PaintBucket,
  lata: Cylinder, pote: Cylinder, bujao: Cylinder,
  tambor: Barrel, barrica: Barrel, bombona: Barrel,
};

export function iconeDaEmbalagem(rotulo: string | null | undefined): LucideIcon | undefined {
  return rotulo ? PorEmbalagem[semAcento(rotulo)] : undefined;
}

/** Palavras do nome que dizem o que o item é, quando não há embalagem cadastrada. */
const PorNome: [RegExp, LucideIcon][] = [
  [/\b(seringa|agulha|vacina)/, Syringe],
  [/\bpipeta/, Pipette],
  [/\bluva/, Hand],
  [/\b(semen|embriao|dose genetica)/, Dna],
  [/\b(leite|colostro)\b/, Milk],
  [/\b(soro|frasco)/, Milk],
  [/\b(racao|milho|farelo|feno|silagem|polpa|nucleo|mineral|sal\b|bicarbonato|ureia|concentrado)/, Wheat],
  [/\b(detergente|dipping|antisseptico|desinfetante|iodo|sanitizante)/, Droplets],
  [/\bfiltro/, Filter],
  [/\b(medicamento|vermifugo|antibiotico|hormon|anti-?inflamatorio|ocitocina)/, PillBottle],
];

type ItemIcone = { nome: string; rotuloEmbalagem?: string | null; embalagem?: { rotulo?: string | null } | null; usoGenetico?: boolean; usoSanitario?: boolean; usoNutricional?: boolean };

/** Ícone específico do item: embalagem cadastrada, depois o nome, depois o uso; caixa genérica no fim. */
export function iconeDoProduto(item: ItemIcone): LucideIcon {
  const porEmbalagem = iconeDaEmbalagem(item.embalagem?.rotulo ?? item.rotuloEmbalagem);
  if (porEmbalagem) return porEmbalagem;
  const nome = semAcento(item.nome);
  const porNome = PorNome.find(([padrao]) => padrao.test(nome))?.[1];
  if (porNome) return porNome;
  if (item.usoGenetico) return Dna;
  if (item.usoSanitario) return PillBottle;
  if (item.usoNutricional) return Wheat;
  return Package;
}

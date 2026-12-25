import { totalPartosCategoria, type PartoParaContagem } from "../pecuaria/rebanho/partos.calc.js";

export const DIA_MS = 86400000;
// Chamada milhões de vezes no painel (animal × dia), para poucas centenas de datas distintas.
const textos = new Map<number, string>();
export const textoDia = (data: Date) => { const t = data.getTime(); let texto = textos.get(t); if (texto === undefined) { texto = data.toISOString().slice(0, 10); if (textos.size > 20000) textos.clear(); textos.set(t, texto); } return texto; };
export type AnimalPopulacao = {
  id: string;
  sexo: string;
  dataEntrada: Date;
  partosAntesDaEntrada: number;
  partos: PartoParaContagem[];
  partosDeclarados?: { referencia: string | null }[];
  categoriasManuais: { desde: Date; ate: Date | null }[];
};
export type Permanencia = {
  id: string; animalId: string; propriedadeId: number; loteId: string | null;
  desde: Date; ate: Date | null;
};
export type IntervaloPresenca = {
  desde: Date; ate: Date; vaca: boolean | null; localizacaoId: string;
};

/** Projeção em memória dos registros existentes; não cria ou congela fatos. */
export function intervalosPresenca(animal: AnimalPopulacao, locais: Permanencia[], inicio: Date, fim: Date): IntervaloPresenca[] {
  const resultado: IntervaloPresenca[] = [];
  if (fim < inicio) return resultado;

  // A condição só muda quando começa ou termina uma permanência, uma exceção
  // manual ou um fato de paridade. Para datas com hora, conserve o primeiro
  // instante da grade diária que já alcançou o fato, como na projeção dia a dia.
  const primeiro = +inicio;
  const limite = primeiro + (Math.floor((+fim - primeiro) / DIA_MS) + 1) * DIA_MS;
  const cortes = new Set([primeiro, limite]);
  const incluir = (instante: Date | null) => {
    if (!instante || +instante <= primeiro || +instante > +fim) return;
    cortes.add(primeiro + Math.ceil((+instante - primeiro) / DIA_MS) * DIA_MS);
  };
  incluir(animal.dataEntrada);
  for (const local of locais) {
    if (local.animalId !== animal.id) continue;
    incluir(local.desde);
    incluir(local.ate);
  }
  for (const c of animal.categoriasManuais) { incluir(c.desde); incluir(c.ate); }
  for (const parto of animal.partos) incluir(parto.data);
  for (const relato of animal.partosDeclarados ?? []) {
    if (relato.referencia) incluir(new Date(relato.referencia));
  }

  const pontos = [...cortes].sort((a, b) => a - b);
  for (let i = 0; i < pontos.length - 1; i++) {
    const tempo = pontos[i];
    const ate = new Date(pontos[i + 1]);
    const data = new Date(tempo);
    const presentes = locais.filter(local => local.animalId === animal.id
      && local.desde <= data && (!local.ate || local.ate > data));
    if (presentes.length !== 1) continue;
    const local = presentes[0];
    const excecaoManual = animal.categoriasManuais.some(c => c.desde <= data && (!c.ate || c.ate > data));
    const vaca = data < animal.dataEntrada || excecaoManual ? null
      : animal.sexo === "F" && totalPartosCategoria(animal, data) > 0;
    const ultimo = resultado.at(-1);
    if (ultimo && ultimo.ate.getTime() === tempo && ultimo.vaca === vaca && ultimo.localizacaoId === local.id) {
      ultimo.ate = ate;
    } else resultado.push({ desde: data, ate, vaca, localizacaoId: local.id });
  }
  return resultado;
}

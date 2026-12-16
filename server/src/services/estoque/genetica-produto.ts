import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { calcularComposicaoFilho } from "../pecuaria/rebanho/composicao.calc.js";

type Genitor = { animalId: string | null; nome: string | null; brinco: string | null };
type Composicao = { racaId: string; nome: string; sigla: string; fracao64: number }[];
type GeneticaProduto =
  | { tipo: "SEMEN"; touro: Genitor | null }
  | { tipo: "EMBRIAO"; touro: Genitor | null; doadora: Genitor | null; composicao?: Composicao };

const composicao = { select: { fracao64: true, raca: { select: { id: true, sigla: true, nome: true } } } } as const;
const animal = {
  select: {
    id: true,
    nome: true,
    brinco: true,
    composicao,
    localizacoes: {
      orderBy: [{ ate: { sort: "desc", nulls: "first" } }, { desde: "desc" }],
      take: 1,
      select: { propriedadeId: true },
    },
  },
} satisfies { select: Prisma.AnimalSelect };
const externo = { select: { nome: true, composicao } } as const;
type GenitorAnimal = Prisma.AnimalGetPayload<typeof animal>;
type GenitorExterno = Prisma.GenitorExternoGetPayload<typeof externo>;

function foraDoEscopo(genitor: GenitorAnimal | null, propriedadeId: number | null): boolean {
  return genitor != null && propriedadeId != null && genitor.localizacoes[0]?.propriedadeId !== propriedadeId;
}

function genitorDTO(interno: GenitorAnimal | null, externo: GenitorExterno | null): Genitor | null {
  if (interno) return { animalId: interno.id, nome: interno.nome, brinco: interno.brinco };
  return externo ? { animalId: null, nome: externo.nome, brinco: null } : null;
}

function preverComposicao(doadora: Pick<GenitorAnimal, "composicao"> | null, touro: Pick<GenitorAnimal, "composicao"> | null): Composicao {
  const mae = doadora?.composicao ?? [];
  const pai = touro?.composicao ?? [];
  const racas = new Map([...mae, ...pai].map(({ raca }) => [raca.id, raca]));
  // A raça é identificada pelo ID. A sigla pode se repetir entre cadastros.
  const fracoes = (itens: typeof mae) => itens.map(({ raca, fracao64 }) => ({ sigla: raca.id, fracao64 }));
  return calcularComposicaoFilho(fracoes(mae), fracoes(pai)).map(({ sigla: racaId, fracao64 }) => {
    const { nome, sigla } = racas.get(racaId)!;
    return { racaId, nome, sigla, fracao64 };
  });
}

export async function consultarGeneticaProduto(materialGeneticoId: string, propriedadeId: number | null): Promise<GeneticaProduto | null> {
  const material = await prisma.materialGenetico.findUnique({
    where: { id: materialGeneticoId },
    select: { tipo: true, touro: animal, touroExterno: externo, doadora: animal, doadoraExterna: externo },
  });
  if (!material) return null;

  const touroOculto = foraDoEscopo(material.touro, propriedadeId);
  const touro = touroOculto ? null : genitorDTO(material.touro, material.touroExterno);
  if (material.tipo === "SEMEN") return { tipo: material.tipo, touro };

  const doadoraOculta = foraDoEscopo(material.doadora, propriedadeId);
  const doadora = doadoraOculta ? null : genitorDTO(material.doadora, material.doadoraExterna);
  return {
    tipo: material.tipo,
    touro,
    doadora,
    ...(touroOculto || doadoraOculta ? {} : { composicao: preverComposicao(material.doadora ?? material.doadoraExterna, material.touro ?? material.touroExterno) }),
  };
}

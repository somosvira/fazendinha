import type { Prisma } from "@prisma/client";
import { somarDias } from "./contratos.js";
import { historicoTemporal, previsaoNaData } from "../leitura-previsao.js";

export type RegraSecagem = { ativo: boolean; antecedenciaDias: number; versao: number };
export const padraoSecagem: RegraSecagem = { ativo: true, antecedenciaDias: 60, versao: 0 };

export function selecaoSecagem(hoje: Date) {
  const vigente = { desde: { lte: hoje }, OR: [{ ate: null }, { ate: { gt: hoje } }] };
  return {
    sexo: true,
    dataEntrada: true,
    brinco: true,
    nome: true,
    baixas: { where: { estornadaEm: null, data: { lte: hoje } }, select: { id: true }, take: 1 },
    destinos: { where: vigente, select: { aptidao: true }, take: 2 },
    localizacoes: { where: vigente, select: { propriedadeId: true }, take: 2 },
    GestacaoAnimal: {
      where: { status: "VALIDO", confirmadaEm: { lte: hoje }, OR: [{ encerradaEm: null }, { encerradaEm: { gt: hoje } }] },
      select: { id: true, confirmadaEm: true, previsaoParto: true, HistoricoPrevisaoParto: historicoTemporal },
      take: 2,
    },
    LactacaoAnimal: {
      where: { inicio: { lte: hoje } },
      select: { id: true, encerradaEm: true, encerramentoPorPartoId: true, PartoAnimal: { select: { status: true } } },
    },
  } satisfies Prisma.AnimalSelect;
}
export type MatrizSecagem = Prisma.AnimalGetPayload<{ select: ReturnType<typeof selecaoSecagem> }>;

export function contextoSecagem(animal: MatrizSecagem, hoje: Date) {
  if (animal.sexo !== "F" || animal.baixas.length || animal.dataEntrada > hoje ||
      animal.destinos.length !== 1 || animal.destinos[0].aptidao !== "LEITE" ||
      animal.localizacoes.length !== 1 || animal.GestacaoAnimal.length !== 1) return null;
  const abertas = animal.LactacaoAnimal.filter((l) => !l.encerradaEm || l.encerradaEm > hoje);
  if (abertas.length !== 1 || (abertas[0].PartoAnimal && abertas[0].PartoAnimal.status !== "VALIDO")) return null;
  const gestacao = animal.GestacaoAnimal[0];
  return {
    propriedadeId: animal.localizacoes[0].propriedadeId,
    lactacaoId: abertas[0].id,
    gestacaoId: gestacao.id,
    confirmadaEm: gestacao.confirmadaEm,
    previsao: previsaoNaData(gestacao, hoje.toISOString().slice(0, 10)),
  };
}

export function dataPrevistaSecagem(previsaoParto: Date | null, antecedenciaDias: number, hoje: Date) {
  return previsaoParto && previsaoParto > hoje ? somarDias(previsaoParto, -antecedenciaDias) : null;
}

/** O prazo só produz um aviso. A data de encerramento depende do manejo registrado. */
export function projetarAvisoSecagem(
  animalId: string, contexto: NonNullable<ReturnType<typeof contextoSecagem>>,
  regra: RegraSecagem, hoje: Date,
) {
  if (!regra.ativo) return null;
  const { gestacaoId, lactacaoId, propriedadeId, confirmadaEm, previsao } = contexto;
  const previstaPara = dataPrevistaSecagem(previsao, regra.antecedenciaDias, hoje);
  return {
    chave: `SECAGEM:${gestacaoId}:${lactacaoId}`,
    tipo: "SECAGEM_PREVISTA" as const,
    origemId: lactacaoId,
    animalId,
    propriedadeId,
    dataReferencia: confirmadaEm,
    previstaPara,
    regraSnapshot: {
      versao: regra.versao,
      origem: "PREVISAO_PARTO",
      previsaoParto: previsao?.toISOString().slice(0, 10) ?? null,
      dias: regra.antecedenciaDias,
      // previstaPara já é a data do aviso. Enquanto a previsão ainda vale, não há atraso.
      antecedencia: 0,
      tolerancia: regra.antecedenciaDias,
    },
    motivo: !previsao ? "Conferir a previsão de parto para planejar a secagem"
      : !previstaPara ? "Conferir a gestação e a previsão de parto antes de planejar a secagem"
      : `Conferir a secagem antes do parto previsto para ${previsao.toISOString().slice(0, 10).split("-").reverse().join("/")}`,
  };
}

import { Prisma } from "@prisma/client";
import type { DbPecuaria } from "../rebanho/regras.js";
import { regrasAutomaticas } from "../rebanho/categoria.calc.js";
import type { EvidenciaCriaLeite, LactacaoContextoLeite } from "./populacao.calc.js";

type Animal = {
  id: string; sexo: string; dataNascimento: Date; nascimentoEstimado: boolean; partosAntesDaEntrada: number;
};
type Vinculo = {
  animalId: string; nascimento: Date; primeiroParto: Date | null; primeiraDeclaracao: string | null;
  categoriaId: string | null; desde: Date | null; ate: Date | null;
};

/** Só enriquece o recorte sem lactação conhecida no início da consulta. Não faz leituras por dia ou animal. */
export async function carregarCriasLeiteTx(
  tx: DbPecuaria, animais: readonly Animal[], lactacoes: ReadonlyMap<string, LactacaoContextoLeite[]>,
  inicio: Date, fim: Date = inicio,
) {
  const evidencias = new Map<string, EvidenciaCriaLeite>();
  const nascimentos = new Map(animais.filter(a => a.sexo === "F" && !a.nascimentoEstimado &&
    a.partosAntesDaEntrada === 0 && a.dataNascimento <= fim && !lactacoes.get(a.id)?.some(l => l.inicio <= inicio))
    .map(a => [a.id, a.dataNascimento]));
  if (!nascimentos.size) return evidencias;

  // Mesmos critérios de PARTOS_DA_CATEGORIA. Para distinguir zero de algum parto basta a primeira
  // evidência. Declaração adicional sem data já conta na entrada, como em totalPartosCategoria.
  const vinculos = await tx.$queryRaw<Vinculo[]>(Prisma.sql`
    SELECT c."animalId", nascimento.data AS nascimento, m."categoriaId", m.desde, m.ate,
      (SELECT min(p.data) FROM pecuaria."PartoAnimal" p
       WHERE p."animalId" = c."animalId" AND p.status = 'VALIDO' AND NOT p."incluidoSaldoAnterior") AS "primeiroParto",
      (SELECT min(coalesce(d.referencia, '')) FROM pecuaria."PartoDeclarado" d
       LEFT JOIN pecuaria."PartoAnimal" p ON p.id = d."partoId"
       WHERE d."animalId" = c."animalId" AND d."saldoAnterior" = 'ADICIONAL'
         AND (d."partoId" IS NULL OR p.status = 'ANULADO')) AS "primeiraDeclaracao"
    FROM pecuaria."CriaParto" c
    JOIN pecuaria."PartoAnimal" nascimento ON nascimento.id = c."partoId" AND nascimento.status = c."statusParto"
    LEFT JOIN pecuaria."CategoriaManualAnimal" m ON m."animalId" = c."animalId"
      AND m.desde <= ${fim.toISOString().slice(0, 10)}::date AND (m.ate IS NULL OR m.ate > ${inicio.toISOString().slice(0, 10)}::date)
    WHERE c."animalId" = ANY(${[...nascimentos.keys()]}::text[]) AND c.viva AND c.sexo = 'F' AND c."statusParto" = 'VALIDO'
  `);
  if (!vinculos.length) return evidencias;
  const categorias = await tx.categoriaAnimal.findMany({ where: { sexo: "F" } });
  const crescimento = categorias.find(c => c.chavePadrao === "F_EM_CRESCIMENTO");
  if (!crescimento) return evidencias;
  const regras = regrasAutomaticas(categorias, "F");
  for (const linha of vinculos) {
    if (nascimentos.get(linha.animalId)?.getTime() !== linha.nascimento.getTime()) continue;
    const evidencia: EvidenciaCriaLeite = evidencias.get(linha.animalId) ?? {
      primeiroParto: linha.primeiroParto, primeiraDeclaracao: linha.primeiraDeclaracao,
      categoriasManuais: [], categoriaCrescimentoId: crescimento.id, regras,
    };
    if (linha.categoriaId && linha.desde) evidencia.categoriasManuais.push({ categoriaId: linha.categoriaId, desde: linha.desde, ate: linha.ate });
    evidencias.set(linha.animalId, evidencia);
  }
  return evidencias;
}

import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";

type PendenciaFolhaAgrupada = {
  propriedadeId: number;
  propriedadeNome: string;
  competencia: Date;
  vencimento: Date;
  quantidade: number;
};

export function listarPendenciasRecorrenciaFolha(propriedadeId: number | null, dia: string, limite: number | null = 20) {
  return prisma.$queryRaw<PendenciaFolhaAgrupada[]>(Prisma.sql`
    SELECT p.id "propriedadeId", p.nome "propriedadeNome", pend.competencia,
           MIN(pend.vencimento) vencimento, COUNT(*)::int quantidade
    FROM public."PendenciaRecorrenciaFolha" pend
    JOIN public."VinculoFuncionario" v ON v.id = pend."vinculoId"
    JOIN public."Propriedade" p ON p.id = v."propriedadeId" AND p.ativo
    JOIN public."ConfiguracaoRecorrenciaFolha" c ON c."propriedadeId" = p.id AND c.habilitada
    JOIN LATERAL (
      SELECT r.habilitada FROM public."RecorrenciaFolhaVinculo" r
      WHERE r."vinculoId" = v.id AND r.vigencia <= ${dia}::date
      ORDER BY r.vigencia DESC LIMIT 1
    ) adesao ON adesao.habilitada
    WHERE NOT EXISTS (
      SELECT 1 FROM public."ItemFolhaSalarial" i
      JOIN public."FolhaSalarial" f ON f.id = i."folhaId"
      WHERE i."vinculoId" = v.id AND f."propriedadeId" = p.id AND f.competencia = pend.competencia
    )
    ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND p.id = ${propriedadeId}`}
    GROUP BY p.id, pend.competencia
    ORDER BY MIN(pend.vencimento), pend.competencia, p.id
    ${limite === null ? Prisma.empty : Prisma.sql`LIMIT ${limite}`}
  `);
}

export function listarVencimentosRecorrenciaFolha(propriedadeId: number | null, dia: string) {
  return prisma.$queryRaw<PendenciaFolhaAgrupada[]>(Prisma.sql`
    SELECT p.id "propriedadeId", p.nome "propriedadeNome", f.competencia,
           c."dataVencimento" vencimento, COUNT(DISTINCT c.id)::int quantidade
    FROM public."CompromissoFinanceiro" c
    JOIN public."ItemFolhaSalarial" i ON i."compromissoId" = c.id AND i."retiradoEm" IS NULL
    JOIN public."FolhaSalarial" f ON f.id = i."folhaId"
    JOIN public."Propriedade" p ON p.id = f."propriedadeId" AND p.ativo
    JOIN public."ConfiguracaoRecorrenciaFolha" cfg ON cfg."propriedadeId" = p.id AND cfg.habilitada
    WHERE c.tipo = 'PAGAR' AND c.status IN ('PENDENTE', 'PARCIAL')
      AND c."dataVencimento" <= ${dia}::date + cfg."antecedenciaDias"
      ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND p.id = ${propriedadeId}`}
    GROUP BY p.id, f.competencia, c."dataVencimento"
    ORDER BY c."dataVencimento", f.competencia, p.id
    LIMIT 20
  `);
}

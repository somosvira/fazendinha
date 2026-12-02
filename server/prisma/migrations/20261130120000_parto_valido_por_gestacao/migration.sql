BEGIN;
-- Um parto anulado mantém o vínculo histórico. A gestação reaberta pode ter um novo parto válido.
CREATE UNIQUE INDEX "PartoAnimal_gestacao_valida"
  ON "pecuaria"."PartoAnimal" ("gestacaoId")
  WHERE "gestacaoId" IS NOT NULL AND "status" = 'VALIDO';
CREATE INDEX "PartoAnimal_gestacaoId_idx" ON "pecuaria"."PartoAnimal" ("gestacaoId");
DROP INDEX "pecuaria"."PartoAnimal_gestacaoId_key";

ALTER TABLE "pecuaria"."CriaParto" ADD COLUMN "fichaPreexistente" BOOLEAN NOT NULL DEFAULT false;
-- Só os vínculos com conciliação ou auditoria explícita identificam fichas preexistentes.
UPDATE "pecuaria"."CriaParto" AS c SET "fichaPreexistente" = true
WHERE c."animalId" IS NOT NULL AND (
  EXISTS (
    SELECT 1 FROM "pecuaria"."CriaPartoDeclarado" cd
    JOIN "pecuaria"."PartoDeclarado" d ON d.id = cd."declaracaoId"
    WHERE cd."animalId" = c."animalId" AND d."partoId" = c."partoId"
  ) OR EXISTS (
    SELECT 1 FROM "pecuaria"."AuditoriaPecuaria" a
    WHERE a.entidade = 'PartoAnimal' AND a.acao = 'VINCULO_CRIA' AND a."entidadeId" = c."partoId"
      AND a.depois->>'id' = c.id AND a.depois->>'animalId' = c."animalId"
  )
);
SET CONSTRAINTS ALL IMMEDIATE;

-- O histórico guarda a ficha da cria mesmo quando o parto é anulado.
-- A FK propaga o estado do parto e o índice admite um nascimento vigente por animal.
CREATE UNIQUE INDEX "PartoAnimal_id_status_key" ON "pecuaria"."PartoAnimal" ("id", "status");
ALTER TABLE "pecuaria"."CriaParto"
  ADD COLUMN "statusParto" "pecuaria"."StatusFatoPecuariaV3" NOT NULL DEFAULT 'VALIDO';
UPDATE "pecuaria"."CriaParto" c SET "statusParto" = p."status"
FROM "pecuaria"."PartoAnimal" p WHERE p.id = c."partoId" AND c."statusParto" <> p."status";
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE "pecuaria"."CriaParto"
  DROP CONSTRAINT "CriaParto_partoId_fkey",
  ADD CONSTRAINT "CriaParto_partoId_statusParto_fkey"
    FOREIGN KEY ("partoId", "statusParto") REFERENCES "pecuaria"."PartoAnimal" ("id", "status")
    ON UPDATE CASCADE ON DELETE RESTRICT;
CREATE UNIQUE INDEX "CriaParto_animal_valido" ON "pecuaria"."CriaParto" ("animalId")
  WHERE "animalId" IS NOT NULL AND "statusParto" = 'VALIDO';
CREATE INDEX "CriaParto_animalId_idx" ON "pecuaria"."CriaParto" ("animalId");
DROP INDEX "pecuaria"."CriaParto_animalId_key";
COMMIT;

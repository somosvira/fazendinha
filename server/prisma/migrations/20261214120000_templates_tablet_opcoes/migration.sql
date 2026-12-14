-- Várias opções de tratamento por doença e sítio no tablet (ex.: rodízio de mastite).
-- Templates existentes viram a opção "Padrão" da doença, sem perder produtos nem quantidades.
ALTER TABLE "pecuaria"."TemplateAplicacoesTablet"
  ADD COLUMN "id" TEXT,
  ADD COLUMN "nome" VARCHAR(80),
  ADD COLUMN "ordem" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "destaque" BOOLEAN NOT NULL DEFAULT false;

UPDATE "pecuaria"."TemplateAplicacoesTablet" SET "id" = gen_random_uuid()::text, "nome" = 'Padrão';

ALTER TABLE "pecuaria"."TemplateAplicacoesTablet"
  ALTER COLUMN "id" SET NOT NULL,
  ALTER COLUMN "nome" SET NOT NULL,
  DROP CONSTRAINT "TemplateAplicacoesTablet_pkey",
  ADD CONSTRAINT "TemplateAplicacoesTablet_pkey" PRIMARY KEY ("id");

CREATE INDEX "TemplateAplicacoesTablet_propriedadeId_doencaId_idx" ON "pecuaria"."TemplateAplicacoesTablet"("propriedadeId", "doencaId");
CREATE UNIQUE INDEX "TemplateAplicacoesTablet_propriedadeId_doencaId_nome_key" ON "pecuaria"."TemplateAplicacoesTablet"("propriedadeId", "doencaId", "nome");

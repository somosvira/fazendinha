-- Ativos de genética (prenhez, aspiração, embriões) e herança de participação.
-- Ver docs/pecuaria/planos/ativos-geneticos.md.


-- CreateEnum
CREATE TYPE "pecuaria"."TipoAtivoGenetico" AS ENUM ('PRENHEZ', 'ASPIRACAO', 'EMBRIOES');

-- CreateEnum
CREATE TYPE "pecuaria"."SituacaoAtivoGenetico" AS ENUM ('PENDENTE', 'CONCLUIDO', 'PERDIDO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "pecuaria"."EstadoEmbrioes" AS ENUM ('VITRIFICADO', 'FRESCO');

-- CreateEnum
CREATE TYPE "pecuaria"."ObjetoArremate" AS ENUM ('ANIMAL', 'PRENHEZ', 'ASPIRACAO', 'EMBRIOES');

-- AlterEnum
ALTER TYPE "pecuaria"."OrigemComposicaoCondominio" ADD VALUE 'HERANCA';

-- AlterTable
ALTER TABLE "pecuaria"."ArremateLeilao" ADD COLUMN     "objeto" "pecuaria"."ObjetoArremate" NOT NULL DEFAULT 'ANIMAL';

-- AlterTable
ALTER TABLE "pecuaria"."ComposicaoCondominio" ADD COLUMN     "herdadaDeId" TEXT;

-- AlterTable
ALTER TABLE "pecuaria"."CondominioAnimal" ADD COLUMN     "ativoGeneticoId" TEXT;

-- AlterTable
ALTER TABLE "ItemOperacao" ADD COLUMN     "ativoGeneticoId" TEXT;

-- CreateTable
CREATE TABLE "pecuaria"."AtivoGenetico" (
    "id" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "tipo" "pecuaria"."TipoAtivoGenetico" NOT NULL,
    "situacao" "pecuaria"."SituacaoAtivoGenetico" NOT NULL DEFAULT 'PENDENTE',
    "descricao" TEXT NOT NULL,
    "doadoraId" TEXT,
    "doadoraExternaId" TEXT,
    "touroId" TEXT,
    "touroExternoId" TEXT,
    "quantidade" INTEGER NOT NULL DEFAULT 1,
    "disponivel" INTEGER NOT NULL DEFAULT 1,
    "estadoEmbrioes" "pecuaria"."EstadoEmbrioes",
    "local" TEXT,
    "custodianteId" TEXT,
    "dataPrevista" DATE,
    "sexoPrevisto" "pecuaria"."SexoBovino",
    "receptoraId" TEXT,
    "gestacaoId" TEXT,
    "materialId" TEXT,
    "origemAtivoId" TEXT,
    "criaAnimalId" TEXT,
    "criaGenitorExternoId" TEXT,
    "arremateId" TEXT,
    "encerradoEm" DATE,
    "motivoEncerramento" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER,

    CONSTRAINT "AtivoGenetico_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AtivoGenetico_gestacaoId_key" ON "pecuaria"."AtivoGenetico"("gestacaoId");

-- CreateIndex
CREATE UNIQUE INDEX "AtivoGenetico_materialId_key" ON "pecuaria"."AtivoGenetico"("materialId");

-- CreateIndex
CREATE INDEX "AtivoGenetico_propriedadeId_tipo_situacao_idx" ON "pecuaria"."AtivoGenetico"("propriedadeId", "tipo", "situacao");

-- CreateIndex
CREATE INDEX "AtivoGenetico_arremateId_idx" ON "pecuaria"."AtivoGenetico"("arremateId");

-- CreateIndex
CREATE INDEX "AtivoGenetico_receptoraId_idx" ON "pecuaria"."AtivoGenetico"("receptoraId");

-- CreateIndex
CREATE INDEX "AtivoGenetico_origemAtivoId_idx" ON "pecuaria"."AtivoGenetico"("origemAtivoId");

-- CreateIndex
CREATE INDEX "CondominioAnimal_ativoGeneticoId_idx" ON "pecuaria"."CondominioAnimal"("ativoGeneticoId");

-- CreateIndex
CREATE INDEX "ItemOperacao_ativoGeneticoId_idx" ON "ItemOperacao"("ativoGeneticoId");

-- AddForeignKey
ALTER TABLE "ItemOperacao" ADD CONSTRAINT "ItemOperacao_ativoGeneticoId_fkey" FOREIGN KEY ("ativoGeneticoId") REFERENCES "pecuaria"."AtivoGenetico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_ativoGeneticoId_fkey" FOREIGN KEY ("ativoGeneticoId") REFERENCES "pecuaria"."AtivoGenetico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."ComposicaoCondominio" ADD CONSTRAINT "ComposicaoCondominio_herdadaDeId_fkey" FOREIGN KEY ("herdadaDeId") REFERENCES "pecuaria"."ComposicaoCondominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_doadoraId_fkey" FOREIGN KEY ("doadoraId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_doadoraExternaId_fkey" FOREIGN KEY ("doadoraExternaId") REFERENCES "pecuaria"."GenitorExterno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_touroId_fkey" FOREIGN KEY ("touroId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_touroExternoId_fkey" FOREIGN KEY ("touroExternoId") REFERENCES "pecuaria"."GenitorExterno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_custodianteId_fkey" FOREIGN KEY ("custodianteId") REFERENCES "Parceiro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_receptoraId_fkey" FOREIGN KEY ("receptoraId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_gestacaoId_fkey" FOREIGN KEY ("gestacaoId") REFERENCES "pecuaria"."GestacaoAnimal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "pecuaria"."MaterialGenetico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_origemAtivoId_fkey" FOREIGN KEY ("origemAtivoId") REFERENCES "pecuaria"."AtivoGenetico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_criaAnimalId_fkey" FOREIGN KEY ("criaAnimalId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_criaGenitorExternoId_fkey" FOREIGN KEY ("criaGenitorExternoId") REFERENCES "pecuaria"."GenitorExterno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_arremateId_fkey" FOREIGN KEY ("arremateId") REFERENCES "pecuaria"."ArremateLeilao"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------- Regras ----------
-- Condomínio: exatamente um alvo (animal do rebanho, animal de fora ou ativo de genética).
ALTER TABLE pecuaria."CondominioAnimal" DROP CONSTRAINT "CondominioAnimal_animal_ou_externo";
ALTER TABLE pecuaria."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_um_alvo"
  CHECK (num_nonnulls("animalId", "genitorExternoId", "ativoGeneticoId") = 1);
CREATE UNIQUE INDEX "CondominioAnimal_ativo_genetico_ativo" ON pecuaria."CondominioAnimal"("ativoGeneticoId") WHERE "encerradoEm" IS NULL AND "ativoGeneticoId" IS NOT NULL;
-- Composição herdada aponta de onde veio (texto: o valor novo do enum não pode ser usado na mesma transação).
ALTER TABLE pecuaria."ComposicaoCondominio" ADD CONSTRAINT "ComposicaoCondominio_heranca_com_origem"
  CHECK ("origem"::text <> 'HERANCA' OR "herdadaDeId" IS NOT NULL);
-- Ativo: genitores sem ambiguidade, quantidades coerentes, encerramento explicado, prenhez concluída tem cria.
ALTER TABLE pecuaria."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_doadora_unica" CHECK (num_nonnulls("doadoraId", "doadoraExternaId") <= 1);
ALTER TABLE pecuaria."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_touro_unico" CHECK (num_nonnulls("touroId", "touroExternoId") <= 1);
ALTER TABLE pecuaria."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_quantidades" CHECK ("quantidade" >= 1 AND "disponivel" >= 0 AND "disponivel" <= "quantidade");
ALTER TABLE pecuaria."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_encerramento_com_motivo"
  CHECK ("situacao" NOT IN ('PERDIDO', 'CANCELADO') OR length(btrim(coalesce("motivoEncerramento", ''))) >= 3);
ALTER TABLE pecuaria."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_prenhez_concluida_com_cria"
  CHECK ("tipo" <> 'PRENHEZ' OR "situacao" <> 'CONCLUIDO' OR num_nonnulls("criaAnimalId", "criaGenitorExternoId") = 1);
ALTER TABLE pecuaria."AtivoGenetico" ADD CONSTRAINT "AtivoGenetico_cria_unica" CHECK (num_nonnulls("criaAnimalId", "criaGenitorExternoId") <= 1);

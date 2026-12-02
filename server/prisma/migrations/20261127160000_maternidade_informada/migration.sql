-- AlterTable
ALTER TABLE "pecuaria"."PartoAnimal" ADD COLUMN "tentativaConfirmadaId" TEXT, ADD COLUMN "tentativaDesconhecida" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "pecuaria"."PartoDeclarado" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "referencia" VARCHAR(10),
    "versao" INTEGER NOT NULL DEFAULT 1,
    "fonteData" TEXT NOT NULL,
    "nascimentoEstimado" BOOLEAN NOT NULL DEFAULT false,
    "saldoAnterior" TEXT NOT NULL,
    "observacao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER,
    "partoId" TEXT,

    CONSTRAINT "PartoDeclarado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pecuaria"."CriaPartoDeclarado" (
    "animalId" TEXT NOT NULL,
    "declaracaoId" TEXT NOT NULL,
    "maeGeneticaDeclarada" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CriaPartoDeclarado_pkey" PRIMARY KEY ("animalId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PartoDeclarado_partoId_key" ON "pecuaria"."PartoDeclarado"("partoId");

-- CreateIndex
CREATE INDEX "PartoDeclarado_animalId_referencia_idx" ON "pecuaria"."PartoDeclarado"("animalId", "referencia");

-- CreateIndex
CREATE INDEX "PartoDeclarado_propriedadeId_idx" ON "pecuaria"."PartoDeclarado"("propriedadeId");

-- CreateIndex
CREATE INDEX "PartoDeclarado_criadoPorId_idx" ON "pecuaria"."PartoDeclarado"("criadoPorId");

-- CreateIndex
CREATE INDEX "CriaPartoDeclarado_declaracaoId_idx" ON "pecuaria"."CriaPartoDeclarado"("declaracaoId");

-- CreateIndex
CREATE INDEX "PartoAnimal_tentativaConfirmadaId_idx" ON "pecuaria"."PartoAnimal"("tentativaConfirmadaId");

-- AddForeignKey
ALTER TABLE "pecuaria"."PartoAnimal" ADD CONSTRAINT "PartoAnimal_tentativaConfirmadaId_fkey" FOREIGN KEY ("tentativaConfirmadaId") REFERENCES "pecuaria"."TentativaReprodutiva"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."PartoDeclarado" ADD CONSTRAINT "PartoDeclarado_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."PartoDeclarado" ADD CONSTRAINT "PartoDeclarado_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."PartoDeclarado" ADD CONSTRAINT "PartoDeclarado_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."PartoDeclarado" ADD CONSTRAINT "PartoDeclarado_partoId_fkey" FOREIGN KEY ("partoId") REFERENCES "pecuaria"."PartoAnimal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."CriaPartoDeclarado" ADD CONSTRAINT "CriaPartoDeclarado_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."CriaPartoDeclarado" ADD CONSTRAINT "CriaPartoDeclarado_declaracaoId_fkey" FOREIGN KEY ("declaracaoId") REFERENCES "pecuaria"."PartoDeclarado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "PartoAnimal_tentativa_confirmada_valida"
  ON "pecuaria"."PartoAnimal" ("tentativaConfirmadaId")
  WHERE "tentativaConfirmadaId" IS NOT NULL AND "status" = 'VALIDO';

ALTER TABLE "pecuaria"."PartoDeclarado"
  ADD CONSTRAINT "PartoDeclarado_versao_check" CHECK ("versao" > 0),
  ADD CONSTRAINT "PartoDeclarado_saldo_check" CHECK ("saldoAnterior" IN ('INCLUIDO', 'ADICIONAL', 'A_CONFERIR')),
  ADD CONSTRAINT "PartoDeclarado_fonte_check" CHECK ("fonteData" IN ('NASCIMENTO_CRIAS', 'RELATO'));

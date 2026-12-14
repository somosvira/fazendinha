-- Doença e observação opcionais no envio do tablet.
-- AlterTable
ALTER TABLE "pecuaria"."EnvioAplicacoesTablet" ADD COLUMN     "doencaId" TEXT,
ADD COLUMN     "observacao" VARCHAR(500);

-- AddForeignKey
ALTER TABLE "pecuaria"."EnvioAplicacoesTablet" ADD CONSTRAINT "EnvioAplicacoesTablet_doencaId_fkey" FOREIGN KEY ("doencaId") REFERENCES "pecuaria"."Doenca"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


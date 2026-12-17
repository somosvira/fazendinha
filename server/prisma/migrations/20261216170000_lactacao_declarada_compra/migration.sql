-- A declaração anterior à compra não representa um parto clínico na fazenda.
ALTER TABLE pecuaria."LactacaoAnimal" ADD COLUMN "partoDeclaradoId" TEXT,
  ADD CONSTRAINT "LactacaoAnimal_partoDeclaradoId_fkey" FOREIGN KEY ("partoDeclaradoId")
    REFERENCES pecuaria."PartoDeclarado"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "LactacaoAnimal_parto_unico" CHECK ("partoDeclaradoId" IS NULL OR ("partoId" IS NULL AND origem = 'COMPRA_EM_LACTACAO'));
CREATE UNIQUE INDEX "LactacaoAnimal_partoDeclaradoId_key" ON pecuaria."LactacaoAnimal"("partoDeclaradoId");

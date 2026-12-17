-- A mesma vaca pode ter uma ordenha em cada lactação no dia da troca.
-- Para os registros históricos, preservar a referência original do participante.
ALTER TABLE pecuaria."MedicaoLeite" ADD COLUMN "lactacaoId" TEXT,
  ADD CONSTRAINT "MedicaoLeite_lactacaoId_fkey" FOREIGN KEY ("lactacaoId")
    REFERENCES pecuaria."LactacaoAnimal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "MedicaoLeite_lactacao_medida" CHECK ("lactacaoId" IS NULL OR estado = 'MEDIDO');
CREATE INDEX "MedicaoLeite_lactacaoId_idx" ON pecuaria."MedicaoLeite"("lactacaoId");

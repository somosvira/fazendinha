-- A substituta clínica reaproveita o único consumo físico, conservado no documento anulado.
ALTER TABLE pecuaria."AplicacaoProduto" ADD COLUMN "consumoOriginalId" TEXT;
CREATE UNIQUE INDEX "AplicacaoProduto_consumoOriginalId_key" ON pecuaria."AplicacaoProduto" ("consumoOriginalId");
ALTER TABLE pecuaria."AplicacaoProduto"
  ADD CONSTRAINT "AplicacaoProduto_consumoOriginalId_fkey"
  FOREIGN KEY ("consumoOriginalId") REFERENCES pecuaria."AplicacaoProduto"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "AplicacaoProduto_evidencia_sem_segundo_consumo" CHECK (
    "consumoOriginalId" IS NULL OR (
      "consumoOriginalId" <> id AND status = 'VALIDO' AND NOT "consumoMantido"
      AND "origemInsumo" = 'SEM_ORIGEM_JUSTIFICADA' AND "tarefaId" IS NULL
      AND "movimentoEstoqueId" IS NULL AND "itemCompraDiretaId" IS NULL
      AND "operacaoServicoId" IS NULL AND "valorProdutoAtribuido" IS NULL AND "valorServicoAtribuido" IS NULL
    )
  );

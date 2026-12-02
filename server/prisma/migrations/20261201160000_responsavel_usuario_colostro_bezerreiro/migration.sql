-- Responsável como pessoa da fazenda (#404, 3º corte): colostro, bezerreiro e amostra de qualidade.
ALTER TABLE "pecuaria"."FornecimentoColostro" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."FornecimentoColostro" ADD CONSTRAINT "FornecimentoColostro_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."LoteColostro" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."LoteColostro" ADD CONSTRAINT "LoteColostro_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."PreparoColostro" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."PreparoColostro" ADD CONSTRAINT "PreparoColostro_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."DestinacaoColostro" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."DestinacaoColostro" ADD CONSTRAINT "DestinacaoColostro_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."OfertaBezerreiro" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."OfertaBezerreiro" ADD CONSTRAINT "OfertaBezerreiro_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."AmostraQualidadeLeite" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."AmostraQualidadeLeite" ADD CONSTRAINT "AmostraQualidadeLeite_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

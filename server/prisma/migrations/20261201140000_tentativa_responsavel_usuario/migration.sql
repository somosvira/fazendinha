-- Responsável da tentativa como pessoa da fazenda (#404). Nulo para alguém de fora ou registro antigo.
ALTER TABLE "pecuaria"."TentativaReprodutiva" ADD COLUMN "responsavelUsuarioId" INTEGER;
CREATE INDEX "TentativaReprodutiva_responsavelUsuarioId_idx" ON "pecuaria"."TentativaReprodutiva"("responsavelUsuarioId");
ALTER TABLE "pecuaria"."TentativaReprodutiva" ADD CONSTRAINT "TentativaReprodutiva_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

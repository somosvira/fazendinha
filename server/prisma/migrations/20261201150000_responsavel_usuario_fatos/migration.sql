-- Responsável como pessoa da fazenda (#404, 2º corte): parto, exame, aplicação, manejo e visita.
ALTER TABLE "pecuaria"."PartoAnimal" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."PartoAnimal" ADD CONSTRAINT "PartoAnimal_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."ExameAnimal" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."ExameAnimal" ADD CONSTRAINT "ExameAnimal_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."AplicacaoProduto" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."AplicacaoProduto" ADD CONSTRAINT "AplicacaoProduto_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."ManejoAnimal" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."ManejoAnimal" ADD CONSTRAINT "ManejoAnimal_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."VisitaVeterinaria" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."VisitaVeterinaria" ADD CONSTRAINT "VisitaVeterinaria_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

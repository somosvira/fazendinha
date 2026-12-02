-- Responsável como pessoa da fazenda (#404, 3º corte): rotinas do leite.
ALTER TABLE "pecuaria"."DestinoInternoLeite" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."DestinoInternoLeite" ADD CONSTRAINT "DestinoInternoLeite_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."RetiradaInternaLeite" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."RetiradaInternaLeite" ADD CONSTRAINT "RetiradaInternaLeite_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."ConferenciaSaldoLeite" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."ConferenciaSaldoLeite" ADD CONSTRAINT "ConferenciaSaldoLeite_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pecuaria"."MedicaoGeralLeite" ADD COLUMN "responsavelUsuarioId" INTEGER;
ALTER TABLE "pecuaria"."MedicaoGeralLeite" ADD CONSTRAINT "MedicaoGeralLeite_responsavelUsuarioId_fkey" FOREIGN KEY ("responsavelUsuarioId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

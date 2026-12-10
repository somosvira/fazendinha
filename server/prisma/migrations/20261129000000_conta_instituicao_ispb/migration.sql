ALTER TABLE "public"."ContaFinanceira" ADD COLUMN "instituicaoIspb" TEXT;
ALTER TABLE "public"."ContaFinanceira" ADD CONSTRAINT "ContaFinanceira_instituicaoIspb_formato" CHECK ("instituicaoIspb" IS NULL OR "instituicaoIspb" ~ '^[0-9]{8}$');

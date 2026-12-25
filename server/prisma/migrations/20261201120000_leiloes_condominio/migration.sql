-- Leilões: arremates e condomínios de animais (docs/pecuaria/planos/condominio-leilao.md).
-- O Financeiro registra só a nossa parte; a nota cheia fica em ArremateLeilao.

CREATE TYPE "pecuaria"."OrigemComposicaoCondominio" AS ENUM ('COMPRA_LEILAO', 'COMPRA_PARTICULAR', 'VENDA_COTA', 'COMPRA_COTA', 'AJUSTE');

ALTER TYPE public."PapelParceiro" ADD VALUE 'SOCIO_CONDOMINIO';

ALTER TABLE public."ItemOperacao" ADD COLUMN     "condominioId" TEXT;

CREATE TABLE "pecuaria"."ArremateLeilao" (
    "id" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "operacaoId" TEXT NOT NULL,
    "leilao" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "lote" TEXT NOT NULL,
    "leiloeiraId" TEXT NOT NULL,
    "vendedorId" TEXT,
    "numeroNota" TEXT,
    "lanceParcela" DECIMAL(14,2) NOT NULL,
    "parcelas" INTEGER NOT NULL,
    "comissaoPct" DECIMAL(5,2) NOT NULL,
    "notaCheia" DECIMAL(14,2) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER,

    CONSTRAINT "ArremateLeilao_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pecuaria"."CondominioAnimal" (
    "id" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "animalId" TEXT,
    "genitorExternoId" TEXT,
    "custodianteId" TEXT,
    "arremateId" TEXT,
    "encerradoEm" DATE,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER,

    CONSTRAINT "CondominioAnimal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pecuaria"."ComposicaoCondominio" (
    "id" TEXT NOT NULL,
    "condominioId" TEXT NOT NULL,
    "vigenteDesde" DATE NOT NULL,
    "vigenteAte" DATE,
    "origem" "pecuaria"."OrigemComposicaoCondominio" NOT NULL,
    "operacaoId" TEXT,
    "motivo" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER,

    CONSTRAINT "ComposicaoCondominio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pecuaria"."CotaCondominio" (
    "id" TEXT NOT NULL,
    "composicaoId" TEXT NOT NULL,
    "propria" BOOLEAN NOT NULL DEFAULT false,
    "parceiroId" TEXT,
    "percentual" DECIMAL(13,10) NOT NULL,
    "ordem" INTEGER NOT NULL,

    CONSTRAINT "CotaCondominio_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArremateLeilao_operacaoId_key" ON "pecuaria"."ArremateLeilao"("operacaoId");

CREATE INDEX "ArremateLeilao_propriedadeId_data_idx" ON "pecuaria"."ArremateLeilao"("propriedadeId", "data");

CREATE INDEX "CondominioAnimal_propriedadeId_idx" ON "pecuaria"."CondominioAnimal"("propriedadeId");

CREATE INDEX "CondominioAnimal_animalId_idx" ON "pecuaria"."CondominioAnimal"("animalId");

CREATE INDEX "CondominioAnimal_genitorExternoId_idx" ON "pecuaria"."CondominioAnimal"("genitorExternoId");

CREATE INDEX "CondominioAnimal_arremateId_idx" ON "pecuaria"."CondominioAnimal"("arremateId");

CREATE INDEX "ComposicaoCondominio_condominioId_vigenteAte_idx" ON "pecuaria"."ComposicaoCondominio"("condominioId", "vigenteAte");

CREATE INDEX "CotaCondominio_parceiroId_idx" ON "pecuaria"."CotaCondominio"("parceiroId");

CREATE UNIQUE INDEX "CotaCondominio_composicaoId_parceiroId_key" ON "pecuaria"."CotaCondominio"("composicaoId", "parceiroId");

CREATE INDEX "ItemOperacao_condominioId_idx" ON public."ItemOperacao"("condominioId");

ALTER TABLE public."ItemOperacao" ADD CONSTRAINT "ItemOperacao_condominioId_fkey" FOREIGN KEY ("condominioId") REFERENCES "pecuaria"."CondominioAnimal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."ArremateLeilao" ADD CONSTRAINT "ArremateLeilao_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES public."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."ArremateLeilao" ADD CONSTRAINT "ArremateLeilao_operacaoId_fkey" FOREIGN KEY ("operacaoId") REFERENCES public."Operacao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."ArremateLeilao" ADD CONSTRAINT "ArremateLeilao_leiloeiraId_fkey" FOREIGN KEY ("leiloeiraId") REFERENCES public."Parceiro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."ArremateLeilao" ADD CONSTRAINT "ArremateLeilao_vendedorId_fkey" FOREIGN KEY ("vendedorId") REFERENCES public."Parceiro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES public."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_genitorExternoId_fkey" FOREIGN KEY ("genitorExternoId") REFERENCES "pecuaria"."GenitorExterno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_custodianteId_fkey" FOREIGN KEY ("custodianteId") REFERENCES public."Parceiro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_arremateId_fkey" FOREIGN KEY ("arremateId") REFERENCES "pecuaria"."ArremateLeilao"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."ComposicaoCondominio" ADD CONSTRAINT "ComposicaoCondominio_condominioId_fkey" FOREIGN KEY ("condominioId") REFERENCES "pecuaria"."CondominioAnimal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."CotaCondominio" ADD CONSTRAINT "CotaCondominio_composicaoId_fkey" FOREIGN KEY ("composicaoId") REFERENCES "pecuaria"."ComposicaoCondominio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."CotaCondominio" ADD CONSTRAINT "CotaCondominio_parceiroId_fkey" FOREIGN KEY ("parceiroId") REFERENCES public."Parceiro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- Regras do condomínio ----------
-- Animal do rebanho OU animal que fica com sócio/terceiro, nunca os dois.
ALTER TABLE pecuaria."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_animal_ou_externo"
  CHECK (("animalId" IS NOT NULL) <> ("genitorExternoId" IS NOT NULL));
-- Animal de fora tem quem o mantém.
ALTER TABLE pecuaria."CondominioAnimal" ADD CONSTRAINT "CondominioAnimal_externo_com_custodiante"
  CHECK ("genitorExternoId" IS NULL OR "custodianteId" IS NOT NULL);
-- No máximo um condomínio ativo por animal do rebanho e por animal de fora.
CREATE UNIQUE INDEX "CondominioAnimal_animal_ativo" ON pecuaria."CondominioAnimal"("animalId") WHERE "encerradoEm" IS NULL AND "animalId" IS NOT NULL;
CREATE UNIQUE INDEX "CondominioAnimal_externo_ativo" ON pecuaria."CondominioAnimal"("genitorExternoId") WHERE "encerradoEm" IS NULL AND "genitorExternoId" IS NOT NULL;
-- Uma composição vigente por condomínio; vigência não negativa.
CREATE UNIQUE INDEX "ComposicaoCondominio_vigente" ON pecuaria."ComposicaoCondominio"("condominioId") WHERE "vigenteAte" IS NULL;
ALTER TABLE pecuaria."ComposicaoCondominio" ADD CONSTRAINT "ComposicaoCondominio_vigencia" CHECK ("vigenteAte" IS NULL OR "vigenteAte" >= "vigenteDesde");
ALTER TABLE pecuaria."ComposicaoCondominio" ADD CONSTRAINT "ComposicaoCondominio_motivo_ajuste" CHECK ("origem" <> 'AJUSTE' OR length(btrim(coalesce("motivo", ''))) >= 5);
-- Cotas: percentual em (0, 100]; a nossa não tem parceiro, a de sócio tem; no máximo uma nossa por composição.
ALTER TABLE pecuaria."CotaCondominio" ADD CONSTRAINT "CotaCondominio_percentual" CHECK ("percentual" > 0 AND "percentual" <= 100);
ALTER TABLE pecuaria."CotaCondominio" ADD CONSTRAINT "CotaCondominio_dono" CHECK (("propria" AND "parceiroId" IS NULL) OR (NOT "propria" AND "parceiroId" IS NOT NULL));
CREATE UNIQUE INDEX "CotaCondominio_propria_unica" ON pecuaria."CotaCondominio"("composicaoId") WHERE "propria";
-- Arremate: valores positivos.
ALTER TABLE pecuaria."ArremateLeilao" ADD CONSTRAINT "ArremateLeilao_valores"
  CHECK ("lanceParcela" > 0 AND "parcelas" BETWEEN 1 AND 120 AND "comissaoPct" >= 0 AND "comissaoPct" <= 20 AND "notaCheia" > 0);

-- A soma das cotas de cada composição é exatamente 100, conferida no fim da transação.
CREATE OR REPLACE FUNCTION pecuaria.conferir_soma_cotas_condominio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  alvo text := COALESCE(NEW."composicaoId", OLD."composicaoId");
  soma numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pecuaria."ComposicaoCondominio" WHERE id = alvo) THEN RETURN NULL; END IF;
  SELECT COALESCE(sum("percentual"), 0) INTO soma FROM pecuaria."CotaCondominio" WHERE "composicaoId" = alvo;
  IF soma <> 100 THEN
    RAISE EXCEPTION 'As cotas da composição % somam % e precisam somar 100', alvo, soma USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER "CotaCondominio_soma_100" AFTER INSERT OR UPDATE OR DELETE ON pecuaria."CotaCondominio"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pecuaria.conferir_soma_cotas_condominio();

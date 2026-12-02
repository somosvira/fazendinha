BEGIN;

CREATE TYPE "pecuaria"."OrigemPrevisaoParto" AS ENUM ('CALCULADA', 'INFORMADA');
CREATE TYPE "pecuaria"."FonteIdadeEmbriaoPrevisao" AS ENUM ('DOCUMENTADA', 'SITIO');

CREATE TABLE "pecuaria"."ConfiguracaoPrevisaoParto" (
  "propriedadeId" INTEGER PRIMARY KEY REFERENCES "public"."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "duracaoGestacaoDias" INTEGER NOT NULL,
  "idadeEmbriaoReferenciaDias" INTEGER NOT NULL,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  "atualizadoPorId" INTEGER REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ConfiguracaoPrevisaoParto_parametros_validos" CHECK (
    "duracaoGestacaoDias" BETWEEN 1 AND 366
    AND "idadeEmbriaoReferenciaDias" >= 0
    AND "idadeEmbriaoReferenciaDias" < "duracaoGestacaoDias"
  )
);

ALTER TABLE "pecuaria"."TentativaReprodutiva"
  ADD COLUMN "idadeEmbriaoDias" INTEGER,
  ADD CONSTRAINT "TentativaReprodutiva_idade_embriao_te" CHECK (
    "idadeEmbriaoDias" IS NULL OR ("tipo" = 'TE' AND "idadeEmbriaoDias" BETWEEN 0 AND 365)
  );

ALTER TABLE "pecuaria"."GestacaoAnimal"
  ADD COLUMN "previsaoPartoOrigem" "pecuaria"."OrigemPrevisaoParto",
  ADD COLUMN "previsaoPartoTentativaId" TEXT REFERENCES "pecuaria"."TentativaReprodutiva"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "previsaoPartoDataBase" DATE,
  ADD COLUMN "previsaoPartoDuracaoDias" INTEGER,
  ADD COLUMN "previsaoPartoIdadeEmbriaoDias" INTEGER,
  ADD COLUMN "previsaoPartoFonteIdadeEmbriao" "pecuaria"."FonteIdadeEmbriaoPrevisao",
  ADD CONSTRAINT "GestacaoAnimal_previsao_base_coerente" CHECK (
    CASE WHEN "previsaoPartoOrigem" = 'CALCULADA' THEN
      "previsaoPartoTentativaId" IS NOT NULL
      AND "previsaoPartoDataBase" IS NOT NULL
      AND "previsaoPartoDuracaoDias" IS NOT NULL
      AND "previsaoPartoDuracaoDias" BETWEEN 1 AND 366
      AND ("previsaoPartoIdadeEmbriaoDias" IS NULL) = ("previsaoPartoFonteIdadeEmbriao" IS NULL)
      AND ("previsaoPartoIdadeEmbriaoDias" IS NULL OR (
        "previsaoPartoIdadeEmbriaoDias" >= 0
        AND "previsaoPartoIdadeEmbriaoDias" < "previsaoPartoDuracaoDias"
      ))
    ELSE
      "previsaoPartoTentativaId" IS NULL
      AND "previsaoPartoDataBase" IS NULL
      AND "previsaoPartoDuracaoDias" IS NULL
      AND "previsaoPartoIdadeEmbriaoDias" IS NULL
      AND "previsaoPartoFonteIdadeEmbriao" IS NULL
    END
  );

CREATE INDEX "GestacaoAnimal_previsaoPartoTentativaId_idx"
  ON "pecuaria"."GestacaoAnimal"("previsaoPartoTentativaId");

WITH primeira_revisao AS (
  SELECT DISTINCT ON ("gestacaoId") "gestacaoId", "previsaoAnterior"
  FROM "pecuaria"."HistoricoPrevisaoParto"
  ORDER BY "gestacaoId", "criadoEm", "id"
)
UPDATE "pecuaria"."GestacaoAnimal" g
SET "previsaoPartoOrigem" = 'INFORMADA'
FROM (
  SELECT g."id"
  FROM "pecuaria"."GestacaoAnimal" g
  LEFT JOIN primeira_revisao h ON h."gestacaoId" = g."id"
  WHERE CASE WHEN h."gestacaoId" IS NOT NULL THEN h."previsaoAnterior" ELSE g."previsaoParto" END IS NOT NULL
) iniciais
WHERE g."id" = iniciais."id";

COMMIT;
